import { build } from "esbuild";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Instantiate the database directly: never launch Electron or access its user profile.
await mkdir(join(tmpdir(), "opencode"), { recursive: true });
const directory = await mkdtemp(join(tmpdir(), "opencode", "minibiblio-test-init-"));
const out = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: out, platform: "node", format: "cjs", bundle: true });
const { LibraryDatabase } = createRequire(import.meta.url)(out);
const tables = ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
function snapshot(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(db.prepare("PRAGMA user_version").get().user_version, 3);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    return Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()]));
  } finally { db.close(); }
}

const normalPath = join(directory, "normal.sqlite");
let library = new LibraryDatabase(normalPath);
try {
  assert.deepEqual(await library.listBooks(), []);
  assert.deepEqual(await library.listPatrons(), []);
  assert.deepEqual(library.listCatalog(), []);
  assert.deepEqual(library.listParityPatrons(), []);
  assert.deepEqual(library.parity.listLoans(), []);
} finally { library.close(); }
for (const rows of Object.values(snapshot(normalPath))) assert.deepEqual(rows, []);

// Even explicit test mode must not seed an already initialized empty library.
library = new LibraryDatabase(normalPath, undefined, true);
try { assert.deepEqual(await library.listBooks(), []); } finally { library.close(); }
for (const rows of Object.values(snapshot(normalPath))) assert.deepEqual(rows, []);

// Normal user records survive reopening, with no fixture records added.
library = new LibraryDatabase(normalPath);
try {
  library.parity.createCatalogItem({ id: "real-book", catalog_id: "1/26", title: "User-owned book" });
  library.parity.createPatron({ id: "real-patron", membership_id: "USER-1", first_name: "User", last_name: "Record" });
  await library.checkout("real-book", "real-patron");
} finally { library.close(); }
const userRecords = snapshot(normalPath);
library = new LibraryDatabase(normalPath);
try {
  assert.equal((await library.listBooks()).length, 1);
  assert.equal((await library.listPatrons()).length, 1);
} finally { library.close(); }
assert.deepEqual(snapshot(normalPath), userRecords);

// Isolated test fixtures retain their catalog, patrons, and loan history.
const fixturePath = join(directory, "fixtures.sqlite");
library = new LibraryDatabase(fixturePath, undefined, true);
try {
  assert.ok((await library.listBooks()).length > 0);
  assert.ok((await library.listPatrons()).length > 0);
  assert.equal(library.parity.listLoans().length, 3);
} finally { library.close(); }
const fixtureRecords = snapshot(fixturePath);
library = new LibraryDatabase(fixturePath);
library.close();
assert.deepEqual(snapshot(fixturePath), fixtureRecords);

// Existing v1 databases migrate their own records rather than losing or reseeding them.
const legacyPath = join(directory, "existing-v1.sqlite");
const legacy = new DatabaseSync(legacyPath);
try {
  legacy.exec(`
    CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, category TEXT NOT NULL, year TEXT NOT NULL, isbn TEXT NOT NULL, color TEXT NOT NULL, description TEXT NOT NULL);
    CREATE TABLE patrons (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE loans (id INTEGER PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id), patron_id TEXT NOT NULL REFERENCES patrons(id), checkout_at TEXT NOT NULL, returned_at TEXT);
    CREATE UNIQUE INDEX one_active_loan ON loans(book_id) WHERE returned_at IS NULL;
    INSERT INTO books VALUES ('legacy-book', 'Existing book', 'Author', '', '2020', '', 'blue', '');
    INSERT INTO patrons VALUES ('legacy-patron', 'Existing Patron');
    INSERT INTO loans VALUES (1, 'legacy-book', 'legacy-patron', '2026-01-01T10:00:00.000Z', NULL);
    PRAGMA user_version=1;
  `);
} finally { legacy.close(); }
library = new LibraryDatabase(legacyPath);
try {
  assert.equal((await library.listBooks())[0].title, "Existing book");
  assert.equal((await library.listBooks()).length, 1);
  assert.deepEqual(await library.listPatrons(), [{ id: "legacy-patron", name: "Existing Patron" }]);
  assert.equal(library.parity.listLoans().length, 1);
} finally { library.close(); }
const migrated = snapshot(legacyPath);
assert.equal(migrated.books.length, 1);
assert.equal(migrated.patrons.length, 1);
assert.equal(migrated.loans.length, 1);
console.log("Database initialization: empty normal library, opt-in test fixtures, and existing records preserved.");
