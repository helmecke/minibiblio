import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { budget, isCounted, isRecordDate, MAX_CENTS, MAX_COPIES, MAX_FILE_BYTES, moneyKinds, retirementReasons, summarize, yearOf } from "../src/acquisitions";
import type { Donation, DonationChange, DonationInput, Invoice, InvoiceFile, InvoiceInput, InvoiceLine, MoneyEntry, MoneyInput, NewCopy, Overview, RetireInput, Summary, SummaryRecords } from "../src/acquisitions";
import { LibraryError } from "../src/domain";
import { yearValue, type Library } from "./library";
import { now as timestamp, oneOf, Records } from "./records";

const invalid = (field: string) => new LibraryError("ERR_INPUT", `Invalid ${field}`);
function limited(value: unknown, field: string, max: number): asserts value is string {
  if (typeof value !== "string" || value.length > max) throw invalid(field);
}
function cents(value: unknown, min: number): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > MAX_CENTS) throw invalid("amount");
}
function recordDate(value: unknown, now: Date): asserts value is string {
  if (!isRecordDate(value, now)) throw new LibraryError("ERR_DATE");
}

type MoneyRow = Omit<MoneyEntry, "counted" | "locked">;
type InvoiceRow = Omit<Invoice, "counted" | "locked">;

/** Rules of the acquisitions records of one open library. Every change is atomic. */
export class Acquisitions {
  private readonly db: DatabaseSync;
  private readonly records: Records;
  private readonly library: Library;
  constructor(db: DatabaseSync, library: Library) {
    this.db = db;
    this.records = new Records(db);
    this.library = library;
  }

  overview(now = new Date()): Overview {
    const money = this.money(), openingDate = money.find(entry => entry.kind === "opening")?.date;
    const closed = this.records.closedThrough() ?? null;
    const locked = (date: string) => this.records.isLocked(date);
    const invoices: Invoice[] = this.invoices().map(invoice => ({ ...invoice, counted: isCounted(invoice.date, openingDate), locked: locked(invoice.date) }));
    return {
      ...budget(money, invoices),
      // The opening balance is fixed while any year is closed, whatever its date.
      money: money.map(entry => ({ ...entry, counted: entry.kind === "opening" || isCounted(entry.date, openingDate), locked: entry.kind === "opening" ? closed !== null : locked(entry.date) })),
      invoices,
      donations: this.donations().map(donation => ({ ...donation, locked: locked(donation.date) })),
      closableYear: this.closableYear(now),
      reopenableYear: closed
    };
  }
  /** Years close in order, from the earliest year with a record, once they are over. */
  private closableYear(now: Date): number | null {
    let year = this.records.closedThrough();
    if (year !== undefined) year += 1;
    else {
      const { date } = this.db.prepare("SELECT MIN(date) AS date FROM (SELECT invoice_date AS date FROM acq_invoices UNION ALL SELECT entry_date FROM acq_money UNION ALL SELECT donated_on FROM acq_donations UNION ALL SELECT retired_on FROM acq_retirements)").get() as { date: string | null };
      if (date === null) return null;
      year = yearOf(date);
    }
    return year < now.getFullYear() ? year : null;
  }
  /** Keeps the year's summary as it is now. */
  closeYear(year: number, now = new Date()): void {
    this.records.transaction(() => {
      if (year !== this.closableYear(now)) throw new LibraryError("ERR_YEAR_ORDER");
      this.db.prepare("INSERT INTO acq_closed_years VALUES (?, ?)").run(year, JSON.stringify(summarize(year, this.summaryRecords())));
    });
  }
  /** Only the latest closed year, so that closed years stay consecutive. Its kept summary is discarded. */
  reopenYear(year: number): void {
    this.records.transaction(() => {
      if (year !== this.records.closedThrough()) throw new LibraryError("ERR_YEAR_ORDER");
      this.db.prepare("DELETE FROM acq_closed_years WHERE year=?").run(year);
    });
  }
  private donations(): Omit<Donation, "locked">[] {
    return this.db.prepare("SELECT d.catalog_item_id AS itemId, c.catalog_id AS catalogId, c.title, d.donated_on AS date, d.donor FROM acq_donations d JOIN parity_catalog_items c ON c.id=d.catalog_item_id ORDER BY d.donated_on DESC, d.rowid DESC").all() as unknown as Omit<Donation, "locked">[];
  }
  private donationDate(itemId: string): string {
    const row = this.db.prepare("SELECT donated_on AS date FROM acq_donations WHERE catalog_item_id=?").get(itemId) as { date: string } | undefined;
    if (!row) throw new LibraryError("ERR_NOT_FOUND");
    return row.date;
  }

