import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Book, LendingRefusal, Loan, Patron as Borrower } from "../src/api";
import { MAX_COPIES, type Origin, type Retirement } from "../src/acquisitions";
import { addCalendarDays, defaultLoanPeriods, exceedsMaximum, extendedDueDate, formatCatalogId, isCatalogIdFormat, isLoanDays, isLoanPeriods, isOpenLoan, LibraryError, loanStatusAt, MAX_LOAN_DAYS } from "../src/domain";
import type { Catalog, CatalogInput, CsvPreview, CsvPreviewRow, CsvResult, DuplicateHandling, LoanPeriods, LoanStatus, Patron, PatronLoan, Report, ReportRequest, Settings } from "../src/domain";
import { compareInventoryNumbers } from "../src/cataloguing";
import { clearable, editFields, enteredValue, storedValue, type EditChanges, type EditItem } from "../src/edit-several";
import { translate, type Language } from "../src/i18n";
import { reasonKeys } from "../src/validation";
import { previewCsv, writeCsv } from "./csv";
import type { LegacyDocument } from "./legacy";
import { now, oneOf, Records, text } from "./records";
import type { CatalogRecord, LoanRecord, PatronRecord } from "./records";

type IdConfig = Pick<Settings, "format" | "last_number" | "last_year">;
/** What undoing a return needs: the loan and medium as they were, and what must still be true. */
type ReturnReceipt = {
  id: string; loanId: string; loanStatus: LoanStatus; notes: string | null; bookStatus: CatalogRecord["status"];
  /** As the return wrote it, so that any later change to the loan is noticed. */
  updatedAt: string;
  loanCount: number; patronStatus: PatronRecord["status"];
};

/** The record column of each field that several media can be edited in. */
const editColumns = { category: "genre", location: "location", minAge: "min_age", series: "series", type: "type" } as const;

/** The stored form of a year as typed. */
export function yearValue(year: string): number | null {
  if (typeof year !== "string" || (year !== "" && !/^\d{1,4}$/.test(year))) throw new LibraryError("ERR_INPUT", "Invalid year");
  return year ? Number(year) : null;
}

/** The record fields a CSV row gives a value for; `counts` says which text is one. */
function csvValues(row: CsvPreviewRow, counts: (value: string) => boolean = () => true): Partial<CatalogRecord> {
  const { title, author, publisher, year, isbn, genre, type, language, location, call_number, min_age, series, series_volume, description } = row;
  const values = { title, author, publisher, isbn, genre, type, language, location, call_number, series, series_volume, description,
    year: year == null ? null : Number(year), min_age: min_age == null ? null : Number(min_age) };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value != null && (typeof value !== "string" || counts(value))));
}

/** The stored form of the shelving details as typed: without surrounding spaces. A detail not given is left out, so that it stays. */
function shelvingValues(input: CatalogInput): Partial<CatalogRecord> {
  const values: Partial<CatalogRecord> = {};
  for (const key of ["call_number", "min_age", "series", "series_volume"] as const) {
    const given: unknown = input[key];
    if (given === undefined) continue;
    if (typeof given !== "string") throw new LibraryError("ERR_INPUT", `Invalid ${key}`);
    const value = given.trim();
    if (key !== "min_age") values[key] = value || null;
    else if (!value || /^\d{1,2}$/.test(value)) values.min_age = value ? Number(value) : null;
    else throw new LibraryError("ERR_INPUT", "Invalid min_age");
  }
  return values;
}

/** Circulation, catalog, patron, settings and report rules of one open library. Every change is atomic. */
export class Library {
  private readonly db: DatabaseSync;
  private readonly records: Records;
  /** The latest return of each medium since the library was opened. Kept in memory only. */
  private readonly returns = new Map<string, ReturnReceipt>();
  constructor(db: DatabaseSync) {
    this.db = db;
    this.records = new Records(db);
  }

