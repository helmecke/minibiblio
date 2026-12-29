import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { filterValues, folded } from "../src/catalog-list";
import { isOpenLoan, LibraryError } from "../src/domain";
import { foldedNumber, matchInventoryNumber } from "../src/inventory-match";
import type { LoanStatus } from "../src/domain";
import { MAX_ENTRY, scopeKinds, type Counts, type LentCopy, type MissingCopy, type OpenEntry, type Outcome, type Reason, type ScanResult, type Scope, type StocktakeCopy, type StocktakeOverview, type StocktakeResult, type Warning } from "../src/stocktake";
import { now, oneOf, Records, text } from "./records";
import type { CatalogRecord } from "./records";

type Run = { id: string; started_at: string; scope_kind: Scope["kind"]; scope_value: string };
/** A copy a stocktake expects or has seen, with its record as it is now. */
type Row = CatalogRecord & { expected: number; seen_at: string | null; retired: number };
type OpenLoan = { borrower: string; dueDate: string };

/** An entry as it is kept. */
function kept(entry: string): string {
  if (entry.length <= MAX_ENTRY) return entry;
  const characters = Array.from(entry);
  return characters.length <= MAX_ENTRY ? entry : `${characters.slice(0, MAX_ENTRY).join("")}…`;
}

const copy = (row: CatalogRecord): StocktakeCopy => ({ id: row.id, number: row.catalog_id, title: row.title, author: row.author ?? "", location: row.location ?? "", category: row.genre ?? "", callNumber: row.call_number ?? "", status: row.status });

const moment = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));
const texts = (value: Record<string, unknown>, fields: string[]) => fields.every(field => typeof value[field] === "string");
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
function parsed(value: unknown): unknown {
  if (typeof value !== "string") return undefined;
  try { return JSON.parse(value); } catch { return undefined; }
}
function validResult(value: unknown): boolean {
  const result = parsed(value);
  return isObject(result) && ["expected", "seen", "onLoan", "missing", "marked"].every(field => Number.isSafeInteger(result[field]) && (result[field] as number) >= 0);
}
function validMissing(value: unknown): boolean {
  const copies = parsed(value);
  return Array.isArray(copies) && copies.every(found => isObject(found) && texts(found, ["number", "title", "author", "location", "callNumber"]) && [null, "marked", "before"].includes(found.lost as string | null));
}
/**
 * Whether a library holds a stocktake the application cannot have written, which the screen could not show. An
 * integrity check passes such values, and so do the columns.
 */
export function damagedStocktakes(db: DatabaseSync): boolean {
  const all = (table: string) => db.prepare(`SELECT * FROM ${table}`).iterate() as Iterable<Record<string, unknown>>;
  let running = 0;
  for (const run of all("stocktakes")) {
    // Restoring would fail on the index that allows one.
    if (run.finished_at === null && ++running > 1) return true;
    if (!texts(run, ["id", "scope_value"]) || !(scopeKinds as readonly unknown[]).includes(run.scope_kind) || !moment(run.started_at)) return true;
    if (run.finished_at === null ? run.result !== null || run.missing !== null : !moment(run.finished_at) || !validResult(run.result) || !validMissing(run.missing)) return true;
  }
  for (const item of all("stocktake_items")) {
    if (!texts(item, ["stocktake_id", "catalog_item_id"]) || (item.expected !== 0 && item.expected !== 1) || (item.seen_at !== null && !moment(item.seen_at))) return true;
  }
  for (const kept of all("stocktake_entries")) {
    if (!texts(kept, ["stocktake_id", "entry"]) || !moment(kept.entered_at)) return true;
  }
  return false;
}

/**
 * The stocktakes of one open library. Only which copies are expected and which were entered is stored, and the entries
 * that found none; what that means is read from the records as they are, so that lending, returning and editing need to know nothing of stocktakes.
 */
export class Stocktakes {
  private readonly db: DatabaseSync;
  private readonly records: Records;
  constructor(db: DatabaseSync) {
    this.db = db;
    this.records = new Records(db);
  }

