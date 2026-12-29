/** Shapes of a stocktake, shared by the main process and the renderer. */
import { order } from "./catalog-list";
import { compareInventoryNumbers } from "./cataloguing";
import { localDate, type CatalogStatus } from "./domain";

export const scopeKinds = ["all", "location", "category"] as const;
export type Scope = { kind: (typeof scopeKinds)[number]; value: string };
/** A copy with the details it has now. */
export type StocktakeCopy = { id: string; number: string; title: string; author: string; location: string; category: string; callNumber: string; status: CatalogStatus };
/** Borrower and due date are empty for a copy recorded as borrowed without a loan. */
export type LentCopy = StocktakeCopy & { borrower: string; dueDate: string };
export type Counts = { expected: number; seen: number; onLoan: number; missing: number };
/** Why an entered copy is worth a look, in the order in which an entry reports them. */
export type Reason = "retired" | "lost" | "onLoan" | "outside";
export type Warning = StocktakeCopy & { reasons: Reason[] };
export type Outcome = Reason | "alreadySeen" | "seen" | "unknown" | "ambiguous";
/** No inventory number is longer than 20 characters; a kept entry is cut beyond this and marked, never refused. */
export const MAX_ENTRY = 200;
/**
 * An entry that found no copy, as typed, with the copies it means now: none while it is unknown, several while it is
 * ambiguous, and one when it should be entered again.
 */
export type OpenEntry = { entry: string; copies: StocktakeCopy[] };
/** What one entry means. `copies` holds the found copy, none for an unknown number, all of them for an ambiguous one. */
export type ScanResult = { outcome: Outcome; entry: string; copies: StocktakeCopy[]; counts: Counts; warnings: Warning[]; openEntries: OpenEntry[] };
export type RunningStocktake = { id: string; startedAt: string; scope: Scope; counts: Counts; notSeen: StocktakeCopy[]; onLoan: LentCopy[]; warnings: Warning[]; openEntries: OpenEntry[] };
/** A copy that was not seen when a stocktake ended, as it was then. */
export type MissingCopy = Pick<StocktakeCopy, "number" | "title" | "author" | "location" | "callNumber"> & {
  /** Whether finishing marked it as lost, or it already was; neither for one left as it was. */
  lost: "marked" | "before" | null;
};
/** The counts a finished stocktake keeps, beside its missing copies. It names no borrower and refers to no record. */
export type StocktakeResult = Counts & {
  /** The copies finishing marked as lost. */
  marked: number;
};
export type FinishedStocktake = { id: string; startedAt: string; finishedAt: string; scope: Scope; result: StocktakeResult };
export type StocktakeOverview = {
  running: RunningStocktake | null;
  /** The latest first. */
  finished: FinishedStocktake[];
  /** The values a scope can be chosen from. */
  locations: string[];
  categories: string[];
};

export const shelfOrders = ["location", "callNumber"] as const;
export type ShelfOrder = (typeof shelfOrders)[number];
type Shelved = Pick<StocktakeCopy, "number" | "location" | "callNumber">;
/** The order for a walk along the shelves: by location and call number, or by call number alone; missing values last. */
export function compareShelf(by: ShelfOrder, today = new Date()): (a: Shelved, b: Shelved) => number {
  return (a, b) => (by === "location" ? order(a.location.trim(), b.location.trim()) : 0) || order(a.callNumber, b.callNumber) || compareInventoryNumbers(a.number, b.number, today);
}
/** As in Loans: the earliest local due date first, then by title; a copy without a loan has none and comes last. */
export function compareDue(a: LentCopy, b: LentCopy): number {
  const day = (copy: LentCopy) => copy.dueDate && localDate(copy.dueDate);
  return order(day(a), day(b)) || a.title.localeCompare(b.title, "de");
}