  /** Open loans carry the status derived for `now`; stored rows stay as they are. */
  listBooks(now = new Date()): Book[] {
    const rows = this.db.prepare(`SELECT c.*, COALESCE(d.color,'blue') AS color FROM parity_catalog_items c LEFT JOIN parity_display d ON d.catalog_item_id=c.id ORDER BY c.rowid`).all() as unknown as (CatalogRecord & { color: string })[];
    const history = this.db.prepare(`SELECT p.first_name || ' ' || p.last_name AS patron, l.checkout_date AS checkoutAt, l.due_date AS dueDate, l.return_date AS returnedAt, l.status FROM parity_loans l JOIN parity_patrons p ON p.id=l.patron_id WHERE l.catalog_item_id=? ORDER BY l.checkout_date DESC, l.rowid DESC`);
    const origins = this.origins();
    const retired = this.db.prepare("SELECT catalog_item_id AS itemId, retired_on AS date, reason, note FROM acq_retirements").all() as unknown as (Omit<Retirement, "locked"> & { itemId: string })[];
    const retirements = new Map(retired.map(({ itemId, ...retirement }) => [itemId, { ...retirement, locked: this.records.isLocked(retirement.date) }]));
    const covers = this.records.covers();
    return rows.map(book => {
      const loans = (history.all(book.id) as unknown as Required<Loan>[]).map(loan => ({ ...loan, status: loanStatusAt(loan.status, loan.dueDate, now) }));
      return { id: book.id, catalogId: book.catalog_id, title: book.title, author: book.author ?? "", category: book.genre ?? "", year: book.year?.toString() ?? "", isbn: book.isbn ?? "", color: book.color, description: book.description ?? "", publisher: book.publisher ?? "", language: book.language, location: book.location ?? "", type: book.type, callNumber: book.call_number ?? "", minAge: book.min_age?.toString() ?? "", series: book.series ?? "", seriesVolume: book.series_volume ?? "", addedAt: book.created_at, history: loans, status: book.status, patron: loans.find(loan => isOpenLoan(loan.status))?.patron, origin: origins.get(book.id), retirement: retirements.get(book.id), undoReturn: this.undoableReturn(book.id)?.id, cover: covers.get(book.id) };
    });
  }
  /** For display. Lists carry covers without contents. */
  cover(itemId: string) { return this.records.storedCover(itemId); }
  private origins(): Map<string, Origin> {
    const purchases = this.db.prepare("SELECT l.catalog_item_id AS itemId, i.supplier, i.invoice_date AS date, l.price_cents AS price FROM acq_invoice_items l JOIN acq_invoices i ON i.id=l.invoice_id").all() as unknown as { itemId: string; supplier: string; date: string; price: number }[];
    const donations = this.db.prepare("SELECT catalog_item_id AS itemId, donated_on AS date, donor FROM acq_donations").all() as unknown as { itemId: string; date: string; donor: string }[];
    return new Map<string, Origin>([
      ...purchases.map(({ itemId, ...purchase }) => [itemId, { type: "purchase", ...purchase }] as const),
      ...donations.map(({ itemId, ...donation }) => [itemId, { type: "donation", ...donation }] as const)
    ]);
  }
  /** Checkout choices: only active patrons may borrow. */
  listBorrowers(): Borrower[] {
    return this.records.patrons().filter(p => p.status === "active").map(p => ({ id: p.id, name: `${p.first_name} ${p.last_name}`, membershipId: p.membership_id }))
      .sort((a, b) => a.name.localeCompare(b.name, "de") || a.membershipId.localeCompare(b.membershipId));
  }