  overview(): StocktakeOverview {
    const offered = this.unretired().map(record => ({ location: record.location ?? "", category: record.genre ?? "" }));
    const run = this.runningRun();
    let running: StocktakeOverview["running"] = null;
    if (run) {
      const state = this.state(run);
      const lent: LentCopy[] = state.onLoan.map(row => ({ ...copy(row), borrower: state.open.get(row.id)?.borrower ?? "", dueDate: state.open.get(row.id)?.dueDate ?? "" }));
      running = { id: run.id, startedAt: run.started_at, scope: { kind: run.scope_kind, value: run.scope_value }, counts: state.counts, notSeen: state.missing.map(copy), onLoan: lent, warnings: state.warnings, openEntries: state.openEntries };
    }
    // Without the missing copies: with years of them, reading them would slow every view.
    const finished = (this.db.prepare("SELECT id, started_at, scope_kind, scope_value, finished_at, result FROM stocktakes WHERE finished_at IS NOT NULL ORDER BY finished_at DESC, rowid DESC").all() as unknown as (Run & { finished_at: string; result: string })[])
      .map(row => ({ id: row.id, startedAt: row.started_at, finishedAt: row.finished_at, scope: { kind: row.scope_kind, value: row.scope_value }, result: JSON.parse(row.result) as StocktakeResult }));
    return { running, finished, locations: filterValues(offered, "location", ""), categories: filterValues(offered, "category", "") };
  }

  /** Expects the copies now in the chosen part that are neither retired nor marked as lost. */
  start(scope: Scope): void {
    oneOf(scope?.kind, scopeKinds, "scope");
    const { kind } = scope;
    if (kind !== "all") text(scope.value, "scope value", 100);
    const value = kind === "all" ? "" : scope.value.trim();
    this.records.transaction(() => {
      if (this.runningRun()) throw new LibraryError("ERR_STOCKTAKE", "A stocktake is already running");
      const id = randomUUID();
      this.db.prepare("INSERT INTO stocktakes(id, started_at, scope_kind, scope_value) VALUES (?, ?, ?, ?)").run(id, now(), kind, value);
      const expect = this.db.prepare("INSERT INTO stocktake_items VALUES (?, ?, 1, NULL)");
      for (const record of this.unretired()) {
        if (record.status === "lost") continue;
        if (kind !== "all" && folded((kind === "location" ? record.location : record.genre) ?? "") !== folded(value)) continue;
        expect.run(id, record.id);
      }
    });
  }

  /**
   * Records the copy an entered number means as found on the shelf, and says what that means. Nothing but the
   * stocktake is written. A blank entry is none.
   */
  scan(runId: string, entry: string): ScanResult | null {
    if (typeof entry !== "string") throw new LibraryError("ERR_INPUT", "Invalid entry");
    return this.records.transaction(() => {
      const run = this.requireRunning(runId);
      if (!entry.trim()) return null;
      const find = this.matcher();
      const match = find(entry);
      if (match.kind !== "one") {
        // Once per text: the same entry again only moves to the front.
        this.db.prepare(`INSERT INTO stocktake_entries VALUES (?, ?, ?)
          ON CONFLICT(stocktake_id, entry) DO UPDATE SET entered_at=excluded.entered_at`).run(run.id, kept(entry), now());
        const copies = match.kind === "several" ? match.copies.map(found => copy(this.records.catalogItem(found.id)!)) : [];
        const { counts, warnings, openEntries } = this.state(run);
        return { outcome: match.kind === "several" ? "ambiguous" : "unknown", entry, copies, counts, warnings, openEntries };
      }
      const record = this.records.catalogItem(match.copy.id)!;
      const before = this.db.prepare("SELECT expected, seen_at FROM stocktake_items WHERE stocktake_id=? AND catalog_item_id=?").get(run.id, record.id) as { expected: number; seen_at: string | null } | undefined;
      this.db.prepare(`INSERT INTO stocktake_items VALUES (?, ?, 0, ?)
        ON CONFLICT(stocktake_id, catalog_item_id) DO UPDATE SET seen_at=excluded.seen_at`).run(run.id, record.id, now());
      // What was kept and now means this copy has been dealt with.
      for (const stored of this.entries(run)) {
        const meant = find(stored);
        if (meant.kind === "one" && meant.copy.id === record.id) this.drop(run, stored);
      }
      const { counts, warnings, openEntries, moved, isLent } = this.state(run);
      const outcome: Outcome = this.records.retiredOn(record.id) ? "retired"
        : record.status === "lost" ? "lost"
        : isLent(record) ? "onLoan"
        : !before?.expected ? "outside"
        : before.seen_at !== null || moved.has(record.id) ? "alreadySeen" : "seen";
      return { outcome, entry, copies: [copy(record)], counts, warnings, openEntries };
    });
  }

