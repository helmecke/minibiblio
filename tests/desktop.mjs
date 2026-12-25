import { _electron as electron } from "playwright";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { spawn, execFileSync } from "node:child_process";

  const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const previous = new DatabaseSync(join(directory, "MiniBiblio.sqlite"));
previous.exec("CREATE TABLE migration_sentinel (value TEXT); INSERT INTO migration_sentinel VALUES ('fictional v0');");
previous.close();
async function open() {
  const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  app.on("window", page => page.on("pageerror", error => console.error("Renderer:", error)));
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  return { app, page };
}
let app;
try {
  ({ app, page: globalThis.page } = await open());
  const backup = new DatabaseSync(join(directory, "MiniBiblio.sqlite.before-v1.bak"), { readOnly: true });
  assert.equal(backup.prepare("SELECT value FROM migration_sentinel").get().value, "fictional v0");
  backup.close();
  console.log("Migration: existing v0 database backed up before v1");
  const security = await app.evaluate(({ BrowserWindow }) => {
    const prefs = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
    return { sandbox: prefs.sandbox, contextIsolation: prefs.contextIsolation, nodeIntegration: prefs.nodeIntegration };
  });
  assert.deepEqual(security, { sandbox: true, contextIsolation: true, nodeIntegration: false });
  assert.equal(await page.evaluate(() => typeof window.process), "undefined");
  assert.deepEqual(await page.evaluate(() => [typeof window.require, typeof window.ipcRenderer]), ["undefined", "undefined"]);
  const identity = execFileSync("whoami.exe", [], { encoding: "utf8" }).trim().split("\\").at(-1).toLowerCase();
  const acl = execFileSync("icacls.exe", [directory], { encoding: "utf8" });
  const ownAcl = acl.split(/\r?\n/).find(line => line.toLowerCase().includes(`\\${identity}:`) && /\(F\)/i.test(line));
  assert.ok(ownAcl, `current Windows user must have full control of disposable profile: ${acl}`);
  console.log("Disposable Windows profile ACL (inherited; no ACL changes made):", ownAcl.trim());
  await app.evaluate(({ session }) => {
    globalThis.__blockedExternalRequests = 0;
    session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (_details, callback) => {
      globalThis.__blockedExternalRequests++;
      callback({ cancel: true });
    });
  });
  await page.reload();
  await page.getByLabel("Medien suchen").waitFor();
  assert.equal(await app.evaluate(() => globalThis.__blockedExternalRequests), 0, "offline UI should make no HTTP(S) requests");
  const windowsBeforePopup = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  const urlBeforePopup = page.url();
  await page.evaluate(() => window.open("https://example.invalid"));
  assert.equal(page.url(), urlBeforePopup);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), windowsBeforePopup);
  const pid = String(app.process().pid);
  const listeners = execFileSync("netstat.exe", ["-ano", "-p", "tcp"], { encoding: "utf8" })
    .split(/\r?\n/).filter(line => /\bLISTENING\b/i.test(line) && line.trim().split(/\s+/).at(-1) === pid);
  assert.deepEqual(listeners, [], `application must not create TCP listeners: ${listeners.join("; ")}`);
  console.log("Electron: app loaded with outbound HTTP(S) blocked and opened no TCP listening sockets");
  const secondExit = await new Promise((resolveExit, reject) => {
    const child = spawn(join(process.cwd(), "node_modules", "electron", "dist", "electron.exe"), ["."], {
      env: { ...process.env, MINIBIBLIO_TEST_DIR: directory }, stdio: "ignore"
    });
    const timeout = setTimeout(() => { child.kill(); reject(new Error("Second instance did not exit")); }, 10000);
    child.once("error", reject);
    child.once("exit", code => { clearTimeout(timeout); resolveExit(code); });
  });
  assert.equal(secondExit, 0);
  console.log("Electron: second instance exited while first owned the library");
  await page.evaluate(async () => {
    for (const status of ["available", "borrowed", "reserved", "damaged", "lost"]) {
      const title = `Availability fixture ${status}`;
      // Only a checkout may mark a medium borrowed.
      await window.library.parity.saveCatalog({
        title, status: status === "borrowed" ? "available" : status, type: "book", language: "English",
        author: "", isbn: "", publisher: "", year: "", description: "", genre: "", location: ""
      });
      if (status === "borrowed") await window.library.checkout((await window.library.listBooks()).find(book => book.title === title).id, "p1");
    }
  });
  await page.reload();
  await page.getByLabel("Medien suchen").fill("Availability fixture");
  await page.getByRole("button", { name: "Availability fixture lost ansehen" }).waitFor();
  const availability = page.getByRole("checkbox", { name: "Nur verfügbare Medien" });
  const statuses = page.locator("tbody .status");
  assert.equal(await availability.isChecked(), false);
  assert.deepEqual((await statuses.allTextContents()).map(text => text.trim()), ["Verfügbar", "Ausgeliehen", "Reserviert", "Beschädigt", "Verloren"]);
  await availability.check();
  assert.deepEqual((await statuses.allTextContents()).map(text => text.trim()), ["Verfügbar"]);
  await availability.uncheck();
  assert.equal(await statuses.count(), 5);
  console.log("Electron: availability filter includes all five statuses when off and only available media when on");
  await page.getByLabel("Medien suchen").fill("Grün");
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByRole("button", { name: /Medium ausleihen/ }).click();
  await page.getByRole("combobox", { name: "Person" }).fill("Max");
  await page.getByRole("option", { name: /Max Muster/ }).click();
  await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
  await page.getByText("Max Muster", { exact: false }).first().waitFor();
  await mkdir("evidence", { recursive: true });
  await page.screenshot({ path: "evidence/desktop-checkout.png" });
  const rejected = await page.evaluate(async () => {
    try { await window.library.checkout("MB-00127", "p1"); return false; }
    catch { return true; }
  });
  assert.equal(rejected, true);
  const invalidPatron = await page.evaluate(async () => {
    try { await window.library.checkout("MB-00142", "missing"); return false; }
    catch { return true; }
  });
  assert.equal(invalidPatron, true);
  console.log("Electron: sandbox and isolation enabled; duplicate loan and unknown patron rejected");
  await app.close();
  ({ app, page: globalThis.page } = await open());
  const loans = page.getByRole("button", { name: "Ausgeliehen", exact: true });
  const allMedia = page.getByRole("button", { name: "Alle Medien", exact: true });
  await loans.click();
  assert.equal(await page.locator(".sidebar nav").getByRole("button", { name: /Katalog/ }).getAttribute("aria-current"), "page");
  await page.getByLabel("Medien suchen").fill("Grün");
  await page.getByRole("cell", { name: "Max Muster", exact: true }).waitFor();
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByText("Aktuell ausgeliehen an").waitFor();
  const readDueDate = () => page.evaluate(async () =>
    (await window.library.listBooks()).find(book => book.id === "MB-00127").history.find(loan => loan.status === "active").dueDate
  );
  const beforeRenewal = await readDueDate();
  await page.getByRole("button", { name: "Ausleihe verlängern" }).click();
  await page.getByRole("status").getByText("Die Ausleihe wurde verlängert.").waitFor();
  assert.ok(Date.parse(await readDueDate()) > Date.parse(beforeRenewal));
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  await page.getByRole("button", { name: "Rückgabe bestätigen" }).click();
  await page.getByText("Max Muster · Zurückgegeben", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Zurück zu Ausleihen" }).click();
  assert.equal(await loans.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("tbody tr").count(), 0);
  await allMedia.click();
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).waitFor();
  await app.close();
  ({ app, page: globalThis.page } = await open());
  await page.getByLabel("Medien suchen").fill("Grün");
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByText("Max Muster · Zurückgegeben", { exact: false }).waitFor();
  assert.match(await page.locator(".detail-head .status").innerText(), /Verfügbar/);
  console.log(`Electron: checkout persisted in the on-loan view, renewal advanced the due date, and return/history persisted. Disposable DB: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