  checkout(bookId: string, patronId: string, options?: { dueDays: number; notes: string }): void {
    if (options && !isLoanDays(options.dueDays)) throw new LibraryError("ERR_PERIOD", "Invalid loan period");
    if (options && (typeof options.notes !== "string" || options.notes.length > 10000)) throw new LibraryError("ERR_INPUT", "Invalid notes");
    this.records.transaction(() => {
      const book = this.records.catalogItem(bookId), patron = this.records.patron(patronId);
      if (book && this.records.retiredOn(book.id)) throw new LibraryError("ERR_RETIRED", "Retired items cannot be borrowed");
      if (!book || book.status !== "available") throw new LibraryError("ERR_UNAVAILABLE", "Item is not available");
      if (!patron || patron.status !== "active") throw new LibraryError("ERR_PATRON", "Patron is not active or does not exist");
      if (this.records.openLoans(bookId).length) throw new LibraryError("ERR_UNAVAILABLE", "Item already has an open loan");
      const checkout_date = now();
      this.records.addLoan({ id: randomUUID(), loan_id: `L-${randomUUID().slice(0, 8).toUpperCase()}`, catalog_item_id: bookId, patron_id: patronId, checkout_date, due_date: addCalendarDays(checkout_date, options?.dueDays ?? this.loanPeriods().default_period), return_date: null, status: "active", notes: options?.notes || null, created_at: checkout_date, updated_at: checkout_date });
      this.records.updateCatalogItem(bookId, { status: "borrowed" });
    });
  }
  /** For a library whose records were replaced from outside. */
  forgetReturns(): void { this.returns.clear(); }
  /** Lends all media or none. A medium that cannot be lent is reported, the first in list order; anything else throws. */
  checkoutMany(bookIds: string[], patronId: string, options: { dueDays: number; notes: string }): LendingRefusal | undefined {
    if (!Array.isArray(bookIds) || !bookIds.length || bookIds.length > MAX_COPIES || new Set(bookIds).size !== bookIds.length) throw new LibraryError("ERR_INPUT", "Invalid list of items");
    let refusal: LendingRefusal | undefined;
    try {
      this.records.transaction(() => {
        for (const itemId of bookIds) {
          try { this.checkout(itemId, patronId, options); }
          catch (error) {
            if (error instanceof LibraryError && (error.code === "ERR_UNAVAILABLE" || error.code === "ERR_RETIRED")) refusal = { itemId, code: error.code };
            throw error;
          }
        }
      });
    } catch (error) { if (!refusal) throw error; }
    return refusal;
  }
  /** Returns the id under which `undoReturn` reverses this return. */
  returnBook(bookId: string, notes = ""): string {
    if (typeof notes !== "string" || notes.length > 10000) throw new LibraryError("ERR_INPUT", "Invalid notes");
    const receipt = this.records.transaction(() => {
      const loan = this.openLoan(bookId);
      const bookStatus = this.records.catalogItem(bookId)!.status, patronStatus = this.records.patron(loan.patron_id)!.status;
      const returnNotes = notes ? `${loan.notes ?? ""}\nReturn note: ${notes}`.trim() : loan.notes;
      this.records.updateLoan(loan.id, { return_date: now(), status: "returned", notes: returnNotes });
      this.records.updateCatalogItem(bookId, { status: "available" });
      return { id: randomUUID(), loanId: loan.id, loanStatus: loan.status, notes: loan.notes, bookStatus, updatedAt: this.records.loan(loan.id)!.updated_at, loanCount: this.records.loanCount(bookId), patronStatus };
    });
    this.returns.set(bookId, receipt);
    return receipt.id;
  }
  /** Reopens the returned loan as it was, unless a later change concerning lending rules that out. */
  undoReturn(returnId: string): void {
    const bookId = this.records.transaction(() => {
      const bookId = [...this.returns].find(([, receipt]) => receipt.id === returnId)?.[0];
      const receipt = bookId === undefined ? undefined : this.undoableReturn(bookId);
      if (!bookId || !receipt) throw new LibraryError("ERR_UNDO", "The return can no longer be undone");
      this.records.updateLoan(receipt.loanId, { return_date: null, status: receipt.loanStatus, notes: receipt.notes });
      this.records.updateCatalogItem(bookId, { status: receipt.bookStatus });
      return bookId;
    });
    this.returns.delete(bookId);
  }
  private undoableReturn(bookId: string): ReturnReceipt | undefined {
    const receipt = this.returns.get(bookId);
    if (!receipt) return;
    const loan = this.records.loan(receipt.loanId), book = this.records.catalogItem(bookId);
    const holds = loan?.updated_at === receipt.updatedAt
      && book?.status === "available" && !this.records.retiredOn(bookId)
      && !this.records.openLoans(bookId).length && this.records.loanCount(bookId) === receipt.loanCount
      && this.records.patron(loan.patron_id)?.status === receipt.patronStatus;
    return holds ? receipt : undefined;
  }
  extendLoan(bookId: string, now = new Date()): void {
    this.records.transaction(() => {
      const loan = this.openLoan(bookId);
      this.records.updateLoan(loan.id, { due_date: extendedDueDate(loan.due_date, this.loanPeriods().extension_period, now) });
    });
  }
  private openLoan(bookId: string): LoanRecord {
    const open = this.records.openLoans(bookId);
    if (open.length !== 1) throw new LibraryError("ERR_NO_LOAN", "No open loan");
    return open[0];
  }

