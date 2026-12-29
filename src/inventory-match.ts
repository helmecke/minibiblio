/** Which copy an entered or scanned inventory number means. Usable by the renderer and the main process. */
export type InventoryMatch<Copy> = { kind: "none" } | { kind: "one"; copy: Copy } | { kind: "several"; copies: Copy[] };

/** What numbers that only differ in case or surrounding spaces have in common; only such can match an entry. */
export const foldedNumber = (number: string) => number.trim().toLocaleLowerCase("de");

/**
 * A number stored exactly as entered wins; otherwise numbers are compared without case and surrounding spaces, in the
 * order of `copies`. Apply view, filters and eligibility first.
 */
export function matchInventoryNumber<Copy extends { id: string; catalogId?: string }>(entry: string, copies: readonly Copy[]): InventoryMatch<Copy> {
  const wanted = foldedNumber(entry);
  if (!wanted) return { kind: "none" };
  const number = (copy: Copy) => copy.catalogId ?? copy.id;
  const exact = copies.find(copy => number(copy) === entry);
  const found = exact ? [exact] : copies.filter(copy => foldedNumber(number(copy)) === wanted);
  return found.length > 1 ? { kind: "several", copies: found } : found.length ? { kind: "one", copy: found[0] } : { kind: "none" };
}
