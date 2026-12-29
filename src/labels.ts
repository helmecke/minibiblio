/**
 * The rules of the labels, shared by the dialog and the main process: the sheets, which copy gets a label, where it
 * goes and how its text is broken into lines. All lengths are millimetres on A4 portrait.
 */
import { compareInventoryNumbers } from "./cataloguing";

export type LabelKind = "spine" | "barcode";
export const labelKinds: LabelKind[] = ["spine", "barcode"];

export type Sheet = {
  /** HERMA's number. */
  id: string;
  /** The label size as HERMA names it. */
  size: string;
  columns: number; rows: number; width: number; height: number;
  left: number; top: number; columnGap: number; rowGap: number;
  /** Free space kept inside each label for text. */
  insetSide: number; insetTop: number;
  /** Free space beside the barcode, whose quiet zones keep the bars clear of the edge. */
  barInset: number;
};

/** From HERMA's die templates (Stanzvorlagen), smallest first. */
export const sheets: Sheet[] = [
  { id: "4270", size: "38.1 × 21.2", columns: 5, rows: 13, width: 38.1, height: 21.2, left: 9.75, top: 10.7, columnGap: 0, rowGap: 0, insetSide: 2, insetTop: 1.5, barInset: 1 },
  { id: "4272", size: "48.3 × 25.4", columns: 4, rows: 11, width: 48.26, height: 25.4, left: 8.48, top: 8.8, columnGap: 0, rowGap: 0, insetSide: 2, insetTop: 1.5, barInset: 1 },
  { id: "4677", size: "63.5 × 38.1", columns: 3, rows: 7, width: 63.5, height: 38.1, left: 7.21, top: 15.15, columnGap: 2.54, rowGap: 0, insetSide: 3, insetTop: 2, barInset: 1 },
  // Without a border: most printers leave about 4 mm unprinted.
  { id: "4464", size: "70 × 37", columns: 3, rows: 8, width: 70, height: 37.125, left: 0, top: 0, columnGap: 0, rowGap: 0, insetSide: 5, insetTop: 4, barInset: 3 }
];
export const sheetById = (id: string) => sheets.find(sheet => sheet.id === id);
export const defaultSheets: Record<LabelKind, string> = { spine: "4270", barcode: "4677" };

export const positionsOn = (sheet: Sheet) => sheet.columns * sheet.rows;
export const isStart = (sheet: Sheet, start: number) => Number.isInteger(start) && start >= 1 && start <= positionsOn(sheet);
/** Row and column of a position, both counted from 1 like the position itself, row by row from the top left. */
export function rowAndColumn(sheet: Sheet, position: number): { row: number; column: number } {
  return { row: Math.floor((position - 1) / sheet.columns) + 1, column: (position - 1) % sheet.columns + 1 };
}
/** The page and place of the label at `index`, counted from 0, when the first free position is `start`. */
export function placement(sheet: Sheet, start: number, index: number): { page: number; x: number; y: number } {
  const slot = start - 1 + index, { row, column } = rowAndColumn(sheet, slot % positionsOn(sheet) + 1);
  return { page: Math.floor(slot / positionsOn(sheet)), x: sheet.left + (column - 1) * (sheet.width + sheet.columnGap), y: sheet.top + (row - 1) * (sheet.height + sheet.rowGap) };
}
export const pageCount = (sheet: Sheet, start: number, labels: number) => labels && Math.ceil((start - 1 + labels) / positionsOn(sheet));

/** A module of 10 units on each side stays free, so a symbol of n characters needs 11n + 55 of them. */
export const symbolModules = (characters: number) => 11 * characters + 55;
const widestModule = 0.5, narrowestModule = 0.25;
/** The width of one bar module on a sheet; undefined if the bars would be too narrow to scan. */
export function moduleWidth(sheet: Sheet, characters: number): number | undefined {
  const width = Math.min(widestModule, (sheet.width - 2 * sheet.barInset) / symbolModules(characters));
  return width >= narrowestModule ? width : undefined;
}