  listCatalog(): Catalog[] {
    const covers = this.records.covers();
    return this.records.catalogItems().map(c => ({ cover: covers.get(c.id), id: c.id, catalog_id: c.catalog_id, title: c.title, type: c.type, status: c.status, language: c.language, author: c.author ?? "", isbn: c.isbn ?? "", publisher: c.publisher ?? "", year: c.year?.toString() ?? "", description: c.description ?? "", genre: c.genre ?? "", location: c.location ?? "", call_number: c.call_number ?? "", min_age: c.min_age?.toString() ?? "", series: c.series ?? "", series_volume: c.series_volume ?? "" })).sort((a, b) => b.catalog_id.localeCompare(a.catalog_id, undefined, { numeric: true, sensitivity: "base" }));
  }
  /** Creates with the next free catalog ID when `id` is absent. Returns the record ID. */
  saveCatalog(c: CatalogInput): string {
    if (!c || typeof c !== "object") throw new LibraryError("ERR_INPUT", "Invalid catalog item");
    const item = { title: c.title, author: c.author || null, isbn: c.isbn || null, publisher: c.publisher || null, year: yearValue(c.year), description: c.description || null, genre: c.genre || null, language: c.language, location: c.location || null, type: c.type, status: c.status, ...shelvingValues(c) };
    return this.records.transaction(() => {
      // "borrowed" is set by checkout. Legacy records already borrowed without a loan stay editable.
      if (c.status === "borrowed" && !(c.id && this.records.catalogItem(c.id)?.status === "borrowed")) throw new LibraryError("ERR_BORROWED", "Only checkout can mark an item borrowed");
      if (c.id) {
        // Keeping the status is what makes undoing a retirement faithful.
        if (this.records.retiredOn(c.id) && c.status !== this.records.catalogItem(c.id)?.status) throw new LibraryError("ERR_RETIRED", "The status of a retired item cannot change");
        if (c.status !== "borrowed" && this.records.openLoans(c.id).length) throw new LibraryError("ERR_ON_LOAN", "An item on loan must stay borrowed");
        this.records.updateCatalogItem(c.id, item);
      }
      const itemId = c.id || this.addItem(item);
      if (c.cover !== undefined) this.records.setCover(itemId, c.cover);
      else if (!c.id && c.coverFrom) this.records.copyCover(c.coverFrom, itemId);
      return itemId;
    });
  }
  /** Adds a copy under the next free catalog ID and returns its record ID. */
  addItem(item: Pick<CatalogRecord, "title"> & Partial<CatalogRecord>): string {
    return this.records.transaction(() => {
      const id = randomUUID();
      this.records.addCatalogItem({ ...item, id, catalog_id: this.reserveCatalogId() });
      return id;
    });
  }
  deleteCatalog(id: string): void {
    this.records.transaction(() => {
      if (this.db.prepare("SELECT 1 FROM acq_invoice_items WHERE catalog_item_id=?").get(id)) throw new LibraryError("ERR_ACQUIRED", "Cannot delete catalog item on an invoice");
      // Checked before the loan history, so that staff are told the copy can be retired instead.
      const dated = this.db.prepare("SELECT donated_on AS date FROM acq_donations WHERE catalog_item_id=? UNION ALL SELECT retired_on FROM acq_retirements WHERE catalog_item_id=?").all(id, id) as { date: string }[];
      if (dated.some(record => this.records.isLocked(record.date))) throw new LibraryError("ERR_ACQUIRED", "Cannot delete catalog item counted in a closed year");
      if (this.records.hasLoans("catalog_item_id", id)) throw new LibraryError("ERR_HISTORY", "Cannot delete catalog item with loan history");
      this.db.prepare("DELETE FROM acq_donations WHERE catalog_item_id=?").run(id);
      this.db.prepare("DELETE FROM acq_retirements WHERE catalog_item_id=?").run(id);
      this.records.removeCatalogItem(id);
    });
  }

