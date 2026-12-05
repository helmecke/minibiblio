export type Patron = { id: string; name: string };
export type Loan = { patron: string; checkoutAt: string; returnedAt: string | null; dueDate?: string; status?: "active" | "returned" | "overdue" | "lost" };
export type Book = {
  id: string; title: string; author: string; category: string; year: string;
  catalogId?: string;
  isbn: string; color: string; description: string; patron?: string;
  status?: "available" | "borrowed" | "reserved" | "damaged" | "lost";
  history: Loan[];
};
export interface LibraryApi {
  listBooks(): Promise<Book[]>;
  listPatrons(): Promise<Patron[]>;
  checkout(bookId: string, patronId: string, options?: { dueDays: number; notes: string }): Promise<void>;
  returnBook(bookId: string, notes?: string): Promise<void>;
  extendLoan(bookId: string): Promise<void>;
}
export interface DesktopLibraryApi extends LibraryApi {
  parity: ParityBridge;
  chooseLegacyExport(): Promise<import("./LegacyImport").ImportSummary | null>;
  commitLegacyExport(): Promise<import("./LegacyImport").ImportSummary>;
}
export interface ParityBridge extends Omit<import("./Parity").ParityApi, "previewCsv" | "importCsv"> {
  previewCsv(bytes: Uint8Array): Promise<import("./Parity").CsvPreview>;
  importCsv(bytes: Uint8Array, options: { duplicate_handling: import("./Parity").DuplicateHandling; default_language: string }): Promise<import("./Parity").CsvResult>;
}
declare global { interface Window { library?: DesktopLibraryApi } }
