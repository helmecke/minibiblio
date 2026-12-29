/** Filtering and sorting of the media list. */
import type { Book } from "./api";
import { compareInventoryNumbers } from "./cataloguing";
import type { CatalogType } from "./domain";

/** The filters beside availability and "Not borrowed for"; an empty one is off. */
export type ListFilters = { category: string; location: string; type: "" | CatalogType; language: string; age: string };
export const noFilters: ListFilters = { category: "", location: "", type: "", language: "", age: "" };

/** Spelling differences a filter overlooks. */
export const folded = (value = "") => value.trim().toLocaleLowerCase("de");

/**
 * The media that pass the filters, and apart from them those that pass every filter but the age and have no
 * recommended age, so that the list can say how many the age filter hides only for that.
 */
export function filterMedia(books: Book[], filters: ListFilters): { matching: Book[]; lackingAge: Book[] } {
  const passes = (book: Book) =>
    (!filters.category || folded(book.category) === folded(filters.category))
    && (!filters.location || folded(book.location) === folded(filters.location))
    && (!filters.type || book.type === filters.type)
    && (!filters.language || folded(book.language) === folded(filters.language));
  const others = books.filter(passes);
  if (!filters.age) return { matching: others, lackingAge: [] };
  return { matching: others.filter(book => book.minAge && Number(book.minAge) <= Number(filters.age)), lackingAge: others.filter(book => !book.minAge) };
}

/** The values a filter offers: each once without regard to case, and the chosen one even if no medium has it any more. */
export function filterValues(books: Partial<Pick<Book, "category" | "location" | "language">>[], key: "category" | "location" | "language", chosen: string): string[] {
  const values = new Map<string, string>();
  // The chosen spelling comes first, so that it stays the one offered.
  for (const value of [chosen, ...books.map(book => book[key] ?? "")]) {
    if (folded(value) && !values.has(folded(value))) values.set(folded(value), value.trim());
  }
  return [...values.values()].sort((a, b) => a.localeCompare(b, "de"));
}

export const sortKeys = ["title", "author", "number", "callNumber", "year", "series"] as const;
export type SortKey = (typeof sortKeys)[number];

const text = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
/** Missing values come last. */
export const order = (a = "", b = "", compare: (a: string, b: string) => number = text.compare): number => !a || !b ? Number(!a) - Number(!b) : compare(a, b);
/** Records hold "First Last", so the last word leads; a name with a comma is written surname first already. */
function surname({ author }: Book): string {
  if (author.includes(",")) return author.trim();
  const words = author.trim().split(/\s+/);
  return [words.pop(), ...words].join(" ");
}

/** Ascending by one key; equal ones by title, then inventory number. */
export function compareBy(key: SortKey, today = new Date()): (a: Book, b: Book) => number {
  const title = (a: Book, b: Book) => order(a.title, b.title);
  const number = (a: Book, b: Book) => compareInventoryNumbers(a.catalogId ?? a.id, b.catalogId ?? b.id, today);
  const first: Record<SortKey, (a: Book, b: Book) => number> = {
    title,
    author: (a, b) => order(surname(a), surname(b)),
    number,
    callNumber: (a, b) => order(a.callNumber, b.callNumber),
    year: (a, b) => order(a.year, b.year, (x, y) => Number(x) - Number(y)),
    // A volume without a series counts as neither.
    series: (a, b) => order(a.series, b.series) || (a.series ? order(a.seriesVolume, b.seriesVolume) : 0)
  };
  return (a, b) => first[key](a, b) || title(a, b) || number(a, b);
}