  /**
   * Sets or clears the same fields of several copies, or changes nothing. Each copy comes with the values staff
   * reviewed; if one differs now, the review was out of date. Returns how many copies differed and were written.
   */
  editMany(items: EditItem[], changes: EditChanges): number {
    const invalid = () => new LibraryError("ERR_INPUT", "Invalid edit");
    if (!changes || typeof changes !== "object" || !Array.isArray(items) || !items.length || new Set(items.map(item => item?.id)).size !== items.length) throw invalid();
    const fields = editFields.filter(field => Object.hasOwn(changes, field));
    if (!fields.length || fields.length !== Object.keys(changes).length) throw invalid();
    const values: EditChanges = {};
    for (const field of fields) {
      const given: unknown = changes[field];
      const value = given === null && clearable(field) ? null : typeof given === "string" ? enteredValue(field, given) : undefined;
      if (value === undefined) throw invalid();
      values[field] = value;
    }
    const written = Object.fromEntries(fields.map(field => [editColumns[field], field === "minAge" && values[field] !== null ? Number(values[field]) : values[field]]));
    return this.records.transaction(() => {
      let changed = 0;
      for (const { id, before } of items) {
        if (!before || typeof before !== "object" || Object.keys(before).length !== fields.length || !fields.every(field => before[field] === null || typeof before[field] === "string")) throw invalid();
        const record = this.records.catalogItem(id);
        if (!record) throw new LibraryError("ERR_NOT_FOUND", "Catalog item not found");
        if (this.records.retiredOn(id)) throw new LibraryError("ERR_RETIRED", "Retired items cannot be edited together");
        const stored = fields.map(field => storedValue(record[editColumns[field]]));
        if (fields.some((field, index) => stored[index] !== before[field])) throw new LibraryError("ERR_CHANGED", "An item has changed since the review");
        if (fields.every((field, index) => stored[index] === values[field])) continue;
        this.records.updateCatalogItem(id, written as Partial<CatalogRecord>);
        changed++;
      }
      return changed;
    });
  }

