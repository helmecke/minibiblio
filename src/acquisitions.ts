/** Money, date and balance rules of the acquisitions records, shared by the main process and the renderer. */
import { localDate, type CatalogType, type CoverInput } from "./domain";
import type { Language } from "./i18n";

/** 10,000,000.00 euro, the largest amount of one entry. */
export const MAX_CENTS = 1_000_000_000;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Types the system may open directly. SVG and HTML are left out because they can run scripts. */
const openable = ["pdf", "png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff"];
export function openableExtension(name: string): string | undefined {
  const dot = name.lastIndexOf("."), extension = name.slice(dot + 1).toLowerCase();
  return dot >= 0 && openable.includes(extension) ? extension : undefined;
}
export const moneyKinds = ["opening", "funding", "donation", "refund"] as const;
export type MoneyKind = (typeof moneyKinds)[number];

export type MoneyInput = { id?: string; kind: MoneyKind; date: string; amount: number; donor: string; note: string };
export type MoneyEntry = MoneyInput & { id: string; counted: boolean; locked: boolean };
export type Totals = { funding: number; donation: number; refund: number; invoices: number };
/** Where a copy came from. */
export type Origin = { type: "purchase"; supplier: string; date: string; price: number } | { type: "donation"; date: string; donor: string };
export type NewCopy = { title: string; author: string; type: CatalogType; isbn: string; publisher: string; year: string; language: string; cover?: CoverInput };
/** A line names an existing copy or describes one to be added to the catalog. */
export type LineInput = ({ itemId: string } | { copy: NewCopy }) & { price: number };
export type InvoiceInput = { id?: string; supplier: string; date: string; shipping: number; note: string; lines: LineInput[] };
export type InvoiceLine = { itemId: string; catalogId: string; title: string; price: number };
/** A file attached to an invoice, without its contents. */
export type InvoiceFile = { id: string; name: string; size: number };
export type Invoice = { id: string; supplier: string; date: string; shipping: number; note: string; total: number; counted: boolean; locked: boolean; lines: InvoiceLine[]; files: InvoiceFile[] };
export type DonationInput = { date: string; donor: string; items: ({ itemId: string } | { copy: NewCopy })[] };
export type DonationChange = { itemId: string; date: string; donor: string };
export type Donation = DonationChange & { catalogId: string; title: string; locked: boolean };
export const retirementReasons = ["worn_out", "outdated", "lost", "sold", "given_away", "other"] as const;
export type RetirementReason = (typeof retirementReasons)[number];
export type RetireInput = { itemIds: string[]; date: string; reason: RetirementReason; note: string };
export type Retirement = { date: string; reason: RetirementReason; note: string; locked: boolean };
export type Overview = { balance: number; totals: Totals; money: MoneyEntry[]; invoices: Invoice[]; donations: Donation[]; closableYear: number | null; reopenableYear: number | null };
/** The most lines of one invoice or copies of one action. */
export const MAX_COPIES = 500;

/** Cents from staff input: comma or point, at most two decimals. Never through floating point. */
export function parseAmount(input: string): number | null {
  const match = /^(-?)(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const cents = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  if (cents > MAX_CENTS) return null;
  return match[1] && cents ? -cents : cents;
}
/** The amount as staff would type it, to prefill a field. */
export function amountText(cents: number, language: Language): string {
  const digits = String(Math.abs(cents)).padStart(3, "0");
  return `${cents < 0 ? "-" : ""}${digits.slice(0, -2)}${language === "de" ? "," : "."}${digits.slice(-2)}`;
}
export function formatAmount(cents: number, language: Language): string {
  return new Intl.NumberFormat(language === "de" ? "de-DE" : "en-GB", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export const FIRST_RECORD_DATE = "1900-01-01";
/** A calendar day from 1900 to today, both included. */
export function isRecordDate(date: unknown, now: Date): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date && date >= FIRST_RECORD_DATE && date <= localDate(now);
}

/** Money and invoices dated before the opening balance are kept but not counted. */
export const isCounted = (date: string, openingDate: string | undefined): boolean => openingDate === undefined || date >= openingDate;

/** The running balance over all money entries, the opening balance included, and invoices. */
export function budget(money: { kind: MoneyKind; date: string; amount: number }[], invoices: { date: string; total: number }[]): { balance: number; totals: Totals } {
  const opening = money.find(entry => entry.kind === "opening");
  const totals: Totals = { funding: 0, donation: 0, refund: 0, invoices: 0 };
  for (const entry of money) if (entry.kind !== "opening" && isCounted(entry.date, opening?.date)) totals[entry.kind] += entry.amount;
  for (const invoice of invoices) if (isCounted(invoice.date, opening?.date)) totals.invoices += invoice.total;
  return { balance: (opening?.amount ?? 0) + totals.funding + totals.donation + totals.refund - totals.invoices, totals };
}

/** What a yearly summary is computed from. There are deliberately no donor or note fields. */
export type SummaryRecords = {
  money: { kind: MoneyKind; date: string; amount: number }[];
  invoices: { date: string; supplier: string; shipping: number; total: number; items: { catalogId: string; title: string; price: number }[] }[];
  donated: { date: string; catalogId: string; title: string }[];
  retired: { date: string; catalogId: string; title: string; reason: RetirementReason }[];
};
/** One year as plain fields and codes, so that it renders in either language. Closed years store it. */
export type Summary = {
  year: number;
  /** Null for a year before the opening balance's year. */
  balance: { opening: number; openingDate: string | null; totals: Totals; closing: number } | null;
  invoices: (SummaryRecords["invoices"][number] & { counted: boolean })[];
  money: { date: string; kind: Exclude<MoneyKind, "opening">; amount: number; counted: boolean }[];
  donated: SummaryRecords["donated"];
  retired: SummaryRecords["retired"];
};
export const yearOf = (date: string): number => Number(date.slice(0, 4));

export function summarize(year: number, records: SummaryRecords): Summary {
  const opening = records.money.find(entry => entry.kind === "opening");
  const of = <T extends { date: string }>(entries: T[]) => entries.filter(entry => yearOf(entry.date) === year).sort((a, b) => a.date.localeCompare(b.date));
  const invoices = of(records.invoices).map(invoice => ({ ...invoice, counted: isCounted(invoice.date, opening?.date) }));
  const money = of(records.money).flatMap(({ kind, date, amount }) => kind === "opening" ? [] : [{ date, kind, amount, counted: isCounted(date, opening?.date) }]);
  let balance: Summary["balance"] = null;
  if (!opening || year >= yearOf(opening.date)) {
    const thisYear = opening && yearOf(opening.date) === year;
    const start = thisYear ? opening.amount : budget(records.money.filter(entry => yearOf(entry.date) < year), records.invoices.filter(invoice => yearOf(invoice.date) < year)).balance;
    // The opening entry is passed along only to decide what counts.
    const { totals } = budget(opening ? [opening, ...money] : money, invoices);
    balance = { opening: start, openingDate: thisYear ? opening.date : null, totals, closing: start + totals.funding + totals.donation + totals.refund - totals.invoices };
  }
  return { year, balance, invoices, money, donated: of(records.donated), retired: of(records.retired) };
}