  /** Records new or existing copies as donated, all of them or none. */
  addDonations(input: DonationInput, now = new Date()): void {
    limited(input.donor, "donor", 255);
    if (!input.items.length || input.items.length > MAX_COPIES) throw invalid("items");
    recordDate(input.date, now);
    this.records.transaction(() => {
      this.records.assertOpen(input.date);
      const insert = this.db.prepare("INSERT INTO acq_donations VALUES (?, ?, ?)");
      for (const item of input.items) {
        // A copy named twice already has this donation as its origin the second time.
        if ("itemId" in item) this.requireEligible(item.itemId);
        insert.run("itemId" in item ? item.itemId : this.addCopy(item.copy), input.date, input.donor.trim());
      }
    });
  }
  updateDonation(input: DonationChange, now = new Date()): void {
    limited(input.donor, "donor", 255);
    recordDate(input.date, now);
    this.records.transaction(() => {
      this.records.assertOpen(this.donationDate(input.itemId));
      this.records.assertOpen(input.date);
      this.db.prepare("UPDATE acq_donations SET donated_on=?, donor=? WHERE catalog_item_id=?").run(input.date, input.donor.trim(), input.itemId);
    });
  }
  removeDonation(itemId: string): void {
    this.records.transaction(() => {
      this.records.assertOpen(this.donationDate(itemId));
      this.db.prepare("DELETE FROM acq_donations WHERE catalog_item_id=?").run(itemId);
    });
  }
  private invoices(): InvoiceRow[] {
    const invoices = this.db.prepare("SELECT id, supplier, invoice_date AS date, shipping_cents AS shipping, note FROM acq_invoices ORDER BY invoice_date DESC, created_at DESC, id").all() as unknown as Omit<InvoiceRow, "total" | "lines" | "files">[];
    const lines = this.db.prepare("SELECT l.catalog_item_id AS itemId, c.catalog_id AS catalogId, c.title, l.price_cents AS price FROM acq_invoice_items l JOIN parity_catalog_items c ON c.id=l.catalog_item_id WHERE l.invoice_id=? ORDER BY l.rowid");
    // Contents are selected only to open or save one file.
    const files = this.db.prepare("SELECT id, name, size FROM acq_files WHERE invoice_id=? ORDER BY rowid");
    return invoices.map(invoice => {
      const own = lines.all(invoice.id) as unknown as InvoiceLine[];
      return { ...invoice, lines: own, total: own.reduce((sum, line) => sum + line.price, invoice.shipping), files: files.all(invoice.id) as unknown as InvoiceFile[] };
    });
  }
  private invoiceDate(id: string): string {
    const row = this.db.prepare("SELECT invoice_date AS date FROM acq_invoices WHERE id=?").get(id) as { date: string } | undefined;
    if (!row) throw new LibraryError("ERR_NOT_FOUND");
    return row.date;
  }

  /** An existing copy can get an origin only while it has none and is not retired. */
  private requireEligible(itemId: string): void {
    if (!this.records.catalogItem(itemId)) throw new LibraryError("ERR_NOT_FOUND");
    if (this.records.retiredOn(itemId)) throw new LibraryError("ERR_RETIRED");
    if (this.db.prepare("SELECT 1 FROM acq_invoice_items WHERE catalog_item_id=? UNION ALL SELECT 1 FROM acq_donations WHERE catalog_item_id=?").get(itemId, itemId)) throw new LibraryError("ERR_ORIGIN");
  }