  listPatrons(): Patron[] {
    return this.records.patrons().map(p => ({ id: p.id, membership_id: p.membership_id, first_name: p.first_name, last_name: p.last_name, status: p.status, email: p.email ?? "", phone: p.phone ?? "", address: p.address ?? "", birthdate: p.birthdate ?? "" }));
  }
  savePatron(p: Patron): void {
    if (!p || typeof p !== "object") throw new LibraryError("ERR_INPUT", "Invalid patron");
    const data = { first_name: p.first_name, last_name: p.last_name, email: p.email || null, phone: p.phone || null, address: p.address || null, birthdate: p.birthdate || null, status: p.status };
    this.records.transaction(() => { if (p.id) this.records.updatePatron(p.id, data); else this.records.addPatron(data); });
  }
  deletePatron(id: string): void {
    this.records.transaction(() => {
      if (this.records.hasLoans("patron_id", id)) throw new LibraryError("ERR_HISTORY", "Cannot delete patron with loan history");
      this.records.removePatron(id);
    });
  }

  getSettings(): Settings { return { ...this.idConfig(), ...this.loanPeriods() }; }
  saveSettings(settings: Settings): void {
    this.validateIdConfig(settings);
    if (!isLoanPeriods(settings) || exceedsMaximum(settings)) throw new LibraryError("ERR_PERIOD", "Invalid loan periods");
    this.records.transaction(() => {
      this.records.setSetting("catalog_id_format", settings.format);
      this.records.setSetting("catalog_id_last_number", String(settings.last_number));
      this.records.setSetting("catalog_id_last_year", String(settings.last_year));
      // The stored value has always held the whole settings object; only the period fields are read back.
      this.records.setSetting("loan_periods", JSON.stringify(settings));
    });
  }
  private loanPeriods(): LoanPeriods {
    const fallback = defaultLoanPeriods();
    try {
      const raw = this.records.setting("loan_periods"); if (!raw) return fallback;
      const stored = { ...fallback, ...JSON.parse(raw) } as LoanPeriods;
      if (!isLoanPeriods(stored)) return fallback;
      // Longer periods can be stored or imported from earlier versions; they are never offered or applied.
      let available_periods = stored.available_periods.filter(n => n <= MAX_LOAN_DAYS);
      if (!available_periods.length) available_periods = fallback.available_periods;
      const default_period = available_periods.includes(stored.default_period) ? stored.default_period : available_periods.includes(fallback.default_period) ? fallback.default_period : Math.max(...available_periods);
      return { default_period, available_periods, extension_period: Math.min(stored.extension_period, MAX_LOAN_DAYS) };
    } catch { return fallback; }
  }
  private idConfig(): IdConfig {
    const config = { format: this.records.setting("catalog_id_format") ?? "{number}/{year}", last_number: Number(this.records.setting("catalog_id_last_number") ?? "0"), last_year: Number(this.records.setting("catalog_id_last_year") ?? "0") };
    this.validateIdConfig(config); return config;
  }
  private validateIdConfig(config: IdConfig): void {
    text(config.format, "format", 100);
    if (!isCatalogIdFormat(config.format)) throw new LibraryError("ERR_FORMAT", "Invalid catalog ID format");
    if (!Number.isSafeInteger(config.last_number) || config.last_number < 0 || !Number.isInteger(config.last_year) || config.last_year < 0 || config.last_year > 9999) throw new LibraryError("ERR_INPUT", "Invalid catalog ID counter");
  }
  /** The ID the next new item gets, using the saved settings or an unsaved draft. */
  previewCatalogId(year = new Date().getFullYear(), draft?: IdConfig): { next_id: string; current_number: number; current_year: number } {
    if (!Number.isInteger(year) || year < 0 || year > 9999) throw new LibraryError("ERR_INPUT", "Invalid year");
    const config = draft ?? this.idConfig(), current_year = year % 100;
    this.validateIdConfig(config);
    // Only a format naming the year restarts yearly. A four-digit last_year counts like its two-digit form.
    let current_number = !config.format.includes("{year}") || config.last_year % 100 === current_year ? config.last_number + 1 : 1;
    for (;; current_number++) {
      const next_id = formatCatalogId(config.format, current_number, current_year);
      text(next_id, "catalog_id", 20);
      if (!this.records.catalogItemByNumber(next_id)) return { next_id, current_number, current_year };
    }
  }
  private reserveCatalogId(): string {
    const preview = this.previewCatalogId();
    this.records.setSetting("catalog_id_last_number", String(preview.current_number));
    this.records.setSetting("catalog_id_last_year", String(preview.current_year));
    return preview.next_id;
  }

