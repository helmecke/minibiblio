import { build } from "esbuild";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless acquisition and retirement rules with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-acquisitions-"));
async function bundle(entry) {
  const outfile = join(directory, `${basename(entry, ".ts")}.cjs`);
  await build({ entryPoints: [entry], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}
const { openLibrary } = await bundle("electron/database.ts");
const { validateLegacy } = await bundle("electron/legacy.ts");

let sequence = 0;
const nextPath = () => join(directory, `library-${++sequence}.sqlite`);
const sql = (path, work) => {
  const db = new DatabaseSync(path);
  try { return work(db); } finally { db.close(); }
};
const item = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const person = { first_name: "Fictional", last_name: "Patron", email: "", phone: "", address: "", birthdate: "", status: "active" };

const version3Tables = ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
const acquisitionTables = ["acq_invoices", "acq_invoice_items", "acq_donations", "acq_money", "acq_retirements", "acq_files", "acq_closed_years"];
/** Removes what version 4 added, to simulate an earlier library. */
const dropAll = ["acq_files", "acq_invoice_items", "acq_invoices", "acq_donations", "acq_money", "acq_retirements", "acq_closed_years"].map(table => `DROP TABLE ${table}`).join("; ");
const rows = (path, tables) => sql(path, db => Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()])));
const version = path => sql(path, db => db.prepare("PRAGMA user_version").get().user_version);
const safetyCopies = async path => (await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-v4`)).sort();

/** A library as the previous application version left it, without the version 4 safety copy. */
async function version3Library() {
  const path = nextPath();
  const opened = openLibrary(path);
  opened.library.saveCatalog(item);
  opened.library.savePatron(person);
  opened.library.checkout(opened.library.listCatalog()[0].id, opened.library.listPatrons()[0].id);
  opened.close();
  sql(path, db => db.exec(`${dropAll}; PRAGMA user_version=3`));
  await rm(`${path}.before-v4.bak`);
  return path;
}

test("a version 3 library upgrades with a safety copy and unchanged rows", async () => {
  const path = await version3Library(), before = rows(path, version3Tables);
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.deepEqual(rows(path, version3Tables), before);
  for (const table of Object.values(rows(path, acquisitionTables))) assert.deepEqual(table, []);
  assert.deepEqual(await safetyCopies(path), [`${basename(path)}.before-v4.bak`]);
  assert.equal(version(`${path}.before-v4.bak`), 3);
  assert.deepEqual(rows(`${path}.before-v4.bak`, version3Tables), before);
});

test("an interrupted version 4 upgrade leaves version 3 and the retry completes with the same safety copy", async () => {
  const path = await version3Library(), before = rows(path, version3Tables);
  assert.throws(() => openLibrary(path, checkpoint => { if (checkpoint === "schema-v4-before-commit") throw new Error("Injected upgrade failure."); }), /Injected/);
  assert.equal(version(path), 3);
  assert.deepEqual(rows(path, version3Tables), before);
  assert.deepEqual(sql(path, db => db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'acq%'").all()), []);
  const copy = await readFile(`${path}.before-v4.bak`);
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.deepEqual(rows(path, version3Tables), before);
  assert.deepEqual(await safetyCopies(path), [`${basename(path)}.before-v4.bak`]);
  assert.deepEqual(await readFile(`${path}.before-v4.bak`), copy);
});

test("upgrading again after a rollback keeps the first safety copy and writes a second one", async () => {
  const path = await version3Library();
  openLibrary(path).close();
  const first = await readFile(`${path}.before-v4.bak`);
  await writeFile(path, first);
  sql(path, db => db.exec("UPDATE parity_catalog_items SET title='Changed after the rollback'"));
  const changed = rows(path, version3Tables);
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.deepEqual(await readFile(`${path}.before-v4.bak`), first);
  const copies = await safetyCopies(path);
  assert.equal(copies.length, 2);
  const second = copies.find(name => name !== `${basename(path)}.before-v4.bak`);
  assert.match(second, /\.before-v4-[0-9a-f-]{36}\.bak$/);
  assert.deepEqual(rows(join(directory, second), version3Tables), changed);
});

test("a partly written version 4 safety copy is kept and a new one is taken", async () => {
  const path = await version3Library();
  await writeFile(`${path}.before-v4.bak`, "partly written");
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.equal(await readFile(`${path}.before-v4.bak`, "utf8"), "partly written");
  assert.equal((await safetyCopies(path)).length, 2);
});

const code = expected => ({ name: "LibraryError", code: expected });
/** Rows in every acquisitions table, written directly. The file holds bytes that no text encoding would keep. */
function seedAcquisitions(path) {
  sql(path, db => {
    db.exec("PRAGMA foreign_keys=ON");
    const [first, second] = db.prepare("SELECT id FROM parity_catalog_items ORDER BY rowid").all().map(row => row.id);
    const at = "2025-03-01T10:00:00.000Z";
    db.prepare("INSERT INTO acq_invoices VALUES ('inv', 'Fictional Books', '2025-03-01', 395, 'note', ?, ?)").run(at, at);
    db.prepare("INSERT INTO acq_invoice_items VALUES (?, 'inv', 1299)").run(first);
    db.prepare("INSERT INTO acq_donations VALUES (?, '2025-04-01', 'Fictional Donor')").run(second);
    db.prepare("INSERT INTO acq_money VALUES ('money', 'funding', '2025-02-01', 5000, '', '', ?, ?)").run(at, at);
    db.prepare("INSERT INTO acq_retirements VALUES (?, '2025-05-01', 'sold', '', ?)").run(first, at);
    db.prepare("INSERT INTO acq_files VALUES ('file', 'inv', 'invoice.pdf', 256, ?, ?)").run(Uint8Array.from({ length: 256 }, (_, n) => n), at);
    db.prepare("INSERT INTO acq_closed_years VALUES (2024, '{}')").run();
  });
}
/** An open library with two copies and rows in every acquisitions table. */
function seeded() {
  const path = nextPath();
  const opened = openLibrary(path);
  opened.library.saveCatalog(item);
  opened.library.saveCatalog({ ...item, title: "Second fictional item" });
  seedAcquisitions(path);
  return { path, ...opened };
}

test("backup and restore bring back every acquisitions row", () => {
  const { path, backups, close } = seeded();
  try {
    const before = rows(path, [...version3Tables, ...acquisitionTables]);
    for (const table of acquisitionTables) assert.equal(before[table].length, 1, table);
    const backup = join(directory, `backup-${sequence}.sqlite`);
    backups.saveTo(backup);
    sql(path, db => db.exec(`${acquisitionTables.filter(t => t !== "acq_invoices").map(t => `DELETE FROM ${t}`).join("; ")}; DELETE FROM acq_invoices`));
    backups.restoreFrom(backup);
    assert.deepEqual(rows(path, [...version3Tables, ...acquisitionTables]), before);
  } finally { close(); }
});

test("a version 3 backup restores into a library without acquisitions data", () => {
  const { path, library, backups, close } = seeded();
  try {
    const backup = join(directory, `version3-${sequence}.sqlite`);
    backups.saveTo(backup);
    sql(backup, db => db.exec(`${dropAll}; PRAGMA user_version=3`));
    library.saveCatalog({ ...item, title: "Added after the backup" });
    backups.restoreFrom(backup);
    for (const [name, table] of Object.entries(rows(path, acquisitionTables))) assert.deepEqual(table, [], name);
    assert.equal(library.listCatalog().length, 2);
    assert.equal(version(path), 4);
  } finally { close(); }
});

test("damaged and unsupported backups are rejected before anything changes", async () => {
  const { path, backups, close } = seeded();
  try {
    const before = rows(path, [...version3Tables, ...acquisitionTables]);
    const damages = {
      version: "PRAGMA user_version=5",
      "old version": "PRAGMA user_version=2",
      table: "DROP TABLE acq_money",
      column: "ALTER TABLE acq_donations ADD COLUMN extra TEXT",
      reference: "PRAGMA foreign_keys=OFF; DELETE FROM acq_invoices"
    };
    for (const [name, damage] of Object.entries(damages)) {
      const broken = join(directory, `broken-${name}-${sequence}.sqlite`);
      backups.saveTo(broken);
      sql(broken, db => db.exec(damage));
      assert.throws(() => backups.restoreFrom(broken), code("ERR_BACKUP_INVALID"), name);
    }
    assert.deepEqual(rows(path, [...version3Tables, ...acquisitionTables]), before);
    assert.deepEqual((await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-restore-`)), []);
  } finally { close(); }
});

