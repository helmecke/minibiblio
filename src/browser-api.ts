import type { Book, LibraryApi } from "./api";
import { books, patrons } from "./fixtures";
const data: Book[] = books.map(book => ({ ...book, history: [] }));
data[1].history.push({ patron: "Anna Beispiel", checkoutAt: "2026-01-01", returnedAt: null });
data[4].history.push({ patron: "Max Muster", checkoutAt: "2026-01-01", returnedAt: null });
data[2].history.push({ patron: "Lea Fantasie", checkoutAt: "2025-11-01", returnedAt: "2025-11-15" });
function active(book: Book) { return book.history.find(loan => !loan.returnedAt); }
export const browserApi: LibraryApi = {
  async listBooks() { return structuredClone(data.map(book => ({ ...book, patron: active(book)?.patron }))); },
  async listPatrons() { return structuredClone(patrons); },
  async checkout(id, patronId, options) {
    const book = data.find(item => item.id === id), patron = patrons.find(item => item.id === patronId);
    if (!book || !patron || active(book)) throw new Error("Ausleihe nicht möglich.");
    const checkoutAt = new Date();
    const due = new Date(checkoutAt.getTime() + (options?.dueDays ?? 14) * 86400000);
    book.history.unshift({ patron: patron.name, checkoutAt: checkoutAt.toISOString(), dueDate: due.toISOString(), returnedAt: null });
  },
  async returnBook(id) {
    const loan = data.find(book => book.id === id)?.history.find(item => !item.returnedAt);
    if (!loan) throw new Error("Keine aktive Ausleihe.");
    loan.returnedAt = new Date().toISOString();
  },
  async extendLoan(id) {
    const loan = data.find(book => book.id === id)?.history.find(item => !item.returnedAt);
    if (!loan) throw new Error("Keine aktive Ausleihe.");
    const date = new Date(loan.dueDate ?? loan.checkoutAt);
    date.setUTCDate(date.getUTCDate() + 7);
    loan.dueDate = date.toISOString();
  }
};
