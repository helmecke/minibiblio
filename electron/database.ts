import { DatabaseSync } from "node:sqlite";
import { closeSync, existsSync, fsyncSync, openSync, realpathSync, renameSync, rmSync, statSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { books, patrons } from "../src/fixtures";
import type { Book, Loan } from "../src/api";
import type { Catalog, Patron as UiPatron, Settings } from "../src/domain";
import { createParitySchema, ParityDatabase } from "./parity";
import type { CatalogItem, LegacyLoan, Patron } from "./parity";
import type { LegacyDocument } from "./legacy";

type OldBook = Omit<Book, "history" | "patron">;
type OldLoan = { id: number; book_id: string; patron_id: string; checkout_at: string; returned_at: string | null };
const timestamp = () => new Date().toISOString();
const addDays = (value: string, days: number) => new Date(Date.parse(value) + days * 86400000).toISOString();

export class LibraryDatabase {
  private db: DatabaseSync;
  readonly parity: ParityDatabase;
  private path: string;
  private readonly testCheckpoint?: (checkpoint: string) => void;
  constructor(path: string, testCheckpoint?: (checkpoint: string) => void, seedFixtures = false) {
    this.path = path;
    this.testCheckpoint = testCheckpoint;
    const existing = existsSync(path);
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE;");
    const version = Number((this.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
    if (version > 3) throw new Error("Die Datenbank wurde mit einer neueren Version erstellt.");
    if (version < 1) {
      if (existing) this.backup(`${path}.before-v1.bak`);
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec(`CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, category TEXT NOT NULL, year TEXT NOT NULL, isbn TEXT NOT NULL, color TEXT NOT NULL, description TEXT NOT NULL);
          CREATE TABLE patrons (id TEXT PRIMARY KEY, name TEXT NOT NULL);
          CREATE TABLE loans (id INTEGER PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id), patron_id TEXT NOT NULL REFERENCES patrons(id), checkout_at TEXT NOT NULL, returned_at TEXT);
          CREATE UNIQUE INDEX one_active_loan ON loans(book_id) WHERE returned_at IS NULL;`);
        if (seedFixtures) {
          const addBook = this.db.prepare("INSERT INTO books VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
          for (const b of books) addBook.run(b.id, b.title, b.author, b.category, b.year, b.isbn, b.color, b.description);
          const addPatron = this.db.prepare("INSERT INTO patrons VALUES (?, ?)");
          for (const p of patrons) addPatron.run(p.id, p.name);
          const loan = this.db.prepare("INSERT INTO loans(book_id, patron_id, checkout_at, returned_at) VALUES (?, ?, ?, ?)");
          loan.run("MB-00138", "p1", "2026-01-01T10:00:00.000Z", null);
          loan.run("MB-00105", "p2", "2026-01-02T10:00:00.000Z", null);
          loan.run("MB-00127", "p3", "2025-11-01T10:00:00.000Z", "2025-11-15T10:00:00.000Z");
        }
        this.db.exec("PRAGMA user_version=1; COMMIT");
      } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    }
    this.parity = new ParityDatabase(this.db);
    if (version < 2) {
      this.backup(`${path}.before-v2.bak`);
      this.db.exec("BEGIN IMMEDIATE");
      try {
        createParitySchema(this.db);
        this.db.exec(`CREATE TABLE parity_display (catalog_item_id TEXT PRIMARY KEY REFERENCES parity_catalog_items(id), color TEXT NOT NULL);
          CREATE UNIQUE INDEX parity_one_open_loan ON parity_loans(catalog_item_id) WHERE status IN ('active', 'overdue');`);
        const oldBooks = this.db.prepare("SELECT * FROM books ORDER BY rowid").all() as unknown as OldBook[];
        const oldPatrons = this.db.prepare("SELECT * FROM patrons ORDER BY rowid").all() as unknown as { id: string; name: string }[];
        const oldLoans = this.db.prepare("SELECT * FROM loans ORDER BY id").all() as unknown as OldLoan[];
        const open = new Set(oldLoans.filter(l => !l.returned_at).map(l => l.book_id));
        const display = this.db.prepare("INSERT INTO parity_display VALUES (?, ?)");
        for (const b of oldBooks) {
          this.parity.createCatalogItem({ id: b.id, catalog_id: b.id, title: b.title, author: b.author || null, isbn: b.isbn || null, genre: b.category || null, year: b.year ? Number(b.year) : null, description: b.description || null, status: open.has(b.id) ? "borrowed" : "available" });
          display.run(b.id, b.color);
        }
        for (const p of oldPatrons) {
          const parts = p.name.trim().split(/\s+/), first_name = parts.shift() || "?", last_name = parts.join(" ") || "?";
          this.parity.createPatron({ id: p.id, membership_id: p.id, first_name, last_name });
        }
        for (const l of oldLoans) this.parity.importLoan({ id: `v1-${l.id}`, loan_id: `v1-${l.id}`, catalog_item_id: l.book_id, patron_id: l.patron_id, checkout_date: l.checkout_at, due_date: addDays(l.checkout_at, 14), return_date: l.returned_at, status: l.returned_at ? "returned" : "active", notes: null, created_at: l.checkout_at, updated_at: l.returned_at ?? l.checkout_at });
        this.db.exec("PRAGMA user_version=2; COMMIT");
      } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    }
    if (version < 3) {
      this.ensureV3SafetyBackup(`${path}.before-v3.bak`);
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec("ALTER TABLE parity_catalog_items ADD COLUMN condition_notes TEXT NOT NULL DEFAULT ''");
        this.testCheckpoint?.("schema-v3-before-commit");
        this.db.exec("PRAGMA user_version=3; COMMIT");
      } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    }
  }
  private backup(path: string): void {
    if (existsSync(path)) throw new Error("Migrationssicherung existiert bereits; Migration abgebrochen.");
    this.db.exec(`VACUUM INTO '${path.replaceAll("'", "''")}'`);
  }
  private ensureV3SafetyBackup(path: string): void {
    if (!existsSync(path)) { this.backup(path); return; }
    const backup = new DatabaseSync(path, { readOnly: true });
    try {
      const version = Number((backup.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
      const integrity = backup.prepare("PRAGMA integrity_check").all().map(row => Object.values(row)[0]);
      if (version !== 2 || integrity.length !== 1 || integrity[0] !== "ok" || backup.prepare("PRAGMA foreign_key_check").all().length) {
        throw new Error("Existing migration safety copy is not valid; migration aborted.");
      }
      for (const table of ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"]) {
        const currentRows = this.db.prepare(`SELECT * FROM main."${table}"`).all().map(row => JSON.stringify(row)).sort();
        const backupRows = backup.prepare(`SELECT * FROM main."${table}"`).all().map(row => JSON.stringify(row)).sort();
        if (JSON.stringify(currentRows) !== JSON.stringify(backupRows)) throw new Error("Existing migration safety copy does not match the library; migration aborted.");
      }
    } finally { backup.close(); }
  }
  backupForImport(): void { this.backup(`${this.path}.before-import-${randomUUID()}.bak`); }
  /** Replaces a confirmed destination only after the new backup is complete. */
  backupTo(path: string): void {
    if (this.isLibrary(path)) throw new Error("Backup destination must differ from the library.");
    const temporary = join(dirname(resolve(path)), `.minibiblio-backup-${randomUUID()}.tmp`);
    try {
      this.backup(temporary);
      const file = openSync(temporary, "r+");
      try { fsyncSync(file); } finally { closeSync(file); }
      this.testCheckpoint?.("backup-before-replace");
      renameSync(temporary, path);
    } finally { rmSync(temporary, { force: true }); }
  }
  /** Compares file identity, so other spellings, symlinks and hard links count too. */
  private isLibrary(path: string): boolean {
    if (resolve(path) === resolve(this.path)) return true;
    if (!existsSync(path)) return false;
    const target = statSync(path, { bigint: true }), library = statSync(this.path, { bigint: true });
    return realpathSync.native(path) === realpathSync.native(this.path) || (target.ino !== 0n && target.ino === library.ino && target.dev === library.dev);
  }
  restoreFrom(path: string, failAfterClear = false): void {
    const sourcePath = realpathSync(path);
    if (sourcePath === realpathSync(this.path)) throw new Error("Restore source must differ from the library.");
    const source = new DatabaseSync(sourcePath, { readOnly: true });
    try {
      const version = Number((source.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
      const integrity = source.prepare("PRAGMA integrity_check").get() as { integrity_check: string };
      if (version !== 3 || integrity.integrity_check !== "ok") throw new Error("Unsupported or damaged backup.");
      const tables = source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => (row as { name: string }).name);
      const required: Record<string, string[]> = {
        books: ["id", "title", "author", "category", "year", "isbn", "color", "description"],
        patrons: ["id", "name"],
        loans: ["id", "book_id", "patron_id", "checkout_at", "returned_at"],
        parity_catalog_items: ["id", "catalog_id", "type", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "status", "created_at", "updated_at", "condition_notes"],
        parity_patrons: ["id", "membership_id", "first_name", "last_name", "email", "phone", "address", "birthdate", "status", "created_at", "updated_at"],
        parity_loans: ["id", "loan_id", "catalog_item_id", "patron_id", "checkout_date", "due_date", "return_date", "status", "notes", "created_at", "updated_at"],
        parity_settings: ["key", "value", "updated_at"],
        parity_display: ["catalog_item_id", "color"]
      };
      for (const [table, columns] of Object.entries(required)) {
        if (!tables.includes(table)) throw new Error("Backup is missing required tables.");
        const found = source.prepare(`PRAGMA table_info("${table}")`).all().map(row => (row as { name: string }).name);
        if (found.length !== columns.length || columns.some(column => !found.includes(column))) throw new Error("Backup has an unsupported schema.");
      }
      if (source.prepare("PRAGMA foreign_key_check").all().length) throw new Error("Backup contains invalid references.");
    } finally { source.close(); }
    this.backup(`${this.path}.before-restore-${randomUUID()}.bak`);
    const escaped = sourcePath.replaceAll("'", "''");
    this.db.exec(`ATTACH DATABASE '${escaped}' AS restore_source`);
    const tables = ["loans", "books", "patrons", "parity_loans", "parity_display", "parity_catalog_items", "parity_patrons", "parity_settings"];
    try {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec("PRAGMA defer_foreign_keys=ON");
        for (const table of tables) this.db.exec(`DELETE FROM main."${table}"`);
        if (failAfterClear) throw new Error("Injected restore interruption.");
        for (const table of [...tables].reverse()) this.db.exec(`INSERT INTO main."${table}" SELECT * FROM restore_source."${table}"`);
        this.testCheckpoint?.("restore-before-commit");
        this.db.exec("COMMIT");
      } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    } finally { this.db.exec("DETACH DATABASE restore_source"); }
  }
  replaceLegacy(document: LegacyDocument): void {
    this.parity.transaction(() => {
      this.db.exec("DELETE FROM parity_loans; DELETE FROM parity_display; DELETE FROM parity_catalog_items; DELETE FROM parity_patrons; DELETE FROM parity_settings;");
      for (const item of document.data.catalog_items) this.parity.createCatalogItem(item as unknown as CatalogItem);
      for (const patron of document.data.patrons) this.parity.createPatron(patron as unknown as Patron);
      for (const loan of document.data.loans) this.parity.importLoan(loan as unknown as LegacyLoan);
      const setting = this.db.prepare("INSERT INTO parity_settings(key,value,updated_at) VALUES (?,?,?)");
      for (const row of document.data.app_settings) setting.run(row.key as string, row.value as string, row.updated_at as string);
    });
  }
  async listBooks(): Promise<Book[]> {
    const rows = this.db.prepare(`SELECT c.*, COALESCE(d.color,'blue') AS color FROM parity_catalog_items c LEFT JOIN parity_display d ON d.catalog_item_id=c.id ORDER BY c.rowid`).all() as unknown as (CatalogItem & { color: string })[];
    const history = this.db.prepare(`SELECT p.first_name || ' ' || p.last_name AS patron, l.checkout_date AS checkoutAt, l.due_date AS dueDate, l.return_date AS returnedAt, l.status FROM parity_loans l JOIN parity_patrons p ON p.id=l.patron_id WHERE l.catalog_item_id=? ORDER BY l.checkout_date DESC, l.rowid DESC`);
    return rows.map(book => {
      const loans = history.all(book.id) as unknown as Loan[];
      return { id: book.id, catalogId: book.catalog_id, title: book.title, author: book.author ?? "", category: book.genre ?? "", year: book.year?.toString() ?? "", isbn: book.isbn ?? "", color: book.color, description: book.description ?? "", history: loans, status: book.status, patron: loans.find(loan => loan.status === "active" || loan.status === "overdue")?.patron };
    });
  }
  /** Checkout choices: only active patrons may borrow. */
  async listPatrons() { return this.parity.listPatrons({ status: "active" }).map(p => ({ id: p.id, name: `${p.first_name} ${p.last_name}` })).sort((a, b) => a.id.localeCompare(b.id)); }
  async checkout(bookId: string, patronId: string, options?: { dueDays: number; notes: string }) {
    this.parity.transaction(() => {
      const book = this.parity.getCatalogItem(bookId), patron = this.parity.getPatron(patronId);
      if (!book || book.status !== "available") throw new Error("Medium nicht verfügbar.");
      if (!patron || patron.status !== "active") throw new Error("Person nicht aktiv oder nicht gefunden.");
      if (this.parity.listLoans({ catalog_item_id: bookId }).some(l => l.status === "active" || l.status === "overdue")) throw new Error("Medium bereits ausgeliehen.");
      const checkout_date = timestamp(), id = randomUUID();
      this.parity.importLoan({ id, loan_id: `L-${randomUUID().slice(0, 8).toUpperCase()}`, catalog_item_id: bookId, patron_id: patronId, checkout_date, due_date: addDays(checkout_date, options?.dueDays ?? this.parity.getLoanPeriods().default_period), return_date: null, status: "active", notes: options?.notes || null, created_at: checkout_date, updated_at: checkout_date });
      this.parity.updateCatalogItem(bookId, { status: "borrowed" });
    });
  }
  async returnBook(bookId: string, notes = "") {
    this.parity.transaction(() => {
      const active = this.parity.listLoans({ catalog_item_id: bookId }).filter(l => l.status === "active" || l.status === "overdue");
      if (active.length !== 1) throw new Error("Keine aktive Ausleihe.");
      const returnNotes = notes ? `${active[0].notes ?? ""}\nReturn note: ${notes}`.trim() : active[0].notes;
      this.parity.updateLoan(active[0].id, { return_date: timestamp(), status: "returned", notes: returnNotes });
      this.parity.updateCatalogItem(bookId, { status: "available" });
    });
  }
  async extendLoan(bookId: string) {
    this.parity.transaction(() => {
      const active = this.parity.listLoans({ catalog_item_id: bookId }).filter(l => l.status === "active" || l.status === "overdue");
      if (active.length !== 1) throw new Error("Keine aktive Ausleihe.");
      this.parity.updateLoan(active[0].id, { due_date: addDays(active[0].due_date, this.parity.getLoanPeriods().extension_period) });
    });
  }
  listCatalog(): Catalog[] {
    return this.parity.listCatalogItems().map(c => ({ id: c.id, catalog_id: c.catalog_id, title: c.title, type: c.type, status: c.status, language: c.language, author: c.author ?? "", isbn: c.isbn ?? "", publisher: c.publisher ?? "", year: c.year?.toString() ?? "", description: c.description ?? "", genre: c.genre ?? "", location: c.location ?? "" })).sort((a, b) => b.catalog_id.localeCompare(a.catalog_id, undefined, { numeric: true, sensitivity: "base" }));
  }
  saveCatalog(c: Catalog): void {
    if (!c || typeof c !== "object" || typeof c.year !== "string" || (c.year !== "" && !/^\d{1,4}$/.test(c.year))) throw new Error("Ungültiges Medium.");
    const item = { title: c.title, author: c.author || null, isbn: c.isbn || null, publisher: c.publisher || null, year: c.year ? Number(c.year) : null, description: c.description || null, genre: c.genre || null, language: c.language, location: c.location || null, type: c.type, status: c.status };
    this.parity.transaction(() => {
      // "borrowed" is set by checkout. Legacy records already borrowed without a loan stay editable.
      if (c.status === "borrowed" && !(c.id && this.parity.getCatalogItem(c.id)?.status === "borrowed")) throw new Error("Invalid status");
      if (c.id) {
        const open = this.parity.listLoans({ catalog_item_id: c.id }).some(l => l.status === "active" || l.status === "overdue");
        if (open && c.status !== "borrowed") throw new Error("Aktiv ausgeliehenes Medium muss ausgeliehen bleiben.");
        this.parity.updateCatalogItem(c.id, item);
      } else this.parity.createCatalogItem(item);
    });
  }
  listParityPatrons(): UiPatron[] { return this.parity.listPatrons().map(p => ({ id: p.id, membership_id: p.membership_id, first_name: p.first_name, last_name: p.last_name, status: p.status, email: p.email ?? "", phone: p.phone ?? "", address: p.address ?? "", birthdate: p.birthdate ?? "" })); }
  savePatron(p: UiPatron): void {
    if (!p || typeof p !== "object") throw new Error("Ungültige Person.");
    const data = { first_name: p.first_name, last_name: p.last_name, email: p.email || null, phone: p.phone || null, address: p.address || null, birthdate: p.birthdate || null, status: p.status };
    if (p.id) this.parity.updatePatron(p.id, data); else this.parity.createPatron(data);
  }
  getSettings(): Settings { return { ...this.parity.getCatalogIdConfig(), ...this.parity.getLoanPeriods() }; }
  saveSettings(settings: Settings): void { this.parity.transaction(() => { this.parity.setCatalogIdConfig(settings); this.parity.setLoanPeriods(settings); }); }
  close() { this.db.close(); }
}