  /**
   * Marks the chosen copies as lost and keeps the result, all or nothing. Each must still be not yet seen and not lost,
   * so that a list that is out of date changes nothing.
   */
  finish(runId: string, itemIds: string[]): void {
    if (!Array.isArray(itemIds) || new Set(itemIds).size !== itemIds.length) throw new LibraryError("ERR_INPUT", "Invalid list of items");
    this.records.transaction(() => {
      const run = this.requireRunning(runId);
      const { counts, missing } = this.state(run);
      const eligible = new Set(missing.filter(row => row.status !== "lost").map(row => row.id)), chosen = new Set(itemIds);
      if (!itemIds.every(itemId => eligible.has(itemId))) throw new LibraryError("ERR_STOCKTAKE", "A chosen copy is no longer missing");
      for (const itemId of itemIds) this.records.updateCatalogItem(itemId, { status: "lost" });
      const result: StocktakeResult = { ...counts, marked: itemIds.length };
      const copies: MissingCopy[] = missing.map(row => {
        const { number, title, author, location, callNumber } = copy(row);
        return { number, title, author, location, callNumber, lost: chosen.has(row.id) ? "marked" : row.status === "lost" ? "before" : null };
      });
      this.db.prepare("UPDATE stocktakes SET finished_at=?, result=?, missing=? WHERE id=?").run(now(), JSON.stringify(result), JSON.stringify(copies), run.id);
      this.db.prepare("DELETE FROM stocktake_items WHERE stocktake_id=?").run(run.id);
      this.db.prepare("DELETE FROM stocktake_entries WHERE stocktake_id=?").run(run.id);
    });
  }

  /** The copies that were missing when a finished stocktake ended. */
  missing(id: string): MissingCopy[] {
    const row = this.db.prepare("SELECT missing FROM stocktakes WHERE id=? AND finished_at IS NOT NULL").get(id) as { missing: string } | undefined;
    if (!row) throw new LibraryError("ERR_STOCKTAKE", "No such finished stocktake");
    return JSON.parse(row.missing) as MissingCopy[];
  }

  /** Removes a kept entry that staff have dealt with; it changes no copy. */
  remove(runId: string, entry: string): void {
    if (typeof entry !== "string") throw new LibraryError("ERR_INPUT", "Invalid entry");
    this.records.transaction(() => { this.drop(this.requireRunning(runId), entry); });
  }

  /** Drops the running stocktake without a trace. */
  cancel(runId: string): void {
    this.records.transaction(() => {
      this.requireRunning(runId);
      this.db.prepare("DELETE FROM stocktake_items WHERE stocktake_id=?").run(runId);
      this.db.prepare("DELETE FROM stocktake_entries WHERE stocktake_id=?").run(runId);
      this.db.prepare("DELETE FROM stocktakes WHERE id=?").run(runId);
    });
  }

  /** The kept entries, the latest first. */
  private entries(run: Run): string[] {
    return (this.db.prepare("SELECT entry FROM stocktake_entries WHERE stocktake_id=? ORDER BY entered_at DESC, rowid DESC").all(run.id) as { entry: string }[]).map(row => row.entry);
  }
  private drop(run: Run, entry: string): void {
    this.db.prepare("DELETE FROM stocktake_entries WHERE stocktake_id=? AND entry=?").run(run.id, entry);
  }

  /**
   * Finds the copies an entry means, retired ones included. The numbers are grouped once, so that hundreds of kept
   * entries do not each go through thousands of copies.
   */
  private matcher() {
    const groups = new Map<string, { id: string; catalogId: string }[]>();
    for (const number of this.db.prepare("SELECT id, catalog_id AS catalogId FROM parity_catalog_items ORDER BY catalog_id").all() as { id: string; catalogId: string }[]) {
      const key = foldedNumber(number.catalogId), group = groups.get(key);
      if (group) group.push(number); else groups.set(key, [number]);
    }
    return (entry: string) => matchInventoryNumber(entry, groups.get(foldedNumber(entry)) ?? []);
  }

