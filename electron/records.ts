import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { yearOf } from "../src/acquisitions";
import { catalogStatuses, catalogTypes, isOpenLoan, LibraryError, loanStatuses, MAX_COVER_BYTES, patronStatuses } from "../src/domain";
import type { CatalogStatus, CatalogType, CoverInfo, CoverInput, LoanStatus, PatronStatus } from "../src/domain";
import { normalizeIsbn, toIsbn13 } from "../src/isbn-lookup";

export interface CatalogRecord {
  id: string; catalog_id: string; type: CatalogType; title: string;
  author: string | null; isbn: string | null; publisher: string | null;
  year: number | null; description: string | null; genre: string | null;
  language: string; location: string | null; status: CatalogStatus;
  created_at: string; updated_at: string;
  call_number: string | null; min_age: number | null; series: string | null; series_volume: string | null;
}
export interface PatronRecord {
  id: string; membership_id: string; first_name: string; last_name: string;
  email: string | null; phone: string | null; address: string | null;
  birthdate: string | null; status: PatronStatus; created_at: string; updated_at: string;
}
export interface LoanRecord {
  id: string; loan_id: string; catalog_item_id: string; patron_id: string;
  checkout_date: string; due_date: string; return_date: string | null;
  status: LoanStatus; notes: string | null; created_at: string; updated_at: string;
}

const catalogFields = ["id", "catalog_id", "type", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "status", "created_at", "updated_at", "call_number", "min_age", "series", "series_volume"] as const;
const shelvingFields = new Set<string>(["call_number", "min_age", "series", "series_volume"]);
const patronFields = ["id", "membership_id", "first_name", "last_name", "email", "phone", "address", "birthdate", "status", "created_at", "updated_at"] as const;
const loanFields = ["id", "loan_id", "catalog_item_id", "patron_id", "checkout_date", "due_date", "return_date", "status", "notes", "created_at", "updated_at"] as const;
export const now = () => new Date().toISOString();

