import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export type CatalogType = "book" | "dvd" | "cd" | "magazine" | "other";
export type CatalogStatus = "available" | "borrowed" | "reserved" | "damaged" | "lost";
export type PatronStatus = "active" | "inactive" | "suspended";
export type LoanStatus = "active" | "returned" | "overdue" | "lost";
export interface CatalogItem {
  id: string; catalog_id: string; type: CatalogType; title: string;
  author: string | null; isbn: string | null; publisher: string | null;
  year: number | null; description: string | null; genre: string | null;
  language: string; location: string | null; status: CatalogStatus;
  created_at: string; updated_at: string;
}
export interface Patron {
  id: string; membership_id: string; first_name: string; last_name: string;
  email: string | null; phone: string | null; address: string | null;
  birthdate: string | null; status: PatronStatus; created_at: string; updated_at: string;
}
export interface LegacyLoan {
  id: string; loan_id: string; catalog_item_id: string; patron_id: string;
  checkout_date: string; due_date: string; return_date: string | null;
  status: LoanStatus; notes: string | null; created_at: string; updated_at: string;
}
export type CatalogCreate = Pick<CatalogItem, "title"> & Partial<Omit<CatalogItem, "title">>;
export type PatronCreate = Pick<Patron, "first_name" | "last_name"> & Partial<Omit<Patron, "first_name" | "last_name">>;
export type CatalogUpdate = Partial<Omit<CatalogItem, "id" | "created_at" | "updated_at">>;
export type PatronUpdate = Partial<Omit<Patron, "id" | "created_at" | "updated_at">>;
export const MAX_LOAN_DAYS = 365;
export interface LoanPeriods { default_period: number; available_periods: number[]; extension_period: number }
export interface CatalogIdConfig { format: string; last_number: number; last_year: number }
export interface CsvRow {
  row_number: number; title: string | null; author: string | null; publisher: string | null;
  genre: string | null; catalog_id: string | null; isbn: string | null;
  status: "valid" | "warning" | "error"; errors: string[]; warnings: string[];
  duplicate: boolean;
}
export interface CsvPreview {
  total_rows: number; valid_rows: number; warning_rows: number; error_rows: number;
  columns_detected: string[]; has_author_column: boolean; has_publisher_column: boolean; rows: CsvRow[];
}

/** Creates only parity-owned tables; never alters existing desktop tables or user_version. */
export function createParitySchema(db: DatabaseSync): void {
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
}