  /** The whole catalog as a CSV file, one row per copy, by inventory number. */
  exportCsv(includeRetired: boolean, language: Language): Uint8Array {
    const retired = this.db.prepare("SELECT catalog_item_id AS itemId, retired_on, reason FROM acq_retirements").all() as unknown as { itemId: string; retired_on: string; reason: Retirement["reason"] }[];
    const retirements = new Map(retired.map(entry => [entry.itemId, entry]));
    const today = new Date();
    const rows = this.records.catalogItems().filter(item => includeRetired || !retirements.has(item.id))
      .sort((a, b) => compareInventoryNumbers(a.catalog_id, b.catalog_id, today))
      .map(item => {
        const retirement = retirements.get(item.id);
        return {
          catalog_id: item.catalog_id, title: item.title, author: item.author ?? "", publisher: item.publisher ?? "", year: item.year?.toString(), isbn: item.isbn ?? "",
          genre: item.genre ?? "", type: translate(language, item.type), language: item.language, location: item.location ?? "", call_number: item.call_number ?? "",
          min_age: item.min_age?.toString(), series: item.series ?? "", series_volume: item.series_volume ?? "", description: item.description ?? "",
          status: translate(language, retirement ? "retired" : item.status), retired_on: retirement?.retired_on, reason: retirement && translate(language, reasonKeys[retirement.reason])
        };
      });
    return Buffer.from(writeCsv(rows, language, includeRetired));
  }
  previewCsv(input: string | Uint8Array): CsvPreview {
    return previewCsv(input, catalogId => this.records.catalogItemByNumber(catalogId) !== null);
  }
  importCsv(input: string | Uint8Array, duplicateHandling: DuplicateHandling = "skip", defaultLanguage = "German", importRetired = false): CsvResult {
    oneOf(duplicateHandling, ["skip", "update"], "duplicate handling"); text(defaultLanguage, "language", 50);
    if (typeof importRetired !== "boolean") throw new LibraryError("ERR_INPUT", "Invalid choice for retired rows");
    const preview = this.previewCsv(input);
    return this.records.transaction(() => {
      const result: CsvResult = { success_count: 0, skipped_count: 0, updated_count: 0, error_count: 0, errors: [] };
      for (const row of preview.rows) {
        if (row.status === "error" || !row.catalog_id || !row.title) { result.error_count++; result.errors.push({ row_number: row.row_number, error: row.errors.join("; ") }); continue; }
        if (row.retired && !importRetired) { result.skipped_count++; continue; }
        const existing = this.records.catalogItemByNumber(row.catalog_id);
        if (existing) {
          if (duplicateHandling === "skip") { result.skipped_count++; continue; }
          // A blank value never replaces a stored one.
          this.records.updateCatalogItem(existing.id, csvValues(row, value => value.trim() !== "")); result.updated_count++;
        } else {
          this.records.addCatalogItem({ language: defaultLanguage, ...csvValues(row), catalog_id: row.catalog_id, title: row.title }); result.success_count++;
        }
      }
      return result;
    });
  }

