import type { Book } from "./api";
import { isOpenLoan, localDate } from "./domain";
import { searchMedia } from "./media-search";

export const openLoan = (book: Book) => book.history.find(loan => isOpenLoan(loan.status));
const dueDay = (book: Book) => { const loan = openLoan(book)!; return localDate(loan.dueDate ?? loan.checkoutAt); };

/** The media on loan that match, earliest local due date first and by title within one date. */
export function openLoans(books: Book[], query = ""): Book[] {
  return searchMedia(books.filter(openLoan), query).sort((a, b) => dueDay(a).localeCompare(dueDay(b)) || a.title.localeCompare(b.title, "de"));
}
