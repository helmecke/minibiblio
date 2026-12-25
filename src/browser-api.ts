import type { Book, LibraryApi, Loan } from "./api";
import { books, patrons } from "./fixtures";
import { addCalendarDays, extendedDueDate, loanStatusAt } from "./domain";
const additionalBooks: Omit<Book, "history" | "patron">[] = Array.from({ length: 50 }, (_, index) => {
    const subjects = ["Sterne", "Wälder", "Wolken", "Wellen", "Gärten", "Berge", "Flüsse", "Inseln", "Träume", "Wege"];
    const beginnings = ["Das Geheimnis der", "Eine Reise zu den", "Geschichten über", "Im Licht der", "Die Farben der"];
    const authors = ["Mia Fabel", "Jonas Wolke", "Lena Wiese", "Theo Licht", "Nora Tal"];
    const categories = ["Roman", "Kinderbuch", "Natur & Garten", "Sachbuch", "Abenteuer"];
    const colors = ["rose", "blue", "green", "sand", "purple", "orange"];
    const isbnPrefix = `9783000${String(index + 200).padStart(5, "0")}`;
    const checksum = (10 - [...isbnPrefix].reduce((sum, digit, position) => sum + Number(digit) * (position % 2 ? 3 : 1), 0) % 10) % 10;
    return {
      id: `MB-${String(index + 200).padStart(5, "0")}`,
      title: `${beginnings[Math.floor(index / subjects.length)]} ${subjects[index % subjects.length]}`,
      author: authors[index % authors.length],
      category: categories[index % categories.length],
      year: String(2015 + index % 10),
      isbn: `${isbnPrefix}${checksum}`,
      color: colors[index % colors.length],
      description: "Ein fiktives Medium für die Testbibliothek."
    };
  });
const data: Book[] = [...books, ...additionalBooks].map(book => ({ ...book, history: [] }));
// One open loan is past due, the other stays due two weeks from now.
data[1].history.push({ patron: "Anna Beispiel", checkoutAt: "2026-01-01", dueDate: "2026-01-15T12:00:00.000Z", returnedAt: null });
data[4].history.push({ patron: "Max Muster", checkoutAt: "2026-01-01", dueDate: addCalendarDays(new Date().toISOString(), 14), returnedAt: null });
data[2].history.push({ patron: "Lea Fantasie", checkoutAt: "2025-11-01", returnedAt: "2025-11-15" });
function active(book: Book) { return book.history.find(loan => !loan.returnedAt); }
/** The latest return of each medium. Nothing here retires, damages or deactivates, so only a later loan rules an Undo out. */
const returns = new Map<string, { id: string; loan: Loan; loanCount: number }>();
function undoableReturn(book: Book) {
  const receipt = returns.get(book.id);
  return receipt && book.history.length === receipt.loanCount ? receipt : undefined;
}
export const browserApi: LibraryApi = {
  async listBooks() {
    const now = new Date();
    return structuredClone(data.map(book => ({ ...book, patron: active(book)?.patron, undoReturn: undoableReturn(book)?.id, history: book.history.map(loan => ({ ...loan, status: loanStatusAt(loan.returnedAt ? "returned" : "active", loan.dueDate, now) })) })));
  },
  async listPatrons() { return structuredClone(patrons); },
  async checkout(id, patronId, options) {
    const book = data.find(item => item.id === id), patron = patrons.find(item => item.id === patronId);
    if (!book || !patron || active(book)) throw new Error("Ausleihe nicht möglich.");
    const checkoutAt = new Date();
    const dueDate = addCalendarDays(checkoutAt.toISOString(), options?.dueDays ?? 14);
    book.history.unshift({ patron: patron.name, checkoutAt: checkoutAt.toISOString(), dueDate, returnedAt: null });
  },
  async returnBook(id) {
    const book = data.find(item => item.id === id), loan = book && active(book);
    if (!book || !loan) throw new Error("Keine aktive Ausleihe.");
    loan.returnedAt = new Date().toISOString();
    const receipt = { id: crypto.randomUUID(), loan, loanCount: book.history.length };
    returns.set(id, receipt);
    return receipt.id;
  },
  async undoReturn(returnId) {
    const book = data.find(item => returns.get(item.id)?.id === returnId);
    const receipt = book && undoableReturn(book);
    if (!book || !receipt) throw new Error("ERR_UNDO");
    receipt.loan.returnedAt = null;
    returns.delete(book.id);
  },
  async extendLoan(id) {
    const loan = data.find(book => book.id === id)?.history.find(item => !item.returnedAt);
    if (!loan) throw new Error("Keine aktive Ausleihe.");
    loan.dueDate = extendedDueDate(loan.dueDate ?? loan.checkoutAt, 7, new Date());
  }
};
