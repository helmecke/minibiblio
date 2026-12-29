import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { books, patrons } from "../src/fixtures";
import type { Book } from "../src/api";
import { snapshot } from "./backup";
import { Records } from "./records";

type OldBook = Omit<Book, "history" | "patron">;
type OldLoan = { id: number; book_id: string; patron_id: string; checkout_at: string; returned_at: string | null };
type Options = { testCheckpoint?: (checkpoint: string) => void; seedFixtures: boolean };

const userVersion = (db: DatabaseSync) => Number((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
function atomic(db: DatabaseSync, work: () => void): void {
  db.exec("BEGIN IMMEDIATE");
  try { work(); db.exec("COMMIT"); }
  catch (error) { db.exec("ROLLBACK"); throw error; }
}

/** Brings the library at `path` to schema version 7, keeping a safety copy of every earlier state. */
export function migrate(db: DatabaseSync, path: string, existing: boolean, { testCheckpoint, seedFixtures }: Options): void {
  const version = userVersion(db);
  if (version > 7) throw new Error("The database was created by a newer version.");
  if (version < 1) {
    if (existing) snapshot(db, `${path}.before-v1.bak`);
    atomic(db, () => { createV1(db, seedFixtures); db.exec("PRAGMA user_version=1"); });
  }
  if (version < 2) {
    ensureSafetyCopy(db, `${path}.before-v2`, 1, version1Tables);
    atomic(db, () => {
      upgradeToV2(db);
      testCheckpoint?.("schema-v2-before-commit");
      db.exec("PRAGMA user_version=2");
    });
  }
  if (version < 3) {
    ensureSafetyCopy(db, `${path}.before-v3`, 2, legacyTables);
    atomic(db, () => {
      db.exec("ALTER TABLE parity_catalog_items ADD COLUMN condition_notes TEXT NOT NULL DEFAULT ''");
      testCheckpoint?.("schema-v3-before-commit");
      db.exec("PRAGMA user_version=3");
    });
  }
  if (version < 4) {
    ensureSafetyCopy(db, `${path}.before-v4`, 3, legacyTables);
    atomic(db, () => {
      createAcquisitions(db);
      testCheckpoint?.("schema-v4-before-commit");
      db.exec("PRAGMA user_version=4");
    });
  }
  if (version < 5) {
    ensureSafetyCopy(db, `${path}.before-v5`, 4, version4Tables);
    atomic(db, () => {
      createCovers(db);
      testCheckpoint?.("schema-v5-before-commit");
      db.exec("PRAGMA user_version=5");
    });
  }
  if (version < 6) {
    ensureSafetyCopy(db, `${path}.before-v6`, 5, version5Tables);
    atomic(db, () => {
      addShelvingDetails(db);
      testCheckpoint?.("schema-v6-before-commit");
      db.exec("PRAGMA user_version=6");
    });
  }
  if (version < 7) {
    // Version 6 added only columns, so its tables are those of version 5.
    ensureSafetyCopy(db, `${path}.before-v7`, 6, version5Tables);
    atomic(db, () => {
      createStocktakes(db);
      testCheckpoint?.("schema-v7-before-commit");
      db.exec("PRAGMA user_version=7");
    });
  }
}

/**
 * Version 7 only adds tables. The index allows one running stocktake; `result` and `missing` are what a finished one
 * keeps, as JSON: its counts and, last and apart so that they are read only when asked for, its missing copies.
 * `stocktake_entries` holds the entries of a running one that found no copy, and refers to none.
 */
function createStocktakes(db: DatabaseSync): void {
  db.exec(`CREATE TABLE stocktakes (
    id TEXT PRIMARY KEY NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
    scope_kind TEXT NOT NULL CHECK (scope_kind IN ('all', 'location', 'category')), scope_value TEXT NOT NULL,
    result TEXT, missing TEXT, CHECK ((finished_at IS NULL) = (result IS NULL) AND (finished_at IS NULL) = (missing IS NULL))
  );
  CREATE UNIQUE INDEX stocktakes_one_running ON stocktakes((finished_at IS NULL)) WHERE finished_at IS NULL;
  CREATE TABLE stocktake_entries (
    stocktake_id TEXT NOT NULL REFERENCES stocktakes(id), entry TEXT NOT NULL, entered_at TEXT NOT NULL,
    PRIMARY KEY (stocktake_id, entry)
  );
  CREATE TABLE stocktake_items (
    stocktake_id TEXT NOT NULL REFERENCES stocktakes(id), catalog_item_id TEXT NOT NULL REFERENCES parity_catalog_items(id),
    expected INTEGER NOT NULL CHECK (expected IN (0, 1)), seen_at TEXT,
    PRIMARY KEY (stocktake_id, catalog_item_id)
  );
  CREATE INDEX stocktake_items_copy ON stocktake_items(catalog_item_id);`);
}

/** Version 6 only adds optional columns. The type check also guards rows written without validation, as by a restore. */
function addShelvingDetails(db: DatabaseSync): void {
  db.exec(`ALTER TABLE parity_catalog_items ADD COLUMN call_number TEXT;
    ALTER TABLE parity_catalog_items ADD COLUMN min_age INTEGER CHECK (min_age IS NULL OR (typeof(min_age) = 'integer' AND min_age BETWEEN 0 AND 99));
    ALTER TABLE parity_catalog_items ADD COLUMN series TEXT;
    ALTER TABLE parity_catalog_items ADD COLUMN series_volume TEXT;`);
}

/** Version 5 only adds a table. A cover of the German National Library is a reference: its picture cannot be stored. */
function createCovers(db: DatabaseSync): void {
  db.exec(`CREATE TABLE item_covers (
    catalog_item_id TEXT PRIMARY KEY NOT NULL REFERENCES parity_catalog_items(id),
    source TEXT NOT NULL CHECK (source IN ('openlibrary', 'file', 'dnb')),
    isbn TEXT, image BLOB, updated_at TEXT NOT NULL,
    CHECK ((source = 'dnb') = (image IS NULL)),
    CHECK (source <> 'dnb' OR isbn IS NOT NULL)
  );`);
}

/** Version 4 only adds tables. Amounts are cents, dates local calendar days (YYYY-MM-DD). */
function createAcquisitions(db: DatabaseSync): void {
  db.exec(`CREATE TABLE acq_invoices (
    id TEXT PRIMARY KEY NOT NULL, supplier TEXT NOT NULL, invoice_date TEXT NOT NULL,
    shipping_cents INTEGER NOT NULL CHECK (shipping_cents BETWEEN 0 AND 1000000000), note TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE acq_invoice_items (
    catalog_item_id TEXT PRIMARY KEY NOT NULL REFERENCES parity_catalog_items(id),
    invoice_id TEXT NOT NULL REFERENCES acq_invoices(id),
    price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 0 AND 1000000000)
  );
  CREATE INDEX acq_invoice_items_invoice ON acq_invoice_items(invoice_id);
  CREATE TABLE acq_donations (
    catalog_item_id TEXT PRIMARY KEY NOT NULL REFERENCES parity_catalog_items(id),
    donated_on TEXT NOT NULL, donor TEXT NOT NULL
  );
  CREATE TABLE acq_money (
    id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('opening', 'funding', 'donation', 'refund')),
    entry_date TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN -1000000000 AND 1000000000 AND (kind = 'opening' OR amount_cents > 0)),
    donor TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX acq_one_opening ON acq_money(kind) WHERE kind = 'opening';
  CREATE TABLE acq_retirements (
    catalog_item_id TEXT PRIMARY KEY NOT NULL REFERENCES parity_catalog_items(id), retired_on TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('worn_out', 'outdated', 'lost', 'sold', 'given_away', 'other')),
    note TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE acq_files (
    id TEXT PRIMARY KEY NOT NULL, invoice_id TEXT NOT NULL REFERENCES acq_invoices(id), name TEXT NOT NULL,
    size INTEGER NOT NULL CHECK (size >= 0), content BLOB NOT NULL, added_at TEXT NOT NULL
  );
  CREATE INDEX acq_files_invoice ON acq_files(invoice_id);
  CREATE TABLE acq_closed_years (year INTEGER PRIMARY KEY, summary TEXT NOT NULL);`);
}

function createV1(db: DatabaseSync, seedFixtures: boolean): void {
  db.exec(`CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, category TEXT NOT NULL, year TEXT NOT NULL, isbn TEXT NOT NULL, color TEXT NOT NULL, description TEXT NOT NULL);
    CREATE TABLE patrons (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE loans (id INTEGER PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id), patron_id TEXT NOT NULL REFERENCES patrons(id), checkout_at TEXT NOT NULL, returned_at TEXT);
    CREATE UNIQUE INDEX one_active_loan ON loans(book_id) WHERE returned_at IS NULL;`);
  if (!seedFixtures) return;
  const addBook = db.prepare("INSERT INTO books VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  for (const b of books) addBook.run(b.id, b.title, b.author, b.category, b.year, b.isbn, b.color, b.description);
  const addPatron = db.prepare("INSERT INTO patrons VALUES (?, ?)");
  for (const p of patrons) addPatron.run(p.id, p.name);
  const loan = db.prepare("INSERT INTO loans(book_id, patron_id, checkout_at, returned_at) VALUES (?, ?, ?, ?)");
  loan.run("MB-00138", "p1", "2026-01-01T10:00:00.000Z", null);
  loan.run("MB-00105", "p2", "2026-01-02T10:00:00.000Z", null);
  loan.run("MB-00127", "p3", "2025-11-01T10:00:00.000Z", "2025-11-15T10:00:00.000Z");
}

/** Creates the v2 tables and copies the v1 records into them; the v1 tables stay untouched. */
function upgradeToV2(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS parity_catalog_items (
    id TEXT PRIMARY KEY NOT NULL, catalog_id TEXT NOT NULL UNIQUE, type TEXT NOT NULL,
    title TEXT NOT NULL, author TEXT, isbn TEXT, publisher TEXT, year INTEGER,
    description TEXT, genre TEXT, language TEXT NOT NULL, location TEXT, status TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS parity_patrons (
    id TEXT PRIMARY KEY NOT NULL, membership_id TEXT NOT NULL UNIQUE, first_name TEXT NOT NULL,
    last_name TEXT NOT NULL, email TEXT, phone TEXT, address TEXT, birthdate TEXT,
    status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS parity_loans (
    id TEXT PRIMARY KEY NOT NULL, loan_id TEXT NOT NULL UNIQUE, catalog_item_id TEXT NOT NULL
      REFERENCES parity_catalog_items(id), patron_id TEXT NOT NULL REFERENCES parity_patrons(id),
    checkout_date TEXT NOT NULL, due_date TEXT NOT NULL, return_date TEXT, status TEXT NOT NULL,
    notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS parity_loans_patron ON parity_loans(patron_id);
  CREATE INDEX IF NOT EXISTS parity_loans_catalog ON parity_loans(catalog_item_id);
  CREATE TABLE IF NOT EXISTS parity_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL);`);
  db.exec(`CREATE TABLE parity_display (catalog_item_id TEXT PRIMARY KEY REFERENCES parity_catalog_items(id), color TEXT NOT NULL);
    CREATE UNIQUE INDEX parity_one_open_loan ON parity_loans(catalog_item_id) WHERE status IN ('active', 'overdue');`);
  const records = new Records(db);
  const oldBooks = db.prepare("SELECT * FROM books ORDER BY rowid").all() as unknown as OldBook[];
  const oldPatrons = db.prepare("SELECT * FROM patrons ORDER BY rowid").all() as unknown as { id: string; name: string }[];
  const oldLoans = db.prepare("SELECT * FROM loans ORDER BY id").all() as unknown as OldLoan[];
  const open = new Set(oldLoans.filter(l => !l.returned_at).map(l => l.book_id));
  const display = db.prepare("INSERT INTO parity_display VALUES (?, ?)");
  for (const b of oldBooks) {
    records.addCatalogItem({ id: b.id, catalog_id: b.id, title: b.title, author: b.author || null, isbn: b.isbn || null, genre: b.category || null, year: b.year ? Number(b.year) : null, description: b.description || null, status: open.has(b.id) ? "borrowed" : "available" });
    display.run(b.id, b.color);
  }
  for (const p of oldPatrons) {
    const parts = p.name.trim().split(/\s+/), first_name = parts.shift() || "?", last_name = parts.join(" ") || "?";
    records.addPatron({ id: p.id, membership_id: p.id, first_name, last_name });
  }
  for (const l of oldLoans) records.addLoan({ id: `v1-${l.id}`, loan_id: `v1-${l.id}`, catalog_item_id: l.book_id, patron_id: l.patron_id, checkout_date: l.checkout_at, due_date: new Date(Date.parse(l.checkout_at) + 14 * 86400000).toISOString(), return_date: l.returned_at, status: l.returned_at ? "returned" : "active", notes: null, created_at: l.checkout_at, updated_at: l.returned_at ?? l.checkout_at });
}

/** Version 1. Versions 2 and 3 hold the same tables, these included. */
const version1Tables = ["books", "patrons", "loans"];
const legacyTables = [...version1Tables, "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
const version4Tables = [...legacyTables, "acq_invoices", "acq_invoice_items", "acq_donations", "acq_money", "acq_retirements", "acq_files", "acq_closed_years"];
const version5Tables = [...version4Tables, "item_covers"];

/** The rows of one table in a comparable form. File contents count by their hash, so they are never held twice. */
function comparableRows(db: DatabaseSync, table: string): string {
  const rows: string[] = [];
  for (const row of db.prepare(`SELECT * FROM main."${table}"`).iterate()) {
    rows.push(JSON.stringify(Object.values(row).map(value => value instanceof Uint8Array ? createHash("sha256").update(value).digest("hex") : value)));
  }
  return JSON.stringify(rows.sort());
}

/** Why the safety copy at `path` cannot stand in for the library at schema `version`; undefined if it can. */
function copyMismatch(db: DatabaseSync, path: string, version: number, tables: string[]): "is not valid" | "does not match the library" | undefined {
  const backup = new DatabaseSync(path, { readOnly: true });
  try {
    const integrity = backup.prepare("PRAGMA integrity_check").all().map(row => Object.values(row)[0]);
    if (userVersion(backup) !== version || integrity.length !== 1 || integrity[0] !== "ok" || backup.prepare("PRAGMA foreign_key_check").all().length) return "is not valid";
    for (const table of tables) if (comparableRows(db, table) !== comparableRows(backup, table)) return "does not match the library";
  } finally { backup.close(); }
}

/** After a rollback and further use, or a partly written copy, a second copy is taken. Nothing is overwritten. */
function ensureSafetyCopy(db: DatabaseSync, stem: string, version: number, tables: string[]): void {
  const path = `${stem}.bak`;
  if (!existsSync(path)) { snapshot(db, path); return; }
  let matches = false;
  // A file that cannot be read as a database is kept as it is.
  try { matches = !copyMismatch(db, path, version, tables); } catch { /* copy again below */ }
  if (!matches) snapshot(db, `${stem}-${randomUUID()}.bak`);
}
