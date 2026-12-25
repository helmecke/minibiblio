import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless rule tests with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-rules-"));
const outfile = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile, platform: "node", format: "cjs", bundle: true });
const { openLibrary } = createRequire(import.meta.url)(outfile);

let sequence = 0;
const nextPath = () => join(directory, `library-${++sequence}.sqlite`);
const sql = (path, work) => {
  const db = new DatabaseSync(path);
  try { return work(db); } finally { db.close(); }
};
const loans = path => sql(path, db => db.prepare("SELECT * FROM parity_loans ORDER BY rowid").all());
const days = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;
const item = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const person = { first_name: "Fictional", last_name: "Patron", email: "", phone: "", address: "", birthdate: "", status: "active" };
const code = expected => ({ name: "LibraryError", code: expected });

/** One open library holding one item and one active patron. */
function library() {
  const path = nextPath();
  const opened = openLibrary(path);
  opened.library.saveCatalog(item);
  opened.library.savePatron(person);
  return { path, ...opened, bookId: opened.library.listCatalog()[0].id, patronId: opened.library.listPatrons()[0].id };
}

test("checkout lends an available item to an active patron only", () => {
  const { path, library: rules, close, bookId, patronId } = library();
  try {
    assert.throws(() => rules.checkout("missing", patronId), code("ERR_UNAVAILABLE"));
    assert.throws(() => rules.checkout(bookId, "missing"), code("ERR_PATRON"));
    for (const dueDays of [0, 1.5, 366]) assert.throws(() => rules.checkout(bookId, patronId, { dueDays, notes: "" }), code("ERR_PERIOD"));
    assert.throws(() => rules.checkout(bookId, patronId, { dueDays: 14, notes: "x".repeat(10001) }), code("ERR_INPUT"));
    rules.savePatron({ ...person, id: patronId, status: "suspended" });
    assert.throws(() => rules.checkout(bookId, patronId), code("ERR_PATRON"));
    assert.deepEqual(loans(path), []);
    rules.savePatron({ ...person, id: patronId });
    rules.checkout(bookId, patronId);
    const [loan] = loans(path);
    assert.equal(loan.status, "active");
    assert.equal(days(loan.checkout_date, loan.due_date), 14);
    assert.equal(rules.listBooks()[0].status, "borrowed");
    assert.equal(rules.listBooks()[0].patron, "Fictional Patron");
    assert.throws(() => rules.checkout(bookId, patronId), code("ERR_UNAVAILABLE"));
    assert.throws(() => rules.saveCatalog({ ...item, id: bookId }), code("ERR_ON_LOAN"));
    assert.throws(() => rules.deleteCatalog(bookId), code("ERR_HISTORY"));
    assert.throws(() => rules.deletePatron(patronId), code("ERR_HISTORY"));
  } finally { close(); }
});

test("return and extension need an open loan and keep notes and history", () => {
  const { path, library: rules, close, bookId, patronId } = library();
  try {
    assert.throws(() => rules.returnBook(bookId), code("ERR_NO_LOAN"));
    assert.throws(() => rules.extendLoan(bookId), code("ERR_NO_LOAN"));
    rules.checkout(bookId, patronId, { dueDays: 7, notes: "Out" });
    rules.extendLoan(bookId);
    assert.equal(days(loans(path)[0].checkout_date, loans(path)[0].due_date), 14);
    rules.returnBook(bookId, "Back");
    const [loan] = loans(path);
    assert.equal(loan.status, "returned");
    assert.ok(loan.return_date);
    assert.equal(loan.notes, "Out\nReturn note: Back");
    assert.equal(rules.listBooks()[0].status, "available");
    assert.equal(rules.getReport({ type: "patron", patronId }).total_loans, 1);
    assert.equal(rules.getReport({ type: "yearly", year: new Date().getFullYear() }).total_loans, 1);
    assert.throws(() => rules.getReport({ type: "yearly", year: 0 }), code("ERR_INPUT"));
  } finally { close(); }
});

test("CSV import skips or updates duplicates and reports bad rows without partial writes", () => {
  const { library: rules, close } = library();
  try {
    const csv = Buffer.from("Titel;Inventarnr.;Autor\nFirst;C-1;Ann\nAgain;C-1;Ben\n;C-2;\n");
    const preview = rules.previewCsv(csv);
    assert.deepEqual([preview.valid_rows, preview.error_rows, preview.rows[1].duplicate], [2, 1, true]);
    assert.equal(rules.listCatalog().length, 1);
    assert.deepEqual(rules.importCsv(csv), { success_count: 1, skipped_count: 1, updated_count: 0, error_count: 1, errors: [{ row_number: 3, error: "Title is required" }] });
    assert.equal(rules.importCsv(Buffer.from("title,catalog_id\nRenamed,C-1\n"), "update").updated_count, 1);
    const stored = rules.listCatalog().find(entry => entry.catalog_id === "C-1");
    assert.deepEqual([stored.title, stored.author, stored.language], ["Renamed", "Ann", "German"]);
    assert.throws(() => rules.previewCsv(Buffer.from('title\n"open')), code("ERR_CSV"));
    assert.throws(() => rules.importCsv(csv, "create"), code("ERR_INPUT"));
  } finally { close(); }
});

