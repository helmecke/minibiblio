/**
 * Editing several media: the fields it offers and what counts as their value. The dialog counts what will change and
 * the library writes it by these rules, so that both mean the same.
 */
import type { Book } from "./api";
import { catalogTypes } from "./domain";

export const editFields = ["category", "location", "minAge", "series", "type"] as const;
export type EditField = (typeof editFields)[number];
/** Null for no value. */
export type EditValue = string | null;
/** The fields to change and nothing else: a text to set, null to clear. */
export type EditChanges = Partial<Record<EditField, EditValue>>;
/** A selected copy with the values of the changed fields as staff reviewed them. */
export type EditItem = { id: string; before: EditChanges };

/** As long as the library accepts. */
export const editMaxLength = { category: 100, location: 100, series: 255 } as const;
/** Media type cannot be empty. */
export const clearable = (field: EditField): boolean => field !== "type";

/** A stored value as it is compared: nothing is trimmed, so that removing a space counts as a change. */
export const storedValue = (value: string | number | null | undefined): EditValue => value === undefined || value === null || value === "" ? null : String(value);

/** An entered value as it is written; undefined if it cannot be. An empty one never clears. */
export function enteredValue(field: EditField, text: string): string | undefined {
  const value = text.trim();
  if (!value) return;
  if (field === "minAge") return /^\d{1,2}$/.test(value) ? String(Number(value)) : undefined;
  if (field === "type") return (catalogTypes as readonly string[]).includes(value) ? value : undefined;
  return value.length <= editMaxLength[field] ? value : undefined;
}

export type Replaced = { value: EditValue; count: number };
/** What the review shows: how many copies change, and for each field what it replaces. */
export function reviewEdit(books: readonly Book[], changes: EditChanges): { changing: Book[]; replaced: Map<EditField, Replaced[]> } {
  const fields = editFields.filter(field => field in changes);
  const changing = books.filter(book => fields.some(field => storedValue(book[field]) !== changes[field]));
  const replaced = new Map(fields.map(field => {
    const counts = new Map<EditValue, number>();
    for (const book of changing) {
      const value = storedValue(book[field]);
      if (value !== changes[field]) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [field, [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || (a.value ?? "").localeCompare(b.value ?? "", "de"))];
  }));
  return { changing, replaced };
}