const catalogFields = ["id", "catalog_id", "type", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "status", "created_at", "updated_at"] as const;
const patronFields = ["id", "membership_id", "first_name", "last_name", "email", "phone", "address", "birthdate", "status", "created_at", "updated_at"] as const;
const loanFields = ["id", "loan_id", "catalog_item_id", "patron_id", "checkout_date", "due_date", "return_date", "status", "notes", "created_at", "updated_at"] as const;
const now = () => new Date().toISOString();
function text(value: unknown, field: string, max = 1000000): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`Invalid ${field}`);
}
function optional(value: unknown, field: string, max = 1000000): void {
  if (value !== null && (typeof value !== "string" || value.length > max)) throw new Error(`Invalid ${field}`);
}
function oneOf(value: unknown, values: readonly string[], field: string): void {
  if (typeof value !== "string" || !values.includes(value)) throw new Error(`Invalid ${field}`);
}
function date(value: unknown, field: string, dateOnly = false): void {
  text(value, field, 40);
  if (dateOnly) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new Error(`Invalid ${field}`);
  } else if (!/^\d{4}-\d{2}-\d{2}(?:[T ][0-9:.]+(?:Z|[+-]\d\d:\d\d)?)?$/.test(value) || Number.isNaN(Date.parse(value))) throw new Error(`Invalid ${field}`);
}
function validateCatalog(c: CatalogItem): void {
  text(c.id, "id", 100); text(c.catalog_id, "catalog_id", 20); text(c.title, "title", 500);
  text(c.language, "language", 50);
  oneOf(c.type, ["book", "dvd", "cd", "magazine", "other"], "type");
  oneOf(c.status, ["available", "borrowed", "reserved", "damaged", "lost"], "status");
  optional(c.author, "author", 255); optional(c.isbn, "isbn", 20); optional(c.publisher, "publisher", 255);
  optional(c.description, "description"); optional(c.genre, "genre", 100); optional(c.location, "location", 100);
  if (c.year !== null && (!Number.isSafeInteger(c.year) || c.year < 0 || c.year > 9999)) throw new Error("Invalid year");
  date(c.created_at, "created_at"); date(c.updated_at, "updated_at");
}
function validatePatron(p: Patron): void {
  text(p.id, "id", 100); text(p.membership_id, "membership_id", 20);
  text(p.first_name, "first_name", 100); text(p.last_name, "last_name", 100);
  optional(p.email, "email", 255); optional(p.phone, "phone", 50); optional(p.address, "address");
  if (p.birthdate !== null) date(p.birthdate, "birthdate", true);
  oneOf(p.status, ["active", "inactive", "suspended"], "status");
  date(p.created_at, "created_at"); date(p.updated_at, "updated_at");
}
function validateLoan(l: LegacyLoan): void {
  for (const key of ["id", "loan_id", "catalog_item_id", "patron_id"] as const) text(l[key], key, key === "loan_id" ? 20 : 100);
  for (const key of ["checkout_date", "due_date", "created_at", "updated_at"] as const) date(l[key], key);
  if (l.return_date !== null) date(l.return_date, "return_date");
  optional(l.notes, "notes"); oneOf(l.status, ["active", "returned", "overdue", "lost"], "status");
}
function parseCsv(content: string): string[][] {
  const firstLine = content.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map(delimiter => {
    let quoted = false, count = 0;
    for (let i = 0; i < firstLine.length; i++) {
      if (firstLine[i] === '"') { if (quoted && firstLine[i + 1] === '"') i++; else quoted = !quoted; }
      else if (!quoted && firstLine[i] === delimiter) count++;
    }
    return count;
  });
  const delimiter = [",", ";", "\t"][counts.indexOf(Math.max(...counts))];
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false, closed = false;
  for (let i = 0; i < content.length; i++) {
    const c = content[i];
    if (quoted) {
      if (c === '"') { if (content[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; } }
      else cell += c;
    } else if (c === '"' && cell === "" && !closed) quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ""; closed = false; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && content[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = ""; closed = false;
    } else if (closed || c === '"') throw new Error("Invalid CSV quoting");
    else cell += c;
  }
  if (quoted) throw new Error("Invalid CSV quoting");
  if (row.length || cell || closed) { row.push(cell); rows.push(row); }
  return rows;
}
// Windows-1252 differs from Latin-1 only in 0x80-0x9F. Mapped here so no runtime ICU variant matters.
const windows1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function decodeCsv(input: string | Uint8Array): string {
  if (typeof input === "string") return input.replace(/^\uFEFF/, "");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(input).replace(/^\uFEFF/, ""); }
  catch { return Array.from(input, byte => byte >= 0x80 && byte <= 0x9f ? windows1252[byte - 0x80] : String.fromCharCode(byte)).join(""); }
}

