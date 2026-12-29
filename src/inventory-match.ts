/** Which copy an entered or scanned inventory number means. Usable by the renderer and the main process. */
export type InventoryMatch<Copy> = { kind: "none" } | { kind: "one"; copy: Copy } | { kind: "several"; copies: Copy[] };

const folded = (number: string) => number.trim().toLocaleLowerCase("de");

/**
 * A number stored exactly as entered wins; otherwise numbers are compared without case and surrounding spaces, in the
 * order of `copies`. Apply view, filters and eligibility first.
 */
export function matchInventoryNumber<Copy extends { id: string; catalogId?: string }>(entry: string, copies: readonly Copy[]): InventoryMatch<Copy> {
  const wanted = folded(entry);
  if (!wanted) return { kind: "none" };
  const number = (copy: Copy) => copy.catalogId ?? copy.id;
  const exact = copies.find(copy => number(copy) === entry);
  const found = exact ? [exact] : copies.filter(copy => folded(number(copy)) === wanted);
  return found.length > 1 ? { kind: "several", copies: found } : found.length ? { kind: "one", copy: found[0] } : { kind: "none" };
}
