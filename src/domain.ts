/** Rules and data shapes shared by the main process, legacy validation and the renderer. */
export const catalogTypes = ["book", "dvd", "cd", "magazine", "other"] as const;
export const catalogStatuses = ["available", "borrowed", "reserved", "damaged", "lost"] as const;
export const patronStatuses = ["active", "inactive", "suspended"] as const;
export const loanStatuses = ["active", "returned", "overdue", "lost"] as const;
export type CatalogType = (typeof catalogTypes)[number];
export type CatalogStatus = (typeof catalogStatuses)[number];
export type PatronStatus = (typeof patronStatuses)[number];
export type LoanStatus = (typeof loanStatuses)[number];

export const isOpenLoan = (status: unknown): boolean => status === "active" || status === "overdue";

/** Calendar date (YYYY-MM-DD) of a moment in the computer's time zone. */
export function localDate(value: string | Date): string {
  const date = new Date(value), pad = (part: number) => String(part).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** A loan is late from local midnight after its due date. */
const isPastDue = (dueDate: string | undefined, now: Date): boolean => Boolean(dueDate) && localDate(now) > localDate(dueDate!);
/** The same local time of day, `days` calendar days later, also across daylight saving changes. */
export function addCalendarDays(value: string, days: number): string {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}
/** A late loan is extended from today, any other from its due date. */
export function extendedDueDate(dueDate: string, days: number, now: Date): string {
  if (!isPastDue(dueDate, now)) return addCalendarDays(dueDate, days);
  const due = new Date(now);
  // Local noon keeps the calendar date clear of daylight saving changes.
  due.setDate(due.getDate() + days);
  due.setHours(12, 0, 0, 0);
  return due.toISOString();
}
/** The status to show: for open loans the due date alone decides, whatever is stored. Never store the result. */
export function loanStatusAt(status: LoanStatus, dueDate: string | undefined, now: Date): LoanStatus {
  if (!isOpenLoan(status)) return status;
  return isPastDue(dueDate, now) ? "overdue" : "active";
}

const numberToken = /\{number(?::(0?)([1-9]\d?)d)?\}/g;
/** A format needs a {number} token and may use {year}; no other braces. */
export function isCatalogIdFormat(format: string): boolean {
  const rest = format.replace(numberToken, "");
  return rest !== format && !/[{}]/.test(rest.replaceAll("{year}", ""));
}
export function formatCatalogId(format: string, number: number, year: number): string {
  return format.replace(numberToken, (_match, zero: string | undefined, width: string | undefined) => width ? String(number).padStart(Number(width), zero ? "0" : " ") : String(number)).replaceAll("{year}", String(year));
}

export const MAX_LOAN_DAYS = 365;
export type LoanPeriods = { default_period: number; available_periods: number[]; extension_period: number };
export const defaultLoanPeriods = (): LoanPeriods => ({ default_period: 14, available_periods: [7, 14, 21, 28], extension_period: 7 });
const isPositive = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0;
/** Structural rule only: stored and imported periods may exceed MAX_LOAN_DAYS. */
export function isLoanPeriods(value: LoanPeriods): boolean {
  return Boolean(value) && isPositive(value.default_period) && isPositive(value.extension_period)
    && Array.isArray(value.available_periods) && value.available_periods.every(isPositive) && value.available_periods.includes(value.default_period);
}
export const exceedsMaximum = (value: LoanPeriods): boolean => [value.default_period, value.extension_period, ...value.available_periods].some(days => days > MAX_LOAN_DAYS);
export const isLoanDays = (days: unknown): boolean => isPositive(days) && Number(days) <= MAX_LOAN_DAYS;

export type CoverSource = "openlibrary" | "file" | "dnb";
/** A cover to save: a JPEG as base64, or the reference to a cover of the German National Library, whose picture is never stored. */
export type CoverInput = { source: "openlibrary" | "file"; image: string } | { source: "dnb"; isbn: string };
/** A stored cover without its contents. `version` changes with every new cover. */
export type CoverInfo = { source: CoverSource; version: string };
export const MAX_COVER_BYTES = 1024 * 1024;

export type Catalog = { id?: string; catalog_id?: string; title: string; author: string; isbn: string; publisher: string; year: string; description: string; genre: string; language: string; location: string; type: CatalogType; status: CatalogStatus; cover?: CoverInfo;
  /** Where a copy goes on the shelf and for whom it is; empty where not entered. */
  call_number: string; min_age: string; series: string; series_volume: string };
/**
 * What saving takes: without `cover` the current one stays, null removes it. A new record without `cover` gets a copy
 * of the cover of the record `coverFrom` names.
 */
export type CatalogInput = Omit<Catalog, "cover"> & { cover?: CoverInput | null; coverFrom?: string };
export type Patron = { id?: string; membership_id?: string; first_name: string; last_name: string; email: string; phone: string; address: string; birthdate: string; status: PatronStatus };
/** The largest CSV file an import accepts. */
export const MAX_CSV_BYTES = 16 * 1024 * 1024;
export type CsvExportResult = "cancelled" | "saved" | "too_large";
export type DuplicateHandling = "skip" | "update";
/** The catalog details a CSV file can hold besides the inventory number. Each is also the message key of its name. */
export type CsvDetail = "title" | "author" | "publisher" | "year" | "isbn" | "genre" | "type" | "language" | "location" | "call_number" | "min_age" | "series" | "series_volume" | "description";
/** One row as the file means it; null where it gives nothing that can be read. `retired`: it has a retirement date. */
export type CsvPreviewRow = { row_number: number; catalog_id?: string | null; retired: boolean; duplicate: boolean; status: "valid" | "warning" | "error"; errors: string[]; warnings: string[] } & { [detail in CsvDetail]?: detail extends "type" ? CatalogType | null : string | null };
export type CsvPreview = { total_rows: number; valid_rows: number; warning_rows: number; error_rows: number; columns_detected: string[]; has_author_column?: boolean; has_publisher_column?: boolean;
  /** The details this file has a column for. */
  details: CsvDetail[]; rows: CsvPreviewRow[] };
export type CsvResult = { success_count: number; skipped_count: number; updated_count: number; error_count: number; errors: { row_number: number; error: string }[] };
export type Settings = LoanPeriods & { format: string; last_number: number; last_year: number };
/** One loan of a patron, with the medium it is about. */
export type PatronLoan = { itemId: string; loan_id: string; catalog_id: string; title: string; author: string | null; checkout_date: string; due_date: string; return_date: string | null; status: LoanStatus };
export type ReportRequest = { type: "patron"; patronId: string } | { type: "yearly"; year: number };
export type Report = { type: "patron"; patron_name: string; total_loans: number; active_loans: number; loans: { loan_id: string; catalog_id: string; title: string; checkout_date: string; due_date: string; return_date: string | null; status: LoanStatus }[] } | { type: "yearly"; year: number; total_loans: number; unique_books: number; unique_patrons: number; monthly_breakdown: { month: number; count: number }[]; top_borrowed_books: { item_id: string; title: string; loan_count: number }[] };

export type LegacyTable = "catalog_items" | "patrons" | "loans" | "app_settings";
export type LegacyIssueCode = "version" | "records" | "count" | "fields" | "record" | "duplicate" | "unknownTypeStatus" | "patronStatus" | "loanStatus" | "reference" | "openLoan" | "returnDate" | "itemStatusConflict" | "settingKey" | "catalogFormat" | "counter" | "loanPeriods";
/** Never carries row values: exports can contain personal data. */
export type LegacyIssue = { code: LegacyIssueCode; table?: LegacyTable; row?: number };
export type ImportSummary = { revision: string; counts: Record<LegacyTable, number>; errors: LegacyIssue[] };

/** Stable codes are the only error detail that crosses the IPC boundary. */
export const errorCodes = [
  "ERR_REQUEST", "ERR_INPUT", "ERR_HISTORY", "ERR_FORMAT", "ERR_CSV", "ERR_DUPLICATE", "ERR_NOT_FOUND",
  "ERR_UNAVAILABLE", "ERR_PATRON", "ERR_NO_LOAN", "ERR_UNDO", "ERR_ON_LOAN", "ERR_BORROWED", "ERR_PERIOD",
  "ERR_BACKUP_TARGET", "ERR_BACKUP_INVALID", "ERR_DATE", "ERR_OPENING", "ERR_ORIGIN", "ERR_RETIRED", "ERR_ACQUIRED", "ERR_RETIRE_ON_LOAN",
  "ERR_YEAR_CLOSED", "ERR_YEAR_ORDER", "ERR_OPENING_LOCKED",
  "ERR_FILE_SIZE", "ERR_FILE_TYPE", "ERR_FILE_OPEN", "ERR_SAVE_TARGET", "ERR_FILE_READ", "ERR_FILE_WRITE", "ERR_CHANGED", "ERR_STOCKTAKE"
] as const;
export type ErrorCode = (typeof errorCodes)[number];
export class LibraryError extends Error {
  readonly code: ErrorCode;
  /** The message is for developers and logs; it must not contain row values. */
  constructor(code: ErrorCode, message: string = code) {
    super(message);
    this.name = "LibraryError";
    this.code = code;
  }
}