  /** In the order of the media list, so that a value is offered in the same spelling as by its filters. */
  private unretired(): CatalogRecord[] {
    return this.db.prepare("SELECT * FROM parity_catalog_items WHERE id NOT IN (SELECT catalog_item_id FROM acq_retirements) ORDER BY rowid").all() as unknown as CatalogRecord[];
  }
  private runningRun(): Run | undefined {
    return this.db.prepare("SELECT id, started_at, scope_kind, scope_value FROM stocktakes WHERE finished_at IS NULL").get() as Run | undefined;
  }
  /** Every action names the stocktake it was made in, so that a screen left behind cannot change another one. */
  private requireRunning(runId: string): Run {
    const run = this.runningRun();
    if (!run || run.id !== runId) throw new LibraryError("ERR_STOCKTAKE", "This stocktake is no longer running");
    return run;
  }

  /**
   * Puts every expected copy that is not retired into one group: seen (entered, or lent or returned since the start),
   * else on loan, else not yet seen.
   */
  private state(run: Run) {
    const rows = this.db.prepare(`SELECT c.*, i.expected, i.seen_at, r.catalog_item_id IS NOT NULL AS retired FROM stocktake_items i
      JOIN parity_catalog_items c ON c.id=i.catalog_item_id LEFT JOIN acq_retirements r ON r.catalog_item_id=c.id WHERE i.stocktake_id=?`).all(run.id) as unknown as Row[];
    const loans = this.db.prepare(`SELECT l.catalog_item_id AS itemId, l.checkout_date AS lent, l.return_date AS returned, l.due_date AS dueDate, l.status,
      p.first_name || ' ' || p.last_name AS borrower FROM parity_loans l JOIN parity_patrons p ON p.id=l.patron_id`).all() as unknown as (OpenLoan & { itemId: string; lent: string; returned: string | null; status: LoanStatus })[];
    // Compared as moments: imported timestamps carry offsets, so their text does not sort by time.
    const start = Date.parse(run.started_at), since = (moment: string | null) => moment !== null && Date.parse(moment) >= start;
    const moved = new Set<string>(), open = new Map<string, OpenLoan>();
    for (const loan of loans) {
      if (since(loan.lent) || since(loan.returned)) moved.add(loan.itemId);
      if (isOpenLoan(loan.status)) open.set(loan.itemId, loan);
    }
    const isSeen = (row: Row) => row.seen_at !== null || moved.has(row.id);
    const isLent = (row: CatalogRecord) => row.status === "borrowed" || open.has(row.id);
    const expected = rows.filter(row => row.expected && !row.retired);
    const unseen = expected.filter(row => !isSeen(row));
    const onLoan = unseen.filter(isLent), missing = unseen.filter(row => !isLent(row));
    const counts: Counts = { expected: expected.length, seen: expected.length - unseen.length, onLoan: onLoan.length, missing: missing.length };
    // Entered copies that are worth a look, the latest entry first. A reason disappears as soon as it no longer applies.
    const warnings: Warning[] = [];
    for (const row of rows.filter(found => found.seen_at !== null).sort((a, b) => b.seen_at!.localeCompare(a.seen_at!))) {
      const reasons: Reason[] = [];
      if (row.retired) reasons.push("retired");
      if (row.status === "lost") reasons.push("lost");
      if (isLent(row)) reasons.push("onLoan");
      if (!row.expected) reasons.push("outside");
      if (reasons.length) warnings.push({ ...copy(row), reasons });
    }
    const stored = this.entries(run), find = stored.length ? this.matcher() : undefined;
    const openEntries: OpenEntry[] = stored.map(entry => {
      const match = find!(entry);
      const found = match.kind === "one" ? [match.copy] : match.kind === "several" ? match.copies : [];
      return { entry, copies: found.map(({ id }) => copy(this.records.catalogItem(id)!)) };
    });
    return { open, moved, isLent, counts, onLoan, missing, warnings, openEntries };
  }
}