const invalid = (field: string) => new LibraryError("ERR_INPUT", `Invalid ${field}`);
export function text(value: unknown, field: string, max = 1000000): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw invalid(field);
}
function optional(value: unknown, field: string, max = 1000000): void {
  if (value !== null && (typeof value !== "string" || value.length > max)) throw invalid(field);
}
export function oneOf(value: unknown, values: readonly string[], field: string): void {
  if (typeof value !== "string" || !values.includes(value)) throw invalid(field);
}
function date(value: unknown, field: string, dateOnly = false): void {
  text(value, field, 40);
  if (dateOnly) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw invalid(field);
  } else if (!/^\d{4}-\d{2}-\d{2}(?:[T ][0-9:.]+(?:Z|[+-]\d\d:\d\d)?)?$/.test(value) || Number.isNaN(Date.parse(value))) throw invalid(field);
}
/** The picture of a cover to store. Only the renderer's re-encoded JPEG is expected, so anything else is refused. */
function picture(image: unknown): Buffer {
  if (typeof image !== "string" || image.length > Math.ceil(MAX_COVER_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) throw invalid("cover");
  const bytes = Buffer.from(image, "base64");
  if (bytes.length > MAX_COVER_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw invalid("cover");
  return bytes;
}
function validateCatalog(c: CatalogRecord): void {
  text(c.id, "id", 100); text(c.catalog_id, "catalog_id", 20); text(c.title, "title", 500);
  text(c.language, "language", 50);
  oneOf(c.type, catalogTypes, "type");
  oneOf(c.status, catalogStatuses, "status");
  optional(c.author, "author", 255); optional(c.isbn, "isbn", 20); optional(c.publisher, "publisher", 255);
  optional(c.description, "description"); optional(c.genre, "genre", 100); optional(c.location, "location", 100);
  if (c.year !== null && (!Number.isSafeInteger(c.year) || c.year < 0 || c.year > 9999)) throw invalid("year");
  optional(c.call_number, "call_number", 50); optional(c.series, "series", 255); optional(c.series_volume, "series_volume", 20);
  if (c.min_age !== null && (!Number.isSafeInteger(c.min_age) || c.min_age < 0 || c.min_age > 99)) throw invalid("min_age");
  date(c.created_at, "created_at"); date(c.updated_at, "updated_at");
}
function validatePatron(p: PatronRecord): void {
  text(p.id, "id", 100); text(p.membership_id, "membership_id", 20);
  text(p.first_name, "first_name", 100); text(p.last_name, "last_name", 100);
  optional(p.email, "email", 255); optional(p.phone, "phone", 50); optional(p.address, "address");
  if (p.birthdate !== null) date(p.birthdate, "birthdate", true);
  oneOf(p.status, patronStatuses, "status");
  date(p.created_at, "created_at"); date(p.updated_at, "updated_at");
}
function validateLoan(l: LoanRecord): void {
  for (const key of ["id", "loan_id", "catalog_item_id", "patron_id"] as const) text(l[key], key, key === "loan_id" ? 20 : 100);
  for (const key of ["checkout_date", "due_date", "created_at", "updated_at"] as const) date(l[key], key);
  if (l.return_date !== null) date(l.return_date, "return_date");
  optional(l.notes, "notes"); oneOf(l.status, loanStatuses, "status");
}

/** Validated rows of the catalog, patron, loan and setting tables. Business rules live in library.ts. */
export class Records {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) { this.db = db; }
  /** Nestable atomic group; the callback must be synchronous. */
  transaction<T>(fn: () => T): T {
    this.db.exec("SAVEPOINT parity_operation");
    try { const result = fn(); this.db.exec("RELEASE parity_operation"); return result; }
    catch (error) { this.db.exec("ROLLBACK TO parity_operation; RELEASE parity_operation"); throw error; }
  }
  private write(sql: string, values: (string | number | null)[]): void {
    try { this.db.prepare(sql).run(...values); }
    catch (error) {
      // SQLITE_CONSTRAINT_PRIMARYKEY and SQLITE_CONSTRAINT_UNIQUE.
      const code = (error as { errcode?: number }).errcode;
      throw code === 1555 || code === 2067 ? new LibraryError("ERR_DUPLICATE") : error;
    }
  }
  private insert(table: string, fields: readonly string[], value: object): void {
    const record = value as Record<string, string | number | null>;
    this.write(`INSERT INTO ${table} (${fields.join(",")}) VALUES (${fields.map(() => "?").join(",")})`, fields.map(f => record[f]));
  }
  private replace(table: string, fields: readonly string[], value: object): void {
    const record = value as Record<string, string | number | null>;
    const columns = fields.filter(f => f !== "id");
    this.write(`UPDATE ${table} SET ${columns.map(f => `${f}=?`).join(",")} WHERE id=?`, [...columns.map(f => record[f]), record.id]);
  }
  private get<T>(table: string, id: string): T | null {
    text(id, "id", 100);
    return (this.db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id) as unknown as T) ?? null;
  }

  catalogItem(id: string): CatalogRecord | null { return this.get<CatalogRecord>("parity_catalog_items", id); }
  catalogItems(): CatalogRecord[] { return this.db.prepare("SELECT * FROM parity_catalog_items ORDER BY created_at DESC, id").all() as unknown as CatalogRecord[]; }
  catalogItemByNumber(catalogId: string): CatalogRecord | null {
    return (this.db.prepare("SELECT * FROM parity_catalog_items WHERE catalog_id=?").get(catalogId) as unknown as CatalogRecord) ?? null;
  }
  addCatalogItem(input: Pick<CatalogRecord, "catalog_id" | "title"> & Partial<CatalogRecord>): void {
    const timestamp = now();
    const item: CatalogRecord = { id: input.id ?? randomUUID(), catalog_id: input.catalog_id, type: input.type ?? "book", title: input.title, author: input.author ?? null, isbn: input.isbn ?? null, publisher: input.publisher ?? null, year: input.year ?? null, description: input.description ?? null, genre: input.genre ?? null, language: input.language ?? "English", location: input.location ?? null, status: input.status ?? "available", created_at: input.created_at ?? timestamp, updated_at: input.updated_at ?? timestamp, call_number: input.call_number ?? null, min_age: input.min_age ?? null, series: input.series ?? null, series_volume: input.series_volume ?? null };
    validateCatalog(item);
    // An empty detail stays out: the upgrade from version 1 adds records before version 6 has added the columns.
    this.insert("parity_catalog_items", catalogFields.filter(field => !shelvingFields.has(field) || item[field] !== null), item);
  }
  updateCatalogItem(id: string, changes: Partial<CatalogRecord>): void {
    const item = this.catalogItem(id); if (!item) throw new LibraryError("ERR_NOT_FOUND", "Catalog item not found");
    const updated = { ...item, ...changes, id: item.id, created_at: item.created_at, updated_at: now() };
    validateCatalog(updated); this.replace("parity_catalog_items", catalogFields, updated);
  }
  /** Removes the presentation-only display row, the cover and the stocktake rows too. Fails on loan references. */
  removeCatalogItem(id: string): void {
    this.transaction(() => {
      this.db.prepare("DELETE FROM parity_display WHERE catalog_item_id=?").run(id);
      this.db.prepare("DELETE FROM item_covers WHERE catalog_item_id=?").run(id);
      this.db.prepare("DELETE FROM stocktake_items WHERE catalog_item_id=?").run(id);
      if (!this.db.prepare("DELETE FROM parity_catalog_items WHERE id=?").run(id).changes) throw new LibraryError("ERR_NOT_FOUND", "Catalog item not found");
    });
  }

  /** The covers of all media, without their contents. */
  covers(): Map<string, CoverInfo> {
    const rows = this.db.prepare("SELECT catalog_item_id AS itemId, source, updated_at AS version FROM item_covers").all() as unknown as (CoverInfo & { itemId: string })[];
    return new Map(rows.map(({ itemId, source, version }) => [itemId, { source, version }]));
  }
  /** The cover of one medium with its contents: the stored picture, or the ISBN of one that is not stored. */
  storedCover(catalogItemId: string): { isbn: string | null; image: Uint8Array | null } | undefined {
    return this.db.prepare("SELECT isbn, image FROM item_covers WHERE catalog_item_id=?").get(catalogItemId) as { isbn: string | null; image: Uint8Array | null } | undefined;
  }
  /** Replaces the cover of one medium, or removes it with null. */
  setCover(catalogItemId: string, cover: CoverInput | null): void {
    if (cover === null) { this.db.prepare("DELETE FROM item_covers WHERE catalog_item_id=?").run(catalogItemId); return; }
    oneOf(cover?.source, ["openlibrary", "file", "dnb"], "cover");
    let isbn: string | null = null, image: Buffer | null = null;
    if (cover.source === "dnb") {
      const valid = typeof cover.isbn === "string" ? normalizeIsbn(cover.isbn) : undefined;
      if (!valid) throw invalid("cover");
      // The cover address of the German National Library accepts only the 13-digit form.
      isbn = toIsbn13(valid);
    } else image = picture(cover.image);
    this.db.prepare("INSERT OR REPLACE INTO item_covers VALUES (?, ?, ?, ?, ?)").run(catalogItemId, cover.source, isbn, image, now());
  }

  /** Gives a medium a cover of its own like that of another: of the German National Library that is the reference alone. */
  copyCover(fromId: string, toId: string): void {
    this.db.prepare("INSERT INTO item_covers SELECT ?, source, isbn, image, ? FROM item_covers WHERE catalog_item_id=?").run(toId, now(), fromId);
  }

  patron(id: string): PatronRecord | null { return this.get<PatronRecord>("parity_patrons", id); }
  patrons(): PatronRecord[] { return this.db.prepare("SELECT * FROM parity_patrons ORDER BY created_at DESC, id").all() as unknown as PatronRecord[]; }
  addPatron(input: Pick<PatronRecord, "first_name" | "last_name"> & Partial<PatronRecord>): void {
    const timestamp = now();
    const patron: PatronRecord = { id: input.id ?? randomUUID(), membership_id: input.membership_id ?? `LIB-${randomUUID().slice(0, 8).toUpperCase()}`, first_name: input.first_name, last_name: input.last_name, email: input.email ?? null, phone: input.phone ?? null, address: input.address ?? null, birthdate: input.birthdate ?? null, status: input.status ?? "active", created_at: input.created_at ?? timestamp, updated_at: input.updated_at ?? timestamp };
    validatePatron(patron); this.insert("parity_patrons", patronFields, patron);
  }
  updatePatron(id: string, changes: Partial<PatronRecord>): void {
    const patron = this.patron(id); if (!patron) throw new LibraryError("ERR_NOT_FOUND", "Patron not found");
    const updated = { ...patron, ...changes, id: patron.id, created_at: patron.created_at, updated_at: now() };
    validatePatron(updated); this.replace("parity_patrons", patronFields, updated);
  }
  removePatron(id: string): void {
    if (!this.db.prepare("DELETE FROM parity_patrons WHERE id=?").run(id).changes) throw new LibraryError("ERR_NOT_FOUND", "Patron not found");
  }

  loan(id: string): LoanRecord | null { return this.get<LoanRecord>("parity_loans", id); }
  loanCount(catalogItemId: string): number {
    return (this.db.prepare("SELECT COUNT(*) AS count FROM parity_loans WHERE catalog_item_id=?").get(catalogItemId) as { count: number }).count;
  }
  hasLoans(column: "catalog_item_id" | "patron_id", id: string): boolean {
    return Boolean(this.db.prepare(`SELECT 1 FROM parity_loans WHERE ${column}=? LIMIT 1`).get(id));
  }
  openLoans(catalogItemId: string): LoanRecord[] {
    text(catalogItemId, "catalog_item_id", 100);
    const rows = this.db.prepare("SELECT * FROM parity_loans WHERE catalog_item_id=? ORDER BY checkout_date DESC, id").all(catalogItemId) as unknown as LoanRecord[];
    return rows.filter(loan => isOpenLoan(loan.status));
  }
  addLoan(loan: LoanRecord): void {
    validateLoan(loan); this.requireReferences(loan); this.insert("parity_loans", loanFields, loan);
  }
  updateLoan(id: string, changes: Partial<LoanRecord>): void {
    const loan = this.loan(id); if (!loan) throw new LibraryError("ERR_NO_LOAN", "Loan not found");
    const updated = { ...loan, ...changes, id: loan.id, created_at: loan.created_at, updated_at: now() };
    validateLoan(updated); this.requireReferences(updated); this.replace("parity_loans", loanFields, updated);
  }
  private requireReferences(loan: LoanRecord): void {
    if (!this.catalogItem(loan.catalog_item_id) || !this.patron(loan.patron_id)) throw new LibraryError("ERR_NOT_FOUND", "Loan references missing record");
  }

  /** The latest closed year. It locks itself and all earlier years. */
  closedThrough(): number | undefined {
    return (this.db.prepare("SELECT MAX(year) AS year FROM acq_closed_years").get() as { year: number | null }).year ?? undefined;
  }
  isLocked(date: string): boolean {
    const through = this.closedThrough();
    return through !== undefined && yearOf(date) <= through;
  }
  /** Every change to an acquisitions record passes its old and its new date through here. */
  assertOpen(date: string): void {
    if (this.isLocked(date)) throw new LibraryError("ERR_YEAR_CLOSED", "The year is closed");
  }
  /** The retirement date of a retired copy. */
  retiredOn(catalogItemId: string): string | undefined {
    return (this.db.prepare("SELECT retired_on AS date FROM acq_retirements WHERE catalog_item_id=?").get(catalogItemId) as { date: string } | undefined)?.date;
  }

  setting(key: string): string | null {
    text(key, "key", 100);
    const row = this.db.prepare("SELECT value FROM parity_settings WHERE key=?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }
  setSetting(key: string, value: string): void {
    text(key, "key", 100); if (typeof value !== "string" || value.length > 1000000) throw invalid("value");
    this.write("INSERT INTO parity_settings VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at", [key, value, now()]);
  }
}