  getReport(request: ReportRequest, now = new Date()): Report {
    if (request.type === "patron") return this.patronHistory(request.patronId, now);
    if (request.type === "yearly" && Number.isInteger(request.year) && request.year >= 1 && request.year <= 9999) return this.yearlyStatistics(request.year);
    throw new LibraryError("ERR_INPUT", "Invalid report");
  }
  private patronHistory(id: string, now: Date): Report {
    const patron = this.records.patron(id); if (!patron) throw new LibraryError("ERR_NOT_FOUND", "Patron not found");
    const loans = this.patronLoans(id, now).map(({ itemId, ...loan }) => loan);
    return { type: "patron", patron_name: `${patron.first_name} ${patron.last_name}`, total_loans: loans.length, active_loans: loans.filter(l => isOpenLoan(l.status)).length, loans };
  }
  /** Every loan of one patron, newest first. */
  listPatronLoans(patronId: string, now = new Date()): PatronLoan[] {
    if (!this.records.patron(patronId)) throw new LibraryError("ERR_NOT_FOUND", "Patron not found");
    return this.patronLoans(patronId, now);
  }
  private patronLoans(patronId: string, now: Date): PatronLoan[] {
    const loans = this.db.prepare(`SELECT c.id AS itemId, l.loan_id, c.catalog_id, c.title, c.author, l.checkout_date, l.due_date, l.return_date, l.status FROM parity_loans l JOIN parity_catalog_items c ON c.id=l.catalog_item_id WHERE l.patron_id=? ORDER BY l.checkout_date DESC`).all(patronId) as unknown as PatronLoan[];
    return loans.map(loan => ({ ...loan, status: loanStatusAt(loan.status, loan.due_date, now) }));
  }
  private yearlyStatistics(year: number): Report {
    const prefix = String(year).padStart(4, "0");
    const summary = this.db.prepare("SELECT COUNT(*) AS total_loans, COUNT(DISTINCT catalog_item_id) AS unique_books, COUNT(DISTINCT patron_id) AS unique_patrons FROM parity_loans WHERE substr(checkout_date,1,4)=?").get(prefix) as unknown as { total_loans: number; unique_books: number; unique_patrons: number };
    const top_borrowed_books = this.db.prepare(`SELECT c.id AS item_id, c.catalog_id, c.title, c.author, COUNT(*) AS loan_count FROM parity_loans l JOIN parity_catalog_items c ON c.id=l.catalog_item_id WHERE substr(l.checkout_date,1,4)=? GROUP BY c.id ORDER BY loan_count DESC, c.id LIMIT 10`).all(prefix) as unknown as { item_id: string; title: string; loan_count: number }[];
    const months = this.db.prepare("SELECT CAST(substr(checkout_date,6,2) AS INTEGER) AS month, COUNT(*) AS count FROM parity_loans WHERE substr(checkout_date,1,4)=? GROUP BY month").all(prefix) as unknown as { month: number; count: number }[];
    return { type: "yearly", year, ...summary, top_borrowed_books, monthly_breakdown: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: months.find(m => m.month === i + 1)?.count ?? 0 })) };
  }

  /** Replaces all library records with a validated legacy export. Take a safety copy first. */
  replaceLegacy(document: LegacyDocument): void {
    this.records.transaction(() => {
      this.db.exec("DELETE FROM acq_files; DELETE FROM acq_invoice_items; DELETE FROM acq_invoices; DELETE FROM acq_donations; DELETE FROM acq_money; DELETE FROM acq_retirements; DELETE FROM acq_closed_years;");
      this.db.exec("DELETE FROM stocktake_entries; DELETE FROM stocktake_items; DELETE FROM stocktakes; DELETE FROM item_covers; DELETE FROM parity_loans; DELETE FROM parity_display; DELETE FROM parity_catalog_items; DELETE FROM parity_patrons; DELETE FROM parity_settings;");
      for (const item of document.data.catalog_items) this.records.addCatalogItem(item as unknown as CatalogRecord);
      for (const patron of document.data.patrons) this.records.addPatron(patron as unknown as PatronRecord);
      for (const loan of document.data.loans) this.records.addLoan(loan as unknown as LoanRecord);
      const setting = this.db.prepare("INSERT INTO parity_settings(key,value,updated_at) VALUES (?,?,?)");
      for (const row of document.data.app_settings) setting.run(row.key as string, row.value as string, row.updated_at as string);
    });
    this.forgetReturns();
  }
}
