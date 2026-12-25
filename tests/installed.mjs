import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import { finalGuid, isFinalInstallation } from "../build/installed-guard.mjs";

if (process.argv.includes("--static")) {
  await import("../build/installer-static.mjs");
} else {
  await installedTest();
}

async function installedTest() {
  // This harness registers/uninstalls a real per-user app. /D=temp is not
  // registry isolation. Run only in an explicitly disposable Windows VM.
  if (process.platform !== "win32" || process.env.MINIBIBLIO_INSTALL_TEST_ISOLATION !== "DISPOSABLE_WINDOWS_VM") {
    throw new Error("Installer execution requires MINIBIBLIO_INSTALL_TEST_ISOLATION=DISPOSABLE_WINDOWS_VM in a disposable Windows VM. Use --static on shared machines.");
  }
  const powershell = script => execFileSync("powershell.exe", ["-NoProfile", "-Command", `$ErrorActionPreference='Stop'; ${script}`], { encoding: "utf8" }).trim();
  const registrations = JSON.parse(powershell("$roots=@('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKCU:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'); $found=@(); foreach($root in $roots) { if(Test-Path $root) { $found += Get-ItemProperty \"$root\\*\" | Select-Object PSChildName,DisplayName } }; ConvertTo-Json -InputObject @($found)") || "[]");
  if (registrations.some(isFinalInstallation)) throw new Error("An existing final MiniBiblio installation is registered; refusing to replace it.");

  const { _electron: electron } = await import("playwright");
  const { DatabaseSync } = await import("node:sqlite");
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const dir = await mkdtemp(join(tmpdir(), "minibiblio-install-test-"));
  const installDir = join(dir, "app");
  const dataDir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
  const setup = resolve(process.env.MINIBIBLIO_NEW_SETUP || `release/MiniBiblio Setup ${pkg.version}.exe`);
  const run = (exe, args) => new Promise((ok, fail) => {
    const child = spawn(exe, args, { windowsHide: true });
    child.once("error", fail);
    child.once("exit", code => code === 0 ? ok() : fail(new Error(`${exe} exited ${code}`)));
  });
  const registeredPath = () => powershell(`(Get-ItemProperty 'HKCU:\\Software\\${finalGuid}' -ErrorAction Stop).InstallLocation`);
  const assertOwned = () => assert.equal(registeredPath().toLowerCase(), installDir.toLowerCase(), "only operate on the test-owned final installation");
  let app;
  let installed = false;
  try {
    await run(setup, ["/S", "/currentuser", `/D=${installDir}`]);
    assertOwned();
    installed = true;
    const launch = () => electron.launch({
      executablePath: join(installDir, "MiniBiblio.exe"),
      env: { ...process.env, MINIBIBLIO_TEST_DIR: dataDir }
    });
    app = await launch();
    let page = await app.firstWindow();
    await page.getByLabel("Medien suchen").waitFor();
    assert.equal((await app.evaluate(({ app }) => app.getPath("userData"))).toLowerCase(), dataDir.toLowerCase());
    assert.equal(await app.evaluate(({ app }) => app.getVersion()), pkg.version);
    await page.getByLabel("Medien suchen").fill("Grün");
    await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
    await page.getByRole("button", { name: /Medium ausleihen/ }).click();
    await page.getByRole("combobox", { name: "Person" }).fill("Max");
    await page.getByRole("option", { name: /Max Muster/ }).click();
    await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
    await page.getByText("Max Muster", { exact: false }).first().waitFor();
    await app.close();
    app = undefined;

    // Reinstall the final build using stock GUID lookup, without /D. This is
    // final→final retention, NOT a Preview migration or a versioned schema test.
    assertOwned();
    await run(setup, ["/S", "/currentuser"]);
    assertOwned();
    app = await launch();
    page = await app.firstWindow();
    await page.getByLabel("Medien suchen").fill("Grün");
    await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
    await page.getByText("Max Muster", { exact: false }).first().waitFor();
    await app.close();
    app = undefined;
    const db = new DatabaseSync(join(dataDir, "MiniBiblio.sqlite"), { readOnly: true });
    try {
      assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
      assert.equal(db.prepare("SELECT status FROM parity_loans WHERE catalog_item_id='MB-00138'").get().status, "active");
    } finally { db.close(); }
    console.log("Final install/reinstall retained the test-owned path, isolated SQLite profile, and active fictional loan. No Preview installer was invoked.");
  } finally {
    if (app) await app.close().catch(() => {});
    if (installed) {
      assertOwned();
      await run(join(installDir, "Uninstall MiniBiblio.exe"), ["/S", "/currentuser"]);
      console.log("Removed only the test-owned final installation; disposable data remains:", dataDir);
    }
  }
}
