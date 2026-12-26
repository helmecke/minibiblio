/** The ISBN lookup as both forms and the main process see it: the ISBN check, the result and how it fills a draft. */

export const detailFields = ["title", "author", "publisher", "year", "language"] as const;
export type DetailField = (typeof detailFields)[number];
/** What the catalogues know. A field they do not know is absent. */
export type LookupDetails = Partial<Record<DetailField, string>>;
/** An Open Library picture comes with its bytes. Of the German National Library only the reference leaves the lookup. */
export type LookupCover = { source: "openlibrary"; image: Uint8Array } | { source: "dnb"; isbn: string };
export type LookupResult = {
  details: LookupDetails;
  cover?: LookupCover;
  /** The ISBN is listed under different titles. */
  several: boolean;
  /** A catalogue could not be reached or answered unusably. */
  incomplete: boolean;
  /** Both catalogues failed and nothing was found, so nothing is known about the ISBN. */
  unreachable: boolean;
};

const checksum = (digits: string, weight: (position: number) => number) =>
  [...digits].reduce((sum, digit, position) => sum + (digit === "X" ? 10 : Number(digit)) * weight(position), 0);
const weight13 = (position: number) => position % 2 ? 3 : 1;

/** The ISBN without spaces and hyphens, or undefined if its length or check digit is wrong. */
export function normalizeIsbn(input: string): string | undefined {
  const isbn = input.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{13}$/.test(isbn)) return checksum(isbn, weight13) % 10 === 0 ? isbn : undefined;
  if (/^\d{9}[\dX]$/.test(isbn)) return checksum(isbn, position => 10 - position) % 11 === 0 ? isbn : undefined;
}
/** The 13-digit form of a normalized ISBN. */
export function toIsbn13(isbn: string): string {
  if (isbn.length === 13) return isbn;
  const digits = `978${isbn.slice(0, 9)}`;
  return `${digits}${(10 - checksum(digits, weight13) % 10) % 10}`;
}

const same = (a: string, b: string) => a.trim().normalize("NFC") === b.trim().normalize("NFC");

/**
 * Fills the empty fields of a draft with what was found. A field holding something else keeps it, and the found value
 * is returned as an offer. The preset language of a new medium counts as empty while it is untouched.
 */
export function mergeDetails<Draft extends Record<DetailField, string>>(draft: Draft, found: LookupDetails, languagePreset = false): { draft: Draft; offers: LookupDetails } {
  const filled: Record<DetailField, string> = { ...draft }, offers: LookupDetails = {};
  for (const field of detailFields) {
    const value = found[field];
    if (!value) continue;
    if (!draft[field].trim() || (field === "language" && languagePreset)) filled[field] = value;
    else if (!same(draft[field], value)) offers[field] = value;
  }
  return { draft: filled as Draft, offers };
}
