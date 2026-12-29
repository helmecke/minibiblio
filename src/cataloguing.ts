import type { Catalog, CatalogInput } from "./domain";
import type { Language } from "./i18n";
import { normalizeIsbn, toIsbn13 } from "./isbn-lookup";

const text = new Intl.Collator("de", { numeric: true });
const standardNumber = /^\s*(\d+)\s*\/\s*(\d{4}|\d{1,2})\s*$/;

/** Year and number of an inventory number of the form number/year; undefined for any other. */
function parts(value: string, today: Date): [number, number] | undefined {
  const match = standardNumber.exec(value);
  if (!match) return;
  const [, number, year] = match;
  // A short year is the generator's year % 100: above today's it is from the last century.
  const full = year.length === 4 ? Number(year) : Number(year) + (Number(year) > today.getFullYear() % 100 ? 1900 : 2000);
  return [full, Number(number)];
}

/** Numbers of the form number/year by year, then number, before all others; those in natural text order. Different texts never tie. */
export function compareInventoryNumbers(a: string, b: string, today = new Date()): number {
  const left = parts(a, today), right = parts(b, today);
  // The collator takes "1/26" and "01/26" for equal, so the text itself decides last.
  const natural = text.compare(a, b) || Number(a > b) - Number(a < b);
  if (!left || !right) return Number(!left) - Number(!right) || natural;
  return left[0] - right[0] || left[1] - right[1] || natural;
}

/** What two ISBNs are compared by: the 13-digit form of a valid one, the digits of one with a wrong check digit, nothing for other text. */
export function isbnKey(text: string): string | undefined {
  const valid = normalizeIsbn(text);
  if (valid) return toIsbn13(valid);
  const digits = text.replace(/[\s-]/g, "").toUpperCase();
  if (/^(\d{13}|\d{9}[\dX])$/.test(digits)) return digits;
}

/**
 * The copies with this ISBN, those not retired first, each group by inventory number; and the one another copy is
 * filled from. `books` are in the order they were added to the library.
 */
export function copiesWithIsbn<Copy extends { isbn: string; catalogId?: string; retirement?: unknown }>(books: readonly Copy[], isbn: string): { copies: Copy[]; source: Copy | undefined } {
  const key = isbnKey(isbn);
  const same = key ? books.filter(book => isbnKey(book.isbn) === key) : [];
  const source = same.filter(book => !book.retirement).at(-1) ?? same.at(-1);
  const copies = [...same].sort((a, b) => Number(Boolean(a.retirement)) - Number(Boolean(b.retirement)) || compareInventoryNumbers(a.catalogId ?? "", b.catalogId ?? ""));
  return { copies, source };
}

/**
 * What the form of another copy starts with: everything of the record but its identity, its inventory number and its
 * status, which is a default staff can change. The library copies the cover itself.
 */
export function copyDraft(record: Catalog): CatalogInput {
  const { id, catalog_id, cover, ...details } = record;
  return { ...details, status: "available", ...(cover && { coverFrom: id }) };
}

/** The values in use, each once and as written, in the order of the interface language. */
export const valuesInUse = (values: readonly string[], language: Language): string[] =>
  [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, language));
