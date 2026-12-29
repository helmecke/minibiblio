import type { Catalog, CatalogInput, CatalogStatus, CatalogType, CoverInfo, CsvExportResult, CsvPreview, CsvResult, DuplicateHandling, ErrorCode, ImportSummary, LoanStatus, Patron as PatronRecord, PatronLoan, Report, ReportRequest, Settings } from "./domain";
import type { LookupResult } from "./isbn-lookup";
import type { MissingCopy, ScanResult, Scope, StocktakeOverview } from "./stocktake";
import type { LabelRequest } from "./labels";
import type { EditChanges, EditItem } from "./edit-several";
import type { Language } from "./i18n";
import type { DonationChange, DonationInput, InvoiceInput, MoneyInput, Origin, Overview, RetireInput, Retirement } from "./acquisitions";

/** A borrower to choose; the membership number tells equal names apart. */
export type Patron = { id: string; name: string; membershipId: string };
export type Loan = { patron: string; checkoutAt: string; returnedAt: string | null; dueDate?: string; status?: LoanStatus };
export type Book = {
  id: string; title: string; author: string; category: string; year: string;
  catalogId?: string;
  isbn: string; color: string; description: string; patron?: string;
  status?: CatalogStatus;
  /** Desktop only, like the two below; empty where not entered. */
  publisher?: string;
  language?: string;
  location?: string;
  /** Desktop only: the media type. */
  type?: CatalogType;
  /** Desktop only, like the three below; empty where not entered. */
  callNumber?: string;
  /** The recommended minimum age in years. */
  minAge?: string;
  series?: string;
  seriesVolume?: string;
  /** Desktop only: when the catalog record was created. */
  addedAt?: string;
  /** Desktop only; absent while no origin is recorded. */
  origin?: Origin;
  /** Desktop only; present while the copy is retired. */
  retirement?: Retirement;
  /** Present while the latest return of this medium can be undone. */
  undoReturn?: string;
  /** Desktop only; absent while the medium has no cover. */
  cover?: CoverInfo;
  history: Loan[];
};
/** The medium that stopped lending several at once, and why. */
export type LendingRefusal = { itemId: string; code: ErrorCode };
export interface LibraryApi {
  listBooks(): Promise<Book[]>;
  listPatrons(): Promise<Patron[]>;
  checkout(bookId: string, patronId: string, options?: { dueDays: number; notes: string }): Promise<void>;
  /** Returns the id under which `undoReturn` reverses this return. */
  returnBook(bookId: string, notes?: string): Promise<string>;
  undoReturn(returnId: string): Promise<void>;
  extendLoan(bookId: string): Promise<void>;
}
export interface DesktopLibraryApi extends LibraryApi {
  /** Lends all media or none; resolves to the medium that stopped it, if one did. */
  checkoutMany(bookIds: string[], patronId: string, options: { dueDays: number; notes: string }): Promise<LendingRefusal | undefined>;
  listPatronLoans(patronId: string): Promise<PatronLoan[]>;
  parity: ParityBridge;
  acquisitions: AcquisitionsBridge;
  lookup: LookupBridge;
  stocktake: StocktakeBridge;
  /** Makes the PDF of the labels and opens it. */
  openLabels(request: LabelRequest): Promise<void>;
  chooseLegacyExport(): Promise<ImportSummary | null>;
  commitLegacyExport(): Promise<ImportSummary>;
}
/** Acquisitions and retirement operations across the preload bridge. Save methods create when id is absent. */
export interface AcquisitionsBridge {
  overview(): Promise<Overview>;
  saveInvoice(invoice: InvoiceInput): Promise<string>;
  deleteInvoice(id: string): Promise<void>;
  addDonations(donations: DonationInput): Promise<void>;
  updateDonation(donation: DonationChange): Promise<void>;
  removeDonation(itemId: string): Promise<void>;
  /** Asks for files and attaches them; false when cancelled. */
  addFiles(invoiceId: string): Promise<boolean>;
  openFile(fileId: string): Promise<void>;
  /** Asks where to save a copy; false when cancelled. */
  saveFile(fileId: string): Promise<boolean>;
  deleteFile(fileId: string): Promise<void>;
  /** Asks where to save the year's PDF; false when cancelled. */
  exportSummary(year: number, language: "de" | "en"): Promise<boolean>;
  closeYear(year: number): Promise<void>;
  reopenYear(year: number): Promise<void>;
  retire(retirement: RetireInput): Promise<void>;
  undoRetirement(itemId: string): Promise<void>;
  saveMoney(entry: MoneyInput): Promise<void>;
  deleteMoney(id: string): Promise<void>;
}
/** Stocktaking. Every action names the stocktake it was made in and is refused if that one no longer runs. */
export interface StocktakeBridge {
  overview(): Promise<StocktakeOverview>;
  start(scope: Scope): Promise<void>;
  /** What the entry means; null for a blank one, which is ignored. */
  scan(runId: string, entry: string): Promise<ScanResult | null>;
  /** The copies that were missing when a finished stocktake ended. */
  missing(id: string): Promise<MissingCopy[]>;
  /** Removes a kept entry that found no copy. */
  remove(runId: string, entry: string): Promise<void>;
  /** Marks the chosen copies as lost, all or none, and ends the stocktake. */
  finish(runId: string, itemIds: string[]): Promise<void>;
  cancel(runId: string): Promise<void>;
}
/** Finding a medium on the internet. Only staff start it. */
export interface LookupBridge {
  /** Rejects an invalid ISBN without a request; failing services are reported in the result. */
  find(isbn: string): Promise<LookupResult>;
}
/** Management operations across the preload bridge. Save methods create when id is absent and update otherwise. */
export interface ParityBridge {
  listCatalog(): Promise<Catalog[]>;
  /** Resolves to the record ID. */
  saveCatalog(item: CatalogInput): Promise<string>;
  deleteCatalog(id: string): Promise<void>;
  /** Sets or clears the same fields of several copies, all or none; resolves to the number of copies that differed. */
  editMany(items: EditItem[], changes: EditChanges): Promise<number>;
  listPatrons(): Promise<PatronRecord[]>;
  savePatron(patron: PatronRecord): Promise<void>;
  deletePatron(id: string): Promise<void>;
  previewCsv(bytes: Uint8Array): Promise<CsvPreview>;
  importCsv(bytes: Uint8Array, options: CsvImportOptions): Promise<CsvResult>;
  /** Asks where to save the catalog as CSV. A file too large to be imported again is saved and reported. */
  exportCsv(includeRetired: boolean, language: Language): Promise<CsvExportResult>;
  getReport(request: ReportRequest): Promise<Report>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  previewCatalogId(settings: Settings): Promise<{ next_id: string; current_number: number; current_year: number }>;
  backup(language?: Language): Promise<boolean>;
  restore(language?: Language): Promise<boolean>;
}
/** Rows of retired copies are skipped unless `import_retired` is true. */
export type CsvImportOptions = { duplicate_handling: DuplicateHandling; default_language: string; import_retired?: boolean };
/** What the management screens use. */
export type ParityApi = ParityBridge;
declare global { interface Window { library?: DesktopLibraryApi } }