/** Synchronous local service. Call createParitySchema once before use. No IPC or automatic data migration. */
export class ParityDatabase {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) { this.db = db; }
  /** Group circulation and catalog changes atomically; callback must be synchronous. */
  transaction<T>(fn: () => T): T {
    this.db.exec("SAVEPOINT parity_operation");
    try { const result = fn(); this.db.exec("RELEASE parity_operation"); return result; }
    catch (error) { this.db.exec("ROLLBACK TO parity_operation; RELEASE parity_operation"); throw error; }
  }
  private insert(table: string, fields: readonly string[], value: object): void {
    const record = value as unknown as Record<string, string | number | null>;
    this.db.prepare(`INSERT INTO ${table} (${fields.join(",")}) VALUES (${fields.map(() => "?").join(",")})`).run(...fields.map(f => record[f]));
  }
  private replace(table: string, fields: readonly string[], value: object): void {
    const record = value as unknown as Record<string, string | number | null>;
    this.db.prepare(`UPDATE ${table} SET ${fields.filter(f => f !== "id").map(f => `${f}=?`).join(",")} WHERE id=?`)
      .run(...fields.filter(f => f !== "id").map(f => record[f]), record.id);
  }
  getCatalogItem(id: string): CatalogItem | null {
    text(id, "id", 100);
    return (this.db.prepare("SELECT * FROM parity_catalog_items WHERE id=?").get(id) as unknown as CatalogItem) ?? null;
  }
  listCatalogItems(filter: { type?: CatalogType; status?: CatalogStatus; search?: string } = {}): CatalogItem[] {
    let rows = this.db.prepare("SELECT * FROM parity_catalog_items ORDER BY created_at DESC, id").all() as unknown as CatalogItem[];
    if (filter.type !== undefined) { oneOf(filter.type, ["book", "dvd", "cd", "magazine", "other"], "type"); rows = rows.filter(r => r.type === filter.type); }
    if (filter.status !== undefined) { oneOf(filter.status, ["available", "borrowed", "reserved", "damaged", "lost"], "status"); rows = rows.filter(r => r.status === filter.status); }
    if (filter.search) { const term = filter.search.toLocaleLowerCase(); rows = rows.filter(r => [r.catalog_id, r.title, r.author, r.isbn].some(v => v?.toLocaleLowerCase().includes(term))); }
    return rows;
  }
  createCatalogItem(input: CatalogCreate): CatalogItem {
    return this.transaction(() => {
      const timestamp = now();
      const item: CatalogItem = { id: input.id ?? randomUUID(), catalog_id: input.catalog_id ?? this.reserveCatalogId(), type: input.type ?? "book", title: input.title, author: input.author ?? null, isbn: input.isbn ?? null, publisher: input.publisher ?? null, year: input.year ?? null, description: input.description ?? null, genre: input.genre ?? null, language: input.language ?? "English", location: input.location ?? null, status: input.status ?? "available", created_at: input.created_at ?? timestamp, updated_at: input.updated_at ?? timestamp };
      validateCatalog(item); this.insert("parity_catalog_items", catalogFields, item); return item;
    });
  }
  updateCatalogItem(id: string, changes: CatalogUpdate): CatalogItem {
    return this.transaction(() => {
      const item = this.getCatalogItem(id); if (!item) throw new Error("Catalog item not found");
      const updated = { ...item, ...changes, id: item.id, created_at: item.created_at, updated_at: now() };
      validateCatalog(updated); this.replace("parity_catalog_items", catalogFields, updated); return updated;
    });
  }
  deleteCatalogItem(id: string): void {
    this.transaction(() => {
      if (this.db.prepare("SELECT 1 FROM parity_loans WHERE catalog_item_id=? LIMIT 1").get(id)) throw new Error("Cannot delete catalog item with loan history");
      // The display row is presentation-only; a later failure rolls its removal back.
      this.db.prepare("DELETE FROM parity_display WHERE catalog_item_id=?").run(id);
      if (!this.db.prepare("DELETE FROM parity_catalog_items WHERE id=?").run(id).changes) throw new Error("Catalog item not found");
    });
  }
  getPatron(id: string): Patron | null {
    text(id, "id", 100);
    return (this.db.prepare("SELECT * FROM parity_patrons WHERE id=?").get(id) as unknown as Patron) ?? null;
  }
  listPatrons(filter: { status?: PatronStatus; search?: string } = {}): Patron[] {
    let rows = this.db.prepare("SELECT * FROM parity_patrons ORDER BY created_at DESC, id").all() as unknown as Patron[];
    if (filter.status !== undefined) { oneOf(filter.status, ["active", "inactive", "suspended"], "status"); rows = rows.filter(r => r.status === filter.status); }
    if (filter.search) { const term = filter.search.toLocaleLowerCase(); rows = rows.filter(r => [r.membership_id, r.first_name, r.last_name, r.email].some(v => v?.toLocaleLowerCase().includes(term))); }
    return rows;
  }
  createPatron(input: PatronCreate): Patron {
    return this.transaction(() => {
      const timestamp = now();
      const patron: Patron = { id: input.id ?? randomUUID(), membership_id: input.membership_id ?? `LIB-${randomUUID().slice(0, 8).toUpperCase()}`, first_name: input.first_name, last_name: input.last_name, email: input.email ?? null, phone: input.phone ?? null, address: input.address ?? null, birthdate: input.birthdate ?? null, status: input.status ?? "active", created_at: input.created_at ?? timestamp, updated_at: input.updated_at ?? timestamp };
      validatePatron(patron); this.insert("parity_patrons", patronFields, patron); return patron;
    });
  }
  updatePatron(id: string, changes: PatronUpdate): Patron {
    return this.transaction(() => {
      const patron = this.getPatron(id); if (!patron) throw new Error("Patron not found");
      const updated = { ...patron, ...changes, id: patron.id, created_at: patron.created_at, updated_at: now() };
      validatePatron(updated); this.replace("parity_patrons", patronFields, updated); return updated;
    });
  }
  deletePatron(id: string): void {
    this.transaction(() => {
      if (this.db.prepare("SELECT 1 FROM parity_loans WHERE patron_id=? LIMIT 1").get(id)) throw new Error("Cannot delete patron with loan history");
      if (!this.db.prepare("DELETE FROM parity_patrons WHERE id=?").run(id).changes) throw new Error("Patron not found");
    });
  }
  /** Preserve a complete legacy loan during migration; not a checkout workflow. */
  importLoan(loan: LegacyLoan): void {
    this.transaction(() => {
      validateLoan(loan);
      if (!this.getCatalogItem(loan.catalog_item_id) || !this.getPatron(loan.patron_id)) throw new Error("Loan references missing record");
      this.insert("parity_loans", loanFields, loan);
    });
  }
  getLoan(id: string): LegacyLoan | null {
    text(id, "id", 100);
    return (this.db.prepare("SELECT * FROM parity_loans WHERE id=?").get(id) as unknown as LegacyLoan) ?? null;
  }
  listLoans(filter: { patron_id?: string; catalog_item_id?: string; status?: LoanStatus } = {}): LegacyLoan[] {
    let rows = this.db.prepare("SELECT * FROM parity_loans ORDER BY checkout_date DESC, id").all() as unknown as LegacyLoan[];
    if (filter.patron_id !== undefined) { text(filter.patron_id, "patron_id", 100); rows = rows.filter(row => row.patron_id === filter.patron_id); }
    if (filter.catalog_item_id !== undefined) { text(filter.catalog_item_id, "catalog_item_id", 100); rows = rows.filter(row => row.catalog_item_id === filter.catalog_item_id); }
    if (filter.status !== undefined) { oneOf(filter.status, ["active", "returned", "overdue", "lost"], "status"); rows = rows.filter(row => row.status === filter.status); }
    return rows;
  }
  updateLoan(id: string, changes: Partial<Omit<LegacyLoan, "id" | "created_at" | "updated_at">>): LegacyLoan {
    return this.transaction(() => {
      const loan = this.getLoan(id); if (!loan) throw new Error("Loan not found");
      const updated = { ...loan, ...changes, id: loan.id, created_at: loan.created_at, updated_at: now() };
      validateLoan(updated);
      if (!this.getCatalogItem(updated.catalog_item_id) || !this.getPatron(updated.patron_id)) throw new Error("Loan references missing record");
      this.replace("parity_loans", loanFields, updated);
      return updated;
    });
  }
  listSettings(): { key: string; value: string; updated_at: string }[] {
    return this.db.prepare("SELECT * FROM parity_settings ORDER BY key").all() as unknown as { key: string; value: string; updated_at: string }[];
  }
  getSetting(key: string): string | null {
    text(key, "key", 100);
    const row = this.db.prepare("SELECT value FROM parity_settings WHERE key=?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }
  setSetting(key: string, value: string): void {
    text(key, "key", 100); if (typeof value !== "string" || value.length > 1000000) throw new Error("Invalid value");
    this.transaction(() => { this.db.prepare("INSERT INTO parity_settings VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at").run(key, value, now()); });
  }
  getCatalogIdConfig(): CatalogIdConfig {
    const format = this.getSetting("catalog_id_format") ?? "{number}/{year}";
    const last_number = Number(this.getSetting("catalog_id_last_number") ?? "0"), last_year = Number(this.getSetting("catalog_id_last_year") ?? "0");
    this.validateIdConfig({ format, last_number, last_year }); return { format, last_number, last_year };
  }
  private validateIdConfig(config: CatalogIdConfig): void {
    text(config.format, "format", 100);
    if (!/\{number(?::0?[1-9]\d?d)?\}/.test(config.format) || /[{}]/.test(config.format.replace(/\{number(?::0?[1-9]\d?d)?\}/g, "").replaceAll("{year}", ""))) throw new Error("Invalid catalog ID format");
    if (!Number.isSafeInteger(config.last_number) || config.last_number < 0 || !Number.isInteger(config.last_year) || config.last_year < 0 || config.last_year > 9999) throw new Error("Invalid catalog ID counter");
  }
  setCatalogIdConfig(config: CatalogIdConfig): void {
    this.validateIdConfig(config);
    this.transaction(() => { this.setSetting("catalog_id_format", config.format); this.setSetting("catalog_id_last_number", String(config.last_number)); this.setSetting("catalog_id_last_year", String(config.last_year)); });
  }
  previewCatalogId(year = new Date().getFullYear(), draft?: CatalogIdConfig): { next_id: string; current_number: number; current_year: number } {
    if (!Number.isInteger(year) || year < 0 || year > 9999) throw new Error("Invalid year");
    const config = draft ?? this.getCatalogIdConfig(), current_year = year % 100;
    this.validateIdConfig(config);
    // Only a format naming the year restarts yearly. A four-digit last_year counts like its two-digit form.
    let current_number = !config.format.includes("{year}") || config.last_year % 100 === current_year ? config.last_number + 1 : 1;
    const taken = this.db.prepare("SELECT 1 FROM parity_catalog_items WHERE catalog_id=?");
    for (;; current_number++) {
      const next_id = config.format.replace(/\{number(?::(0?)([1-9]\d?)d)?\}/g, (_match, zero: string | undefined, width: string | undefined) => width ? String(current_number).padStart(Number(width), zero ? "0" : " ") : String(current_number)).replaceAll("{year}", String(current_year));
      text(next_id, "catalog_id", 20);
      if (!taken.get(next_id)) return { next_id, current_number, current_year };
    }
  }
  reserveCatalogId(): string {
    return this.transaction(() => {
      const preview = this.previewCatalogId();
      this.setSetting("catalog_id_last_number", String(preview.current_number)); this.setSetting("catalog_id_last_year", String(preview.current_year));
      return preview.next_id;
    });
  }
  getLoanPeriods(): LoanPeriods {
    const fallback = { default_period: 14, available_periods: [7, 14, 21, 28], extension_period: 7 };
    try { const raw = this.getSetting("loan_periods"); if (!raw) return fallback; const result = { ...fallback, ...JSON.parse(raw) } as LoanPeriods; this.validateLoanPeriods(result);
      // Longer periods can be stored or imported from earlier versions; they are never offered or applied.
      let available_periods = result.available_periods.filter(n => n <= MAX_LOAN_DAYS);
      if (!available_periods.length) available_periods = fallback.available_periods;
      const default_period = available_periods.includes(result.default_period) ? result.default_period : available_periods.includes(fallback.default_period) ? fallback.default_period : Math.max(...available_periods);
      return { default_period, available_periods, extension_period: Math.min(result.extension_period, MAX_LOAN_DAYS) };
    } catch { return fallback; }
  }
  private validateLoanPeriods(value: LoanPeriods): void {
    if (!value || !Number.isSafeInteger(value.default_period) || value.default_period < 1 || !Number.isSafeInteger(value.extension_period) || value.extension_period < 1 || !Array.isArray(value.available_periods) || !value.available_periods.length || !value.available_periods.every(n => Number.isSafeInteger(n) && n > 0) || !value.available_periods.includes(value.default_period)) throw new Error("Invalid loan periods");
  }
  setLoanPeriods(value: LoanPeriods): void {
    this.validateLoanPeriods(value);
    if ([value.default_period, value.extension_period, ...value.available_periods].some(n => n > MAX_LOAN_DAYS)) throw new Error("Invalid loan periods");
    this.setSetting("loan_periods", JSON.stringify(value));
  }
  previewCsv(input: string | Uint8Array): CsvPreview {
    const parsed = parseCsv(decodeCsv(input)), headers = parsed.shift() ?? [];
    const find = (names: string[]) => names.map(name => headers.findIndex(h => h.trim().toLowerCase() === name)).find(i => i >= 0) ?? -1;
    const title = find(["titel", "title"]), author = find(["autor", "author"]), publisher = find(["verlag", "publisher"]), genre = find(["genres", "genre"]), catalog = find(["inventarnr.", "inventarnr", "catalog_id", "inventory_number"]), isbn = find(["isbn"]);
    const seen = new Set<string>();
    const rows: CsvRow[] = [];
    parsed.forEach((cells, index) => {
      if (cells.every(c => !c.trim())) return;
      const get = (i: number) => i < 0 ? null : cells[i]?.trim() || null;
      const item = { row_number: index + 1, title: get(title), author: get(author), publisher: get(publisher), genre: get(genre), catalog_id: get(catalog), isbn: get(isbn) };
      if (item.isbn?.toLowerCase() === "keine") item.isbn = null;
      const errors: string[] = [], warnings: string[] = [];
      if (!item.title) errors.push("Title is required"); else if (item.title.length > 500) errors.push("Title is too long");
      if (!item.catalog_id) errors.push("Inventory number is required"); else if (item.catalog_id.length > 20) errors.push("Inventory number is too long");
      if ((item.author?.length ?? 0) > 255 || (item.publisher?.length ?? 0) > 255 || (item.genre?.length ?? 0) > 100 || (item.isbn?.length ?? 0) > 20) errors.push("Field is too long");
      if (item.isbn) { const digits = item.isbn.replace(/\D/g, "").length; if (digits && digits !== 10 && digits !== 13) warnings.push("ISBN may be invalid"); }
      const duplicate = !!item.catalog_id && (seen.has(item.catalog_id) || !!this.db.prepare("SELECT 1 FROM parity_catalog_items WHERE catalog_id=?").get(item.catalog_id));
      if (item.catalog_id) seen.add(item.catalog_id);
      rows.push({ ...item, status: errors.length ? "error" : warnings.length ? "warning" : "valid", errors, warnings, duplicate });
    });
    return { total_rows: rows.length, valid_rows: rows.filter(r => r.status === "valid").length, warning_rows: rows.filter(r => r.status === "warning").length, error_rows: rows.filter(r => r.status === "error").length, columns_detected: headers, has_author_column: author >= 0, has_publisher_column: publisher >= 0, rows };
  }
  importCsv(input: string | Uint8Array, duplicateHandling: "skip" | "update" = "skip", defaultLanguage = "German"): { success_count: number; skipped_count: number; updated_count: number; error_count: number; errors: { row_number: number; error: string }[] } {
    oneOf(duplicateHandling, ["skip", "update"], "duplicate handling"); text(defaultLanguage, "language", 50);
    const preview = this.previewCsv(input);
    return this.transaction(() => {
      const result = { success_count: 0, skipped_count: 0, updated_count: 0, error_count: 0, errors: [] as { row_number: number; error: string }[] };
      for (const row of preview.rows) {
        if (row.status === "error" || !row.catalog_id || !row.title) { result.error_count++; result.errors.push({ row_number: row.row_number, error: row.errors.join("; ") }); continue; }
        const existing = this.db.prepare("SELECT * FROM parity_catalog_items WHERE catalog_id=?").get(row.catalog_id) as unknown as CatalogItem | undefined;
        if (existing) {
          if (duplicateHandling === "skip") { result.skipped_count++; continue; }
          this.updateCatalogItem(existing.id, { title: row.title, author: row.author || existing.author, publisher: row.publisher || existing.publisher, genre: row.genre || existing.genre, isbn: row.isbn || existing.isbn }); result.updated_count++;
        } else {
          this.createCatalogItem({ catalog_id: row.catalog_id, title: row.title, author: row.author, publisher: row.publisher, genre: row.genre, isbn: row.isbn, language: defaultLanguage }); result.success_count++;
        }
      }
      return result;
    });
  }
  patronLoanHistory(id: string) {
    const patron = this.getPatron(id); if (!patron) throw new Error("Patron not found");
    const loans = this.db.prepare(`SELECT l.loan_id, c.catalog_id, c.title, c.author, l.checkout_date, l.due_date, l.return_date, l.status FROM parity_loans l JOIN parity_catalog_items c ON c.id=l.catalog_item_id WHERE l.patron_id=? ORDER BY l.checkout_date DESC`).all(id) as unknown as { loan_id: string; catalog_id: string; title: string; author: string | null; checkout_date: string; due_date: string; return_date: string | null; status: LoanStatus }[];
    return { patron_id: patron.id, membership_id: patron.membership_id, patron_name: `${patron.first_name} ${patron.last_name}`, total_loans: loans.length, active_loans: loans.filter(l => l.status === "active" || l.status === "overdue").length, loans };
  }
  bookLoanHistory(id: string) {
    const item = this.getCatalogItem(id); if (!item) throw new Error("Catalog item not found");
    const loans = this.db.prepare(`SELECT l.loan_id, p.id AS patron_id, p.membership_id, p.first_name || ' ' || p.last_name AS patron_name, l.checkout_date, l.due_date, l.return_date, l.status FROM parity_loans l JOIN parity_patrons p ON p.id=l.patron_id WHERE l.catalog_item_id=? ORDER BY l.checkout_date DESC`).all(id);
    return { item_id: item.id, catalog_id: item.catalog_id, title: item.title, author: item.author, total_loans: loans.length, loans };
  }
  yearlyStatistics(year = new Date().getFullYear()) {
    if (!Number.isInteger(year) || year < 0 || year > 9999) throw new Error("Invalid year");
    const prefix = String(year).padStart(4, "0");
    const summary = this.db.prepare("SELECT COUNT(*) AS total_loans, COUNT(DISTINCT catalog_item_id) AS unique_books, COUNT(DISTINCT patron_id) AS unique_patrons FROM parity_loans WHERE substr(checkout_date,1,4)=?").get(prefix) as unknown as { total_loans: number; unique_books: number; unique_patrons: number };
    const top_borrowed_books = this.db.prepare(`SELECT c.id AS item_id, c.catalog_id, c.title, c.author, COUNT(*) AS loan_count FROM parity_loans l JOIN parity_catalog_items c ON c.id=l.catalog_item_id WHERE substr(l.checkout_date,1,4)=? GROUP BY c.id ORDER BY loan_count DESC, c.id LIMIT 10`).all(prefix);
    const months = this.db.prepare("SELECT CAST(substr(checkout_date,6,2) AS INTEGER) AS month, COUNT(*) AS count FROM parity_loans WHERE substr(checkout_date,1,4)=? GROUP BY month").all(prefix) as unknown as { month: number; count: number }[];
    return { year, ...summary, top_borrowed_books, monthly_breakdown: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: months.find(m => m.month === i + 1)?.count ?? 0 })) };
  }
}