const stamp = "2026-01-02T03:04:05Z";
const legacyExport = status => ({
  format: "minibiblio-legacy", version: 1,
  source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" },
  counts: { catalog_items: 1, patrons: 0, loans: 0, app_settings: 0 },
  data: {
    catalog_items: [{ id: "11111111-1111-4111-8111-111111111111", catalog_id: "L-1", type: "book", title: "Imported fictional item", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "German", location: null, status, created_at: stamp, updated_at: stamp }],
    patrons: [], loans: [], app_settings: []
  }
});

test("legacy replacement removes all acquisitions data, which the safety copy keeps", async () => {
  const { path, library, backups, close } = seeded();
  try {
    const before = rows(path, acquisitionTables);
    backups.beforeImport();
    library.replaceLegacy(validateLegacy(legacyExport("available")).document);
    for (const [name, table] of Object.entries(rows(path, acquisitionTables))) assert.deepEqual(table, [], name);
    assert.deepEqual(library.listCatalog().map(entry => entry.catalog_id), ["L-1"]);
    const copy = (await readdir(directory)).find(name => name.startsWith(`${basename(path)}.before-import-`));
    assert.deepEqual(rows(join(directory, copy), acquisitionTables), before);
  } finally { close(); }
});

test("a legacy export with a retired status is refused", () => {
  const { summary, document } = validateLegacy(legacyExport("retired"));
  assert.deepEqual(summary.errors.map(issue => issue.code), ["unknownTypeStatus"]);
  assert.equal(document, undefined);
});
