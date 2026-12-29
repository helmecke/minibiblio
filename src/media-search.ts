import type { Book } from "./api";

function normalizeIsbn(value: string) {
  return value.replace(/[\s-]/g, "").toLocaleLowerCase("de");
}

/**
 * The order of the matches that are not exact: "input" leaves them as given, a comparator sorts them. Without one, those
 * found by title, author, number, ISBN or borrower alone come before those that need another detail.
 */
export type SearchOrder = "input" | ((a: Book, b: Book) => number);

export function searchMedia(books: Book[], query: string, order?: SearchOrder): Book[] {
  const term = query.trim().toLocaleLowerCase("de");
  const sorted = (found: Book[]) => typeof order === "function" ? [...found].sort(order) : found;
  if (!term) return sorted(books);

  const words = term.split(/\s+/);
  const isbn = normalizeIsbn(term);
  const exact: Book[] = [];
  const direct: Book[] = [];
  const other: Book[] = [];
  const holds = (searchable: string) => words.every(word => searchable.includes(word));

  for (const book of books) {
    const inventoryNumber = (book.catalogId ?? book.id).toLocaleLowerCase("de");
    if (inventoryNumber === term || (isbn && isbn === normalizeIsbn(book.isbn))) {
      exact.push(book);
      continue;
    }

    const names = `${book.title} ${book.author} ${book.id} ${book.catalogId ?? ""} ${book.isbn} ${book.patron ?? ""}`.toLocaleLowerCase("de");
    if (holds(names)) direct.push(book);
    else if (holds(`${names} ${book.callNumber ?? ""} ${book.series ?? ""} ${book.category ?? ""} ${book.location ?? ""} ${book.publisher ?? ""}`.toLocaleLowerCase("de"))) (order ? direct : other).push(book);
  }

  return [...exact, ...sorted(direct), ...other];
}
