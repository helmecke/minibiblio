import type { Book } from "./api";
import { compareInventoryNumbers } from "./cataloguing";
import { localDate } from "./domain";

export const reviewPeriods = [1, 2, 3, 5] as const;

/** Neither retired nor on loan, by an open loan or by the stored status. */
export const isOnShelf = (book: Book): boolean => !book.retirement && !book.patron && book.status !== "borrowed";

/** The local date the period begins: today's, `years` earlier. 1 March stands in for a missing 29 February. */
export function reviewBoundary(years: number, now: Date): string {
  const today = localDate(now), year = Number(today.slice(0, 4)) - years;
  const missing = today.endsWith("-02-29") && new Date(year, 1, 29).getMonth() !== 1;
  return `${year}${missing ? "-03-01" : today.slice(4)}`;
}

/** The local date the latest loan began. */
export function lastLoanDate(book: Book): string | undefined {
  // Stored times can carry different offsets, so their text does not order them.
  return book.history.map(loan => localDate(loan.checkoutAt)).sort().at(-1);
}

/** The copies neither added nor lent within the last `years` years, the longest unused first. */
export function unusedMedia(books: Book[], years: number, now: Date): Book[] {
  const boundary = reviewBoundary(years, now);
  return books.flatMap(book => {
    if (!isOnShelf(book) || !book.addedAt) return [];
    const added = localDate(book.addedAt), lent = lastLoanDate(book);
    return added < boundary && (!lent || lent < boundary) ? [{ book, since: lent ?? added }] : [];
  }).sort((a, b) => a.since.localeCompare(b.since) || a.book.title.localeCompare(b.book.title, "de")
    || compareInventoryNumbers(a.book.catalogId ?? a.book.id, b.book.catalogId ?? b.book.id, now)
  ).map(entry => entry.book);
}
