import type { Book } from "./api";
import { matchInventoryNumber } from "./inventory-match";

function normalizeIsbn(value: string) {
  return value.replace(/[\s-]/g, "").toLocaleLowerCase("de");
}

/**
 * The order within each group of matches: "input" leaves them as given, a comparator sorts them. Without one, those
 * that are not exact and are found by title, author, number, ISBN or borrower alone come before those that need another
 * detail. The copy whose inventory number was entered comes first, then those with the ISBN, then the others.
 */
export type SearchOrder = "input" | ((a: Book, b: Book) => number);

export function searchMedia(books: Book[], query: string, order?: SearchOrder): Book[] {
  const term = query.trim().toLocaleLowerCase("de");
  const sorted = (found: Book[]) => typeof order === "function" ? [...found].sort(order) : found;
  if (!term) return sorted(books);

  const words = term.split(/\s+/);
  const isbn = normalizeIsbn(term);
  const match = matchInventoryNumber(query, books);
  const numbered = new Set(match.kind === "one" ? [match.copy] : match.kind === "several" ? match.copies : []);
  const sameIsbn: Book[] = [];
  const direct: Book[] = [];
  const other: Book[] = [];
  const holds = (searchable: string) => words.every(word => searchable.includes(word));

  for (const book of books) {
    if (numbered.has(book)) continue;
    if (isbn && isbn === normalizeIsbn(book.isbn)) {
      sameIsbn.push(book);
      continue;
    }

    const names = `${book.title} ${book.author} ${book.id} ${book.catalogId ?? ""} ${book.isbn} ${book.patron ?? ""}`.toLocaleLowerCase("de");
    if (holds(names)) direct.push(book);
    else if (holds(`${names} ${book.callNumber ?? ""} ${book.series ?? ""} ${book.category ?? ""} ${book.location ?? ""} ${book.publisher ?? ""}`.toLocaleLowerCase("de"))) (order ? direct : other).push(book);
  }

  return [...sorted([...numbered]), ...sorted(sameIsbn), ...sorted(direct), ...other];
}
