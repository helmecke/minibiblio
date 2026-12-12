import type { Book } from "./api";

function normalizeIsbn(value: string) {
  return value.replace(/[\s-]/g, "").toLocaleLowerCase("de");
}

export function searchMedia(books: Book[], query: string): Book[] {
  const term = query.trim().toLocaleLowerCase("de");
  if (!term) return books;

  const words = term.split(/\s+/);
  const isbn = normalizeIsbn(term);
  const exact: Book[] = [];
  const other: Book[] = [];

  for (const book of books) {
    const inventoryNumber = (book.catalogId ?? book.id).toLocaleLowerCase("de");
    if (inventoryNumber === term || (isbn && isbn === normalizeIsbn(book.isbn))) {
      exact.push(book);
      continue;
    }

    const searchable = `${book.title} ${book.author} ${book.id} ${book.catalogId ?? ""} ${book.isbn} ${book.patron ?? ""}`.toLocaleLowerCase("de");
    if (words.every(word => searchable.includes(word))) other.push(book);
  }

  return [...exact, ...other];
}
