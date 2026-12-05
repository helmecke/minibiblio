import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdir } from "node:fs/promises";

// NSIS registers a per-user uninstall entry. Never overwrite another install.
const existing = execFileSync("powershell.exe", ["-NoProfile", "-Command",
  "(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'minibiblio Circulation Preview*' } | Measure-Object).Count"], { encoding: "utf8" }).trim();
if (existing !== "0") throw new Error("An existing preview installation is registered; refusing to replace it.");
const dir = await mkdtemp(join(tmpdir(), "minibiblio-install-test-"));
const installDir = join(dir, "app");
const dataDir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const oldSetup = resolve(process.env.MINIBIBLIO_OLD_SETUP || "release/minibiblio Circulation Preview Setup 0.1.0.exe");
const newSetup = resolve(process.env.MINIBIBLIO_NEW_SETUP || "release/minibiblio Circulation Preview Setup 0.2.0.exe");
async function install(setup) {
  const code = await new Promise((ok, fail) => {
    const child = spawn(setup, ["/S", `/D=${installDir}`], { windowsHide: true });
    child.once("error", fail); child.once("exit", ok);
  });
  assert.equal(code, 0, `installer exited ${code}`);
}
async function launch() {
  return electron.launch({
    executablePath: join(installDir, "minibiblio Circulation Preview.exe"),
    env: { ...process.env, MINIBIBLIO_TEST_DIR: dataDir }
  });
}
await install(oldSetup);
let app;
try {
  app = await launch();
  let page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  console.log("Installed preview launched:", await page.title());
  const actual = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.equal(actual.toLowerCase(), dataDir.toLowerCase());
  assert.equal(await app.evaluate(({ app }) => app.getVersion()), "0.1.0");
  console.log("Electron isolated userData:", actual);
  console.log("Installer target:", installDir);
  await page.getByLabel("Medien suchen").fill("Grün");
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByRole("button", { name: /Medium ausleihen/ }).click();
  await page.getByLabel("Person").selectOption("p2");
  await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
  await page.getByText("Max Muster", { exact: false }).first().waitFor();
  await app.close();
  await install(newSetup);
  app = await launch();
  assert.equal(await app.evaluate(({ app }) => app.getVersion()), "0.2.0");
  const upgradedDb = new DatabaseSync(join(dataDir, "fictional-library.sqlite"), { readOnly: true });
  assert.equal(upgradedDb.prepare("PRAGMA user_version").get().user_version, 3, "new package runs schema v2 -> v3 migration");
  assert.ok(upgradedDb.prepare("PRAGMA table_info(parity_catalog_items)").all().some(column => column.name === "condition_notes"));
  upgradedDb.close();
  const migrationBackup = (await readdir(dataDir)).find(name => name.endsWith(".before-v3.bak"));
  assert.ok(migrationBackup, "v2 safety copy exists");
  const preMigration = new DatabaseSync(join(dataDir, migrationBackup), { readOnly: true });
  assert.equal(preMigration.prepare("PRAGMA user_version").get().user_version, 2);
  assert.equal(preMigration.prepare("SELECT status FROM parity_loans WHERE catalog_item_id='MB-00138'").get().status, "active");
  assert.ok(!preMigration.prepare("PRAGMA table_info(parity_catalog_items)").all().some(column => column.name === "condition_notes"));
  preMigration.close();
  page = await app.firstWindow();
  await page.getByLabel("Medien suchen").fill("Grün");
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByText("Max Muster", { exact: false }).first().waitFor();
  console.log("Unsigned 0.1.0 → 0.2.0 packaged upgrade migrated schema v2 → v3 and preserved the isolated active loan");
} finally {
  if (app) await app.close().catch(() => {});
  const uninstall = join(installDir, "Uninstall minibiblio Circulation Preview.exe");
  const code = await new Promise((ok, fail) => {
    const child = spawn(uninstall, ["/S", "/currentuser"], { windowsHide: true });
    child.once("error", fail); child.once("exit", ok);
  });
  assert.equal(code, 0, `uninstaller exited ${code}`);
  console.log("Removed the test-owned installation; isolated SQLite fixture remains at", dataDir);
}
