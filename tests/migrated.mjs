import { _electron as electron } from "playwright";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

if (!process.env.M3_EXPORT_FILE) throw new Error("Set M3_EXPORT_FILE to the disposable fictional PostgreSQL export.");
const source = resolve(process.env.M3_EXPORT_FILE);
const original = await readFile(source);
const digest = value => createHash("sha256").update(value).digest("hex");
const sourceBackup = process.env.M3_BACKUP_FILE ? resolve(process.env.M3_BACKUP_FILE) : undefined;
const sourceBackupHash = sourceBackup ? digest(await readFile(sourceBackup)) : undefined;
const exported = JSON.parse(original);
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const invalidPath = join(directory, "invalid.json");
const invalid = structuredClone(exported);
invalid.counts.loans += 1;
await writeFile(invalidPath, JSON.stringify(invalid));
function snapshot() {
  const db = new DatabaseSync(join(directory, "MiniBiblio.sqlite"), { readOnly: true });
  try {
    return Object.fromEntries(["parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings"].map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map(row => ({ ...row }))]));
  } finally { db.close(); }
}
async function open() {
  const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  return { app, page };
}
async function chooseFile(app, path) {
  await app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, path);
}
let app;
try {
  let page;
  ({ app, page } = await open());
  const initial = await page.evaluate(() => window.library.parity.listCatalog());
  const initialSnapshot = snapshot();
  await chooseFile(app, invalidPath);
  await page.locator(".sidebar nav").getByRole("button", { name: /Verwaltung/ }).click();
  await page.locator(".management-overview").getByRole("button", { name: "Migration" }).click();
  await page.getByRole("button", { name: "Exportdatei auswählen" }).click();
  await page.getByRole("heading", { name: "Import nicht möglich" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.library.parity.listCatalog()), initial);
  assert.deepEqual(snapshot(), initialSnapshot);
  assert.equal(await page.getByRole("button", { name: "Import verbindlich durchführen" }).count(), 0);
  console.log("Invalid count: preview rejected, existing catalog unchanged");
  await chooseFile(app, source);
  await page.getByRole("button", { name: "Exportdatei auswählen" }).click();
  await page.getByRole("heading", { name: "Import nicht möglich" }).waitFor({ state: "hidden" });
  await page.getByRole("heading", { name: "Vorschau" }).waitFor();
  if (await page.getByRole("heading", { name: "Import nicht möglich" }).count()) throw new Error(`Valid fixture rejected: ${await page.locator('[role="alert"]').last().innerText()}`);
  await page.getByLabel(/Ich habe die Vorschau geprüft/).check();
  const inject = new DatabaseSync(join(directory, "MiniBiblio.sqlite"));
  inject.exec("CREATE TRIGGER test_import_failure BEFORE INSERT ON parity_loans BEGIN SELECT RAISE(ABORT,'fictional forced failure'); END");
  inject.close();
  await page.getByRole("button", { name: "Import verbindlich durchführen" }).click();
  await page.getByText("Der Import wurde abgebrochen.", { exact: false }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.library.parity.listCatalog()), initial);
  assert.deepEqual(snapshot(), initialSnapshot);
  const cleanup = new DatabaseSync(join(directory, "MiniBiblio.sqlite"));
  cleanup.exec("DROP TRIGGER test_import_failure");
  cleanup.close();
  console.log("Forced mid-import failure: transaction rolled back and destination unchanged");
  await page.getByRole("button", { name: "Import verbindlich durchführen" }).click();
  await page.getByText("Die Bibliothek wurde importiert.", { exact: false }).waitFor();
  await mkdir("evidence", { recursive: true });
  await page.screenshot({ path: "evidence/migrated-import.png" });
  const catalog = await page.evaluate(() => window.library.parity.listCatalog());
  const patrons = await page.evaluate(() => window.library.parity.listPatrons());
  assert.equal(catalog.length, exported.counts.catalog_items);
  assert.equal(patrons.length, exported.counts.patrons);
  assert.deepEqual(catalog.map(x => x.id).sort(), exported.data.catalog_items.map(x => x.id).sort());
  assert.deepEqual(patrons.map(x => x.id).sort(), exported.data.patrons.map(x => x.id).sort());
  const settings = await page.evaluate(() => window.library.parity.getSettings());
  const setting = key => exported.data.app_settings.find(row => row.key === key)?.value;
  assert.equal(settings.format, setting("catalog_id_format"));
  assert.equal(settings.last_number, Number(setting("catalog_id_last_number")));
  assert.equal(settings.last_year, Number(setting("catalog_id_last_year")));
  const db = new DatabaseSync(join(directory, "MiniBiblio.sqlite"), { readOnly: true });
  for (const [sourceTable, target] of [["catalog_items", "parity_catalog_items"], ["patrons", "parity_patrons"], ["app_settings", "parity_settings"], ["loans", "parity_loans"]]) {
    const records = db.prepare(`SELECT * FROM ${target}`).all().map(row => ({ ...row }));
    assert.equal(records.length, exported.data[sourceTable].length);
    for (const expected of exported.data[sourceTable]) {
      const actual = records.find(r => (expected.id ? r.id === expected.id : r.key === expected.key));
      assert.deepEqual(actual, sourceTable === "catalog_items" ? { ...expected, condition_notes: "" } : expected);
    }
  }
  db.close();
  const item = exported.data.catalog_items.find(x => x.status === "available");
  const patron = exported.data.patrons.find(x => x.status === "active");
  assert.ok(item && patron, "fixture needs an available item and an active patron");
  await page.getByRole("button", { name: /Katalog/ }).first().click();
  await page.getByLabel("Medien suchen").fill(item.catalog_id);
  await page.getByText(item.catalog_id, { exact: true }).waitFor();
  await page.locator("tbody .book-link").first().click();
  await page.getByRole("button", { name: /Medium ausleihen/ }).click();
  await page.getByLabel("Person").selectOption(patron.id);
  await page.getByLabel("Leihfrist").selectOption("21");
  await page.getByLabel("Notizen").fill("Fiktion: Äpfel & Öl");
  await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
  await page.getByText("wurde an", { exact: false }).first().waitFor();
  const before = (await page.evaluate(() => window.library.listBooks())).find(x => x.id === item.id).history[0].dueDate;
  const activeBook = (await page.evaluate(() => window.library.listBooks())).find(x => x.id === item.id);
  // Loan periods are local calendar days, so compare dates rather than milliseconds.
  const plusDays = (value, count) => { const date = new Date(value); date.setDate(date.getDate() + count); return date.toISOString(); };
  assert.equal(before, plusDays(activeBook.history[0].checkoutAt, 21));
  const checkNotes = new DatabaseSync(join(directory, "MiniBiblio.sqlite"), { readOnly: true });
  assert.equal(checkNotes.prepare("SELECT notes FROM parity_loans WHERE catalog_item_id=? AND status='active'").get(item.id).notes, "Fiktion: Äpfel & Öl");
  checkNotes.close();
  await page.getByRole("button", { name: "Ausleihe verlängern" }).click();
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  const after = (await page.evaluate(() => window.library.listBooks())).find(x => x.id === item.id).history[0].dueDate;
  const days = (await page.evaluate(() => window.library.parity.getSettings())).extension_period;
  assert.equal(after, plusDays(before, days));
  console.log("Migrated fixture: extension updated the due date by the configured period");
  await app.close();
  ({ app, page } = await open());
  let books = await page.evaluate(() => window.library.listBooks());
  assert.equal(books.find(x => x.id === item.id).patron, `${patron.first_name} ${patron.last_name}`);
  await page.getByLabel("Medien suchen").fill(item.title);
  await page.locator("tbody .book-link").first().click();
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  await page.getByLabel("Notizen").fill("Zurück: Grüße");
  await page.getByRole("button", { name: "Rückgabe bestätigen" }).click();
  await page.getByText("wurde zurückgegeben", { exact: false }).first().waitFor();
  await app.close();
  ({ app, page } = await open());
  books = await page.evaluate(() => window.library.listBooks());
  assert.equal(books.find(x => x.id === item.id).status, "available");
  assert.ok(books.find(x => x.id === item.id).history.some(x => x.patron === `${patron.first_name} ${patron.last_name}` && x.returnedAt));
  const checkReturn = new DatabaseSync(join(directory, "MiniBiblio.sqlite"), { readOnly: true });
  assert.equal(checkReturn.prepare("SELECT notes FROM parity_loans WHERE catalog_item_id=? AND status='returned' ORDER BY rowid DESC").get(item.id).notes, "Fiktion: Äpfel & Öl\nReturn note: Zurück: Grüße");
  checkReturn.close();
  console.log("Migrated fixture: circulation checkout, restart, return, restart and history passed");
  await app.close(); app = undefined;
  const backups = (await readdir(directory)).filter(x => x.includes(".before-import-") && x.endsWith(".bak"));
  assert.equal(backups.length, 2);
  const backup = new DatabaseSync(join(directory, backups[0]), { readOnly: true });
  assert.equal(backup.prepare("SELECT count(*) AS n FROM parity_catalog_items").get().n, initial.length);
  backup.close();
  assert.equal(digest(await readFile(source)), digest(original));
  if (sourceBackup) {
    assert.equal(digest(await readFile(sourceBackup)), sourceBackupHash);
    console.log("Legacy backup unchanged after invalid and successful imports");
  }
  console.log(`Migrated counts ${JSON.stringify(exported.counts)}; fields, UUIDs, links, settings, original export and pre-import backup verified`);
  console.log(`Disposable destination: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