/** What the renderer asks the desktop for. All text on the labels comes from the records. */
export type LabelRequest = { itemIds: string[]; kind: LabelKind; sheet: string; start: number; outlines: boolean };

export type LabelCopy = { id: string; catalogId?: string; title: string; callNumber?: string };
export type SkipReason = "noCallNumber" | "characters" | "tooLong" | "tooLongEverywhere";
export type LabelPlan<Copy extends LabelCopy> = { labels: Copy[]; skipped: { copy: Copy; reason: SkipReason }[] };

export const inventoryNumber = ({ id, catalogId }: LabelCopy) => catalogId ?? id;

function reasonAgainst(copy: LabelCopy, kind: LabelKind, sheet: Sheet): SkipReason | undefined {
  if (kind === "spine") return copy.callNumber?.trim() ? undefined : "noCallNumber";
  const number = inventoryNumber(copy);
  if (!/^[\x20-\x7e]+$/.test(number)) return "characters";
  if (moduleWidth(sheet, number.length)) return;
  return sheets.some(other => moduleWidth(other, number.length)) ? "tooLong" : "tooLongEverywhere";
}

/** The copies that get a label, in the order of their inventory numbers, and the others with the reason. */
export function planLabels<Copy extends LabelCopy>(copies: readonly Copy[], kind: LabelKind, sheet: Sheet): LabelPlan<Copy> {
  const plan: LabelPlan<Copy> = { labels: [], skipped: [] };
  for (const copy of [...copies].sort((a, b) => compareInventoryNumbers(inventoryNumber(a), inventoryNumber(b)))) {
    const reason = reasonAgainst(copy, kind, sheet);
    if (reason) plan.skipped.push({ copy, reason });
    else plan.labels.push(copy);
  }
  return plan;
}

export const POINT = 25.4 / 72;
export const SPINE_LINE_HEIGHT = 1.15;
const largestSize = 14, smallestSize = 7;
/** Consolas has these, each 0.55 em wide. Anything else comes from another font and may be wider. */
const consolas = /^[\x20-\x7e\u00a0-\u024f\u0370-\u03ff\u0400-\u04ff\u2010-\u2027\u2030-\u203a\u20ac]$/;
export const emWidth = (text: string) => [...text].reduce((sum, character) => sum + (consolas.test(character) ? 0.55 : 1.4), 0);

/** The call number as the lines of a spine label and their type size in points. No character is left out. */
export function spineLines(callNumber: string, sheet: Sheet): { lines: string[]; size: number } {
  const parts = callNumber.trim().split(/\s+/);
  const room = (size: number) => ({
    width: (sheet.width - 2 * sheet.insetSide) / (size * POINT),
    lines: Math.floor((sheet.height - 2 * sheet.insetTop) / (size * POINT * SPINE_LINE_HEIGHT))
  });
  for (let size = largestSize; size >= smallestSize; size--) {
    const fits = room(size);
    if (parts.length <= fits.lines && parts.every(part => emWidth(part) <= fits.width)) return { lines: parts, size };
  }
  const { width, lines: most } = room(smallestSize);
  const broken = (text: string) => {
    const lines = [""];
    for (const character of text) {
      if (lines.at(-1) && emWidth(lines.at(-1) + character) > width) lines.push("");
      lines[lines.length - 1] += character;
    }
    return lines;
  };
  const joined: string[] = [];
  for (const part of parts) {
    const longer = joined.length ? `${joined.at(-1)} ${part}` : part;
    if (joined.length && emWidth(longer) <= width) joined[joined.length - 1] = longer;
    else joined.push(...broken(part));
  }
  const lines = joined.length <= most ? joined : broken(parts.join(" ")).map(line => line.trim()).filter(Boolean);
  return { lines, size: smallestSize };
}
