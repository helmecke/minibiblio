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
const { openLibrary } = createRequire(import.meta.url)(out);
function loanCount(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return db.prepare("SELECT COUNT(*) AS n FROM parity_loans").get().n; }
  finally { db.close(); }
}
const tables = ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
function snapshot(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(db.prepare("PRAGMA user_version").get().user_version, 5);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    return Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()]));
  } finally { db.close(); }
}

const normalPath = join(directory, "normal.sqlite");
let opened = openLibrary(normalPath);
let library = opened.library;
try {
  assert.deepEqual(await library.listBooks(), []);
  assert.deepEqual(library.listBorrowers(), []);
  assert.deepEqual(library.listCatalog(), []);
  assert.deepEqual(library.listPatrons(), []);
  assert.equal(loanCount(normalPath), 0);
} finally { opened.close(); }
for (const rows of Object.values(snapshot(normalPath))) assert.deepEqual(rows, []);

// Even explicit test mode must not seed an already initialized empty library.
opened = openLibrary(normalPath, undefined, true);
library = opened.library;
try { assert.deepEqual(await library.listBooks(), []); } finally { opened.close(); }
for (const rows of Object.values(snapshot(normalPath))) assert.deepEqual(rows, []);

// Normal user records survive reopening, with no fixture records added.
opened = openLibrary(normalPath);
library = opened.library;
try {
  library.saveCatalog({ title: "User-owned book", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" });
  library.savePatron({ first_name: "User", last_name: "Record", email: "", phone: "", address: "", birthdate: "", status: "active" });
  library.checkout(library.listCatalog()[0].id, library.listBorrowers()[0].id);
} finally { opened.close(); }
const userRecords = snapshot(normalPath);
opened = openLibrary(normalPath);
library = opened.library;
try {
  assert.equal((await library.listBooks()).length, 1);
  assert.equal((library.listBorrowers()).length, 1);
} finally { opened.close(); }
assert.deepEqual(snapshot(normalPath), userRecords);

// Isolated test fixtures retain their catalog, patrons, and loan history.
const fixturePath = join(directory, "fixtures.sqlite");
opened = openLibrary(fixturePath, undefined, true);
library = opened.library;
try {
  assert.ok((await library.listBooks()).length > 0);
  assert.ok((library.listBorrowers()).length > 0);
  assert.equal(loanCount(fixturePath), 3);
} finally { opened.close(); }
const fixtureRecords = snapshot(fixturePath);
opened = openLibrary(fixturePath);
library = opened.library;
opened.close();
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
opened = openLibrary(legacyPath);
library = opened.library;
try {
  assert.equal((await library.listBooks())[0].title, "Existing book");
  assert.equal((await library.listBooks()).length, 1);
  assert.deepEqual(library.listBorrowers(), [{ id: "legacy-patron", name: "Existing Patron", membershipId: "legacy-patron" }]);
  assert.equal(loanCount(legacyPath), 1);
} finally { opened.close(); }
const migrated = snapshot(legacyPath);
assert.equal(migrated.books.length, 1);
assert.equal(migrated.patrons.length, 1);
assert.equal(migrated.loans.length, 1);
console.log("Database initialization: empty normal library, opt-in test fixtures, and existing records preserved.");
