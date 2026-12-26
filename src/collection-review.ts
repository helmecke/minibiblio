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

/** The local calendar day of a stored date, which without a time is that day; undefined if it cannot be read. */
export function calendarDay(value: string | undefined): string | undefined {
  if (!value || Number.isNaN(Date.parse(value))) return;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : localDate(value);
}

/** The local date the latest loan began. */
export function lastLoanDate(book: Book): string | undefined {
  // Stored times can carry different offsets, so their text does not order them.
  return book.history.map(loan => calendarDay(loan.checkoutAt)).sort().at(-1);
}

/** The copies neither added nor lent within the last `years` years, the longest unused first. */
export function unusedMedia(books: Book[], years: number, now: Date): Book[] {
  const boundary = reviewBoundary(years, now);
  return books.flatMap(book => {
    const added = calendarDay(book.addedAt), lent = lastLoanDate(book);
    // With a date that cannot be read, the copy cannot be shown to be unused.
    if (!isOnShelf(book) || !added || book.history.some(loan => !calendarDay(loan.checkoutAt))) return [];
    return added < boundary && (!lent || lent < boundary) ? [{ book, since: lent ?? added }] : [];
  }).sort((a, b) => a.since.localeCompare(b.since) || a.book.title.localeCompare(b.book.title, "de")
    || compareInventoryNumbers(a.book.catalogId ?? a.book.id, b.book.catalogId ?? b.book.id, now)
  ).map(entry => entry.book);
}
