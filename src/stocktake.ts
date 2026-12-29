/** Shapes of a stocktake, shared by the main process and the renderer. */
import type { CatalogStatus } from "./domain";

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
/** What one entry means. `copies` holds the found copy, none for an unknown number, all of them for an ambiguous one. */
export type ScanResult = { outcome: Outcome; entry: string; copies: StocktakeCopy[]; counts: Counts; warnings: Warning[] };
export type RunningStocktake = { id: string; startedAt: string; scope: Scope; counts: Counts; notSeen: StocktakeCopy[]; onLoan: LentCopy[]; warnings: Warning[] };
export type StocktakeOverview = {
  running: RunningStocktake | null;
  /** The values a scope can be chosen from. */
  locations: string[];
  categories: string[];
};