  /** Saves a whole invoice, or nothing, and returns its ID. Copies already on it stay valid, retired or not. */
  saveInvoice(input: InvoiceInput, now = new Date()): string {
    limited(input.supplier, "supplier", 255); limited(input.note, "note", 10000);
    const supplier = input.supplier.trim();
    if (!supplier) throw invalid("supplier");
    cents(input.shipping, 0);
    if (!input.lines.length || input.lines.length > MAX_COPIES) throw invalid("lines");
    for (const line of input.lines) cents(line.price, 0);
    const named = input.lines.flatMap(line => "itemId" in line ? [line.itemId] : []);
    if (new Set(named).size !== named.length) throw invalid("lines");
    recordDate(input.date, now);
    return this.records.transaction(() => {
      const id = input.id ?? randomUUID(), at = timestamp();
      let stored = new Set<string>();
      this.records.assertOpen(input.date);
      if (input.id !== undefined) {
        this.records.assertOpen(this.invoiceDate(id));
        stored = new Set((this.db.prepare("SELECT catalog_item_id AS itemId FROM acq_invoice_items WHERE invoice_id=?").all(id) as { itemId: string }[]).map(row => row.itemId));
        this.db.prepare("DELETE FROM acq_invoice_items WHERE invoice_id=?").run(id);
        this.db.prepare("UPDATE acq_invoices SET supplier=?, invoice_date=?, shipping_cents=?, note=?, updated_at=? WHERE id=?").run(supplier, input.date, input.shipping, input.note, at, id);
      } else this.db.prepare("INSERT INTO acq_invoices VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, supplier, input.date, input.shipping, input.note, at, at);
      const insert = this.db.prepare("INSERT INTO acq_invoice_items VALUES (?, ?, ?)");
      for (const line of input.lines) {
        if ("itemId" in line && !stored.has(line.itemId)) this.requireEligible(line.itemId);
        insert.run("itemId" in line ? line.itemId : this.addCopy(line.copy), id, line.price);
      }
      return id;
    });
  }
  private addCopy(copy: NewCopy): string {
    const id = this.library.addItem({ title: copy.title, author: copy.author || null, isbn: copy.isbn || null, publisher: copy.publisher || null, year: yearValue(copy.year), language: copy.language, type: copy.type });
    if (copy.cover !== undefined) this.records.setCover(id, copy.cover);
    return id;
  }
  /** A closed year's kept summary, otherwise the year's records without donors and notes, which the queries do not even select. */
  summary(year: number): Summary {
    if (!Number.isInteger(year) || year < 1900 || year > 9999) throw invalid("year");
    const closed = this.db.prepare("SELECT summary FROM acq_closed_years WHERE year=?").get(year) as { summary: string } | undefined;
    return closed ? JSON.parse(closed.summary) as Summary : summarize(year, this.summaryRecords());
  }
  private summaryRecords(): SummaryRecords {
    // Plain objects, as they come back from a stored summary.
    const plain = <T>(sql: string) => this.db.prepare(sql).all().map(row => ({ ...row })) as unknown as T;
    const titled = "c.catalog_id AS catalogId, c.title";
    return {
      money: plain("SELECT kind, entry_date AS date, amount_cents AS amount FROM acq_money ORDER BY entry_date, created_at, id"),
      invoices: this.invoices().reverse().map(({ date, supplier, shipping, total, lines }) => ({ date, supplier, shipping, total, items: lines.map(({ catalogId, title, price }) => ({ catalogId, title, price })) })),
      donated: plain(`SELECT d.donated_on AS date, ${titled} FROM acq_donations d JOIN parity_catalog_items c ON c.id=d.catalog_item_id ORDER BY d.donated_on, d.rowid`),
      retired: plain(`SELECT r.retired_on AS date, ${titled}, r.reason FROM acq_retirements r JOIN parity_catalog_items c ON c.id=r.catalog_item_id ORDER BY r.retired_on, r.rowid`)
    };
  }

  /** Attaches all files or none. */
  addFiles(invoiceId: string, files: { name: string; content: Uint8Array }[]): void {
    if (!files.length || files.length > MAX_COPIES) throw invalid("files");
    for (const file of files) {
      limited(file.name, "name", 1000);
      if (!file.name) throw invalid("name");
      if (file.content.byteLength > MAX_FILE_BYTES) throw new LibraryError("ERR_FILE_SIZE");
    }
    this.records.transaction(() => {
      this.records.assertOpen(this.invoiceDate(invoiceId));
      const insert = this.db.prepare("INSERT INTO acq_files VALUES (?, ?, ?, ?, ?, ?)");
      for (const file of files) insert.run(randomUUID(), invoiceId, file.name, file.content.byteLength, file.content, timestamp());
    });
  }
  file(id: string): { name: string; content: Uint8Array } {
    const file = this.db.prepare("SELECT name, content FROM acq_files WHERE id=?").get(id) as { name: string; content: Uint8Array } | undefined;
    if (!file) throw new LibraryError("ERR_NOT_FOUND");
    return file;
  }
  deleteFile(id: string): void {
    this.records.transaction(() => {
      const file = this.db.prepare("SELECT invoice_id AS invoiceId FROM acq_files WHERE id=?").get(id) as { invoiceId: string } | undefined;
      if (!file) throw new LibraryError("ERR_NOT_FOUND");
      this.records.assertOpen(this.invoiceDate(file.invoiceId));
      this.db.prepare("DELETE FROM acq_files WHERE id=?").run(id);
    });
  }
  /** Removes the invoice and its files; the copies stay, without a recorded origin. */
  deleteInvoice(id: string): void {
    this.records.transaction(() => {
      this.records.assertOpen(this.invoiceDate(id));
      for (const table of ["acq_files", "acq_invoice_items"]) this.db.prepare(`DELETE FROM ${table} WHERE invoice_id=?`).run(id);
      this.db.prepare("DELETE FROM acq_invoices WHERE id=?").run(id);
    });
  }
  private money(): MoneyRow[] {
    return this.db.prepare("SELECT id, kind, entry_date AS date, amount_cents AS amount, donor, note FROM acq_money ORDER BY entry_date DESC, created_at DESC, id").all() as unknown as MoneyRow[];
  }
  private moneyEntry(id: string): MoneyRow {
    const entry = this.money().find(row => row.id === id);
    if (!entry) throw new LibraryError("ERR_NOT_FOUND");
    return entry;
  }

  /** Retires all named copies or none. A copy is on loan with an open loan or the status "borrowed". */
  retire(input: RetireInput, now = new Date()): void {
    oneOf(input.reason, retirementReasons, "reason");
    limited(input.note, "note", 10000);
    if (!input.itemIds.length || input.itemIds.length > MAX_COPIES || new Set(input.itemIds).size !== input.itemIds.length) throw invalid("items");
    recordDate(input.date, now);
    this.records.transaction(() => {
      const insert = this.db.prepare("INSERT INTO acq_retirements VALUES (?, ?, ?, ?, ?)");
      for (const itemId of input.itemIds) {
        const item = this.records.catalogItem(itemId);
        if (!item) throw new LibraryError("ERR_NOT_FOUND");
        if (this.records.retiredOn(itemId)) throw new LibraryError("ERR_RETIRED");
        this.records.assertOpen(input.date);
        if (item.status === "borrowed" || this.records.openLoans(itemId).length) throw new LibraryError("ERR_RETIRE_ON_LOAN");
        insert.run(itemId, input.date, input.reason, input.note, timestamp());
      }
    });
  }
  undoRetirement(itemId: string): void {
    this.records.transaction(() => {
      const retiredOn = this.records.retiredOn(itemId);
      if (!retiredOn) throw new LibraryError("ERR_NOT_FOUND");
      this.records.assertOpen(retiredOn);
      this.db.prepare("DELETE FROM acq_retirements WHERE catalog_item_id=?").run(itemId);
    });
  }

  private requireNothingClosed(): void {
    if (this.records.closedThrough() !== undefined) throw new LibraryError("ERR_OPENING_LOCKED");
  }

  /** Creates when `id` is absent. There is one opening balance, which alone may be zero or negative. */
  saveMoney(input: MoneyInput, now = new Date()): void {
    oneOf(input.kind, moneyKinds, "kind");
    cents(input.amount, input.kind === "opening" ? -MAX_CENTS : 1);
    limited(input.donor, "donor", 255); limited(input.note, "note", 10000);
    recordDate(input.date, now);
    this.records.transaction(() => {
      const old = input.id === undefined ? undefined : this.moneyEntry(input.id);
      if (input.kind === "opening" || old?.kind === "opening") this.requireNothingClosed();
      if (old) this.records.assertOpen(old.date);
      this.records.assertOpen(input.date);
      if (input.kind === "opening" && this.money().some(entry => entry.kind === "opening" && entry.id !== input.id)) throw new LibraryError("ERR_OPENING");
      const donor = input.kind === "donation" ? input.donor.trim() : "", at = timestamp();
      if (input.id === undefined) this.db.prepare("INSERT INTO acq_money VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(randomUUID(), input.kind, input.date, input.amount, donor, input.note, at, at);
      else this.db.prepare("UPDATE acq_money SET kind=?, entry_date=?, amount_cents=?, donor=?, note=?, updated_at=? WHERE id=?").run(input.kind, input.date, input.amount, donor, input.note, at, input.id);
    });
  }
  deleteMoney(id: string): void {
    this.records.transaction(() => {
      const entry = this.moneyEntry(id);
      if (entry.kind === "opening") this.requireNothingClosed();
      this.records.assertOpen(entry.date);
      this.db.prepare("DELETE FROM acq_money WHERE id=?").run(id);
    });
  }
}