test("settings are validated as a whole before anything is stored", () => {
  const { library: rules, close } = library();
  try {
    const settings = rules.getSettings();
    assert.throws(() => rules.saveSettings({ ...settings, format: "none" }), code("ERR_FORMAT"));
    assert.throws(() => rules.saveSettings({ ...settings, last_number: -1 }), code("ERR_INPUT"));
    for (const change of [{ default_period: 8 }, { available_periods: [] }, { extension_period: 0 }]) {
      assert.throws(() => rules.saveSettings({ ...settings, format: "X-{number}", ...change }), code("ERR_PERIOD"));
    }
    assert.deepEqual(rules.getSettings(), settings);
    const next = { format: "X-{number:03d}", last_number: 4, last_year: 0, default_period: 21, available_periods: [21, 42], extension_period: 3 };
    rules.saveSettings(next);
    assert.deepEqual(rules.getSettings(), next);
    assert.equal(rules.previewCatalogId().next_id, "X-005");
  } finally { close(); }
});

test("duplicate identifiers and missing records have their own codes", () => {
  const { library: rules, close } = library();
  try {
    assert.throws(() => rules.saveCatalog({ ...item, id: "missing" }), code("ERR_NOT_FOUND"));
    assert.throws(() => rules.deletePatron("missing"), code("ERR_NOT_FOUND"));
    const row = { id: "11111111-1111-4111-8111-111111111111", catalog_id: "D-1", type: "book", title: "Fictional", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "English", location: null, status: "available", created_at: "2026-01-02T03:04:05Z", updated_at: "2026-01-02T03:04:05Z" };
    const data = { catalog_items: [row, { ...row, id: "22222222-2222-4222-8222-222222222222" }], patrons: [], loans: [], app_settings: [] };
    assert.throws(() => rules.replaceLegacy({ data }), code("ERR_DUPLICATE"));
    assert.equal(rules.listCatalog()[0].title, "Fictional item", "a failed replacement keeps the library");
  } finally { close(); }
});

test("a v0 database migrates to version 3 and keeps a safety copy per step", () => {
  const path = nextPath();
  sql(path, db => db.exec("CREATE TABLE sentinel (value TEXT); INSERT INTO sentinel VALUES ('fictional v0')"));
  openLibrary(path).close();
  assert.equal(sql(path, db => db.prepare("PRAGMA user_version").get().user_version), 3);
  for (const step of [1, 2, 3]) {
    assert.equal(sql(`${path}.before-v${step}.bak`, db => db.prepare("SELECT value FROM sentinel").get().value), "fictional v0");
  }
  sql(path, db => db.exec("PRAGMA user_version=4"));
  assert.throws(() => openLibrary(path), /newer version/);
});

test("a v2 database upgrades only next to a matching safety copy", async () => {
  const source = library();
  source.close();
  const path = source.path;
  await rm(`${path}.before-v3.bak`);
  sql(path, db => db.exec("ALTER TABLE parity_catalog_items DROP COLUMN condition_notes; PRAGMA user_version=2"));
  sql(path, db => db.exec(`VACUUM INTO '${`${path}.stale`.replaceAll("'", "''")}'`));
  sql(path, db => db.exec("UPDATE parity_catalog_items SET title='Changed since the copy'"));
  sql(`${path}.stale`, db => db.exec(`VACUUM INTO '${`${path}.before-v3.bak`.replaceAll("'", "''")}'`));
  assert.throws(() => openLibrary(path), /does not match/);
  const clean = nextPath();
  sql(path, db => db.exec(`VACUUM INTO '${clean.replaceAll("'", "''")}'`));
  const upgraded = openLibrary(clean);
  try { assert.equal(upgraded.library.listCatalog()[0].title, "Changed since the copy"); }
  finally { upgraded.close(); }
});

test("restore accepts a complete backup and rejects incompatible ones before changing anything", () => {
  const { path, library: rules, backups, close } = library();
  try {
    const backup = join(directory, `backup-${sequence}.sqlite`);
    backups.saveTo(backup);
    rules.saveCatalog({ ...item, title: "After backup" });
    for (const [name, damage] of [["version", "PRAGMA user_version=2"], ["table", "DROP TABLE parity_display"], ["column", "ALTER TABLE patrons ADD COLUMN extra TEXT"]]) {
      const broken = join(directory, `broken-${name}-${sequence}.sqlite`);
      backups.saveTo(broken);
      sql(broken, db => db.exec(damage));
      assert.throws(() => backups.restoreFrom(broken), code("ERR_BACKUP_INVALID"), name);
    }
    assert.throws(() => backups.restoreFrom(path), code("ERR_BACKUP_INVALID"));
    assert.throws(() => backups.saveTo(path), code("ERR_BACKUP_TARGET"));
    assert.equal(rules.listCatalog().length, 2);
    backups.restoreFrom(backup);
    assert.deepEqual(rules.listCatalog().map(entry => entry.title), ["Fictional item"]);
  } finally { close(); }
});
