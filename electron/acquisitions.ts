import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { budget, isCounted, isRecordDate, MAX_CENTS, moneyKinds } from "../src/acquisitions";
import type { MoneyEntry, MoneyInput, Overview } from "../src/acquisitions";
import { LibraryError } from "../src/domain";
import { now as timestamp, oneOf, Records } from "./records";

const invalid = (field: string) => new LibraryError("ERR_INPUT", `Invalid ${field}`);
function limited(value: unknown, field: string, max: number): asserts value is string {
  if (typeof value !== "string" || value.length > max) throw invalid(field);
}
function cents(value: unknown, min: number): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > MAX_CENTS) throw invalid("amount");
}
function recordDate(value: unknown, now: Date): asserts value is string {
  if (!isRecordDate(value, now)) throw new LibraryError("ERR_DATE");
}

type MoneyRow = Omit<MoneyEntry, "counted">;

/** Rules of the acquisitions records of one open library. Every change is atomic. */
export class Acquisitions {
  private readonly db: DatabaseSync;
  private readonly records: Records;
  constructor(db: DatabaseSync) {
    this.db = db;
    this.records = new Records(db);
  }

  overview(): Overview {
    const money = this.money(), openingDate = money.find(entry => entry.kind === "opening")?.date;
    return { ...budget(money, []), money: money.map(entry => ({ ...entry, counted: entry.kind === "opening" || isCounted(entry.date, openingDate) })) };
  }
  private money(): MoneyRow[] {
    return this.db.prepare("SELECT id, kind, entry_date AS date, amount_cents AS amount, donor, note FROM acq_money ORDER BY entry_date DESC, created_at DESC, id").all() as unknown as MoneyRow[];
  }
  private moneyEntry(id: string): MoneyRow {
    const entry = this.money().find(row => row.id === id);
    if (!entry) throw new LibraryError("ERR_NOT_FOUND");
    return entry;
  }

  /** Creates when `id` is absent. There is one opening balance, which alone may be zero or negative. */
  saveMoney(input: MoneyInput, now = new Date()): void {
    oneOf(input.kind, moneyKinds, "kind");
    cents(input.amount, input.kind === "opening" ? -MAX_CENTS : 1);
    limited(input.donor, "donor", 255); limited(input.note, "note", 10000);
    recordDate(input.date, now);
    this.records.transaction(() => {
      if (input.id !== undefined) this.moneyEntry(input.id);
      if (input.kind === "opening" && this.money().some(entry => entry.kind === "opening" && entry.id !== input.id)) throw new LibraryError("ERR_OPENING");
      const donor = input.kind === "donation" ? input.donor.trim() : "", at = timestamp();
      if (input.id === undefined) this.db.prepare("INSERT INTO acq_money VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(randomUUID(), input.kind, input.date, input.amount, donor, input.note, at, at);
      else this.db.prepare("UPDATE acq_money SET kind=?, entry_date=?, amount_cents=?, donor=?, note=?, updated_at=? WHERE id=?").run(input.kind, input.date, input.amount, donor, input.note, at, input.id);
    });
  }
  deleteMoney(id: string): void {
    this.records.transaction(() => {
      this.moneyEntry(id);
      this.db.prepare("DELETE FROM acq_money WHERE id=?").run(id);
    });
  }
}
