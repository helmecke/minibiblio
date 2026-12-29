/** The printed yearly summary. Its data has no donor or note fields, and every value is escaped. */
import { formatAmount, type Summary } from "../src/acquisitions";
import { translate, type Language, type MessageKey } from "../src/i18n";
import { kindKeys, reasonKeys } from "../src/validation";

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escape = (value: string | number) => String(value).replace(/[&<>"']/g, character => escapes[character]);

const style = `@page{size:A4;margin:16mm}body{font:10pt "Segoe UI",sans-serif;color:#000;margin:0}h1{font-size:17pt}h2{font-size:12pt;margin:18pt 0 6pt}h3{font-size:10pt;margin:10pt 0 3pt}
table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:2pt 6pt 2pt 0;border-bottom:0.5pt solid #bbb;overflow-wrap:anywhere}th{font-weight:600;white-space:nowrap}thead{display:table-header-group}tr{break-inside:avoid}
.number{text-align:right;white-space:nowrap}.date{white-space:nowrap;width:12%}.id{width:16%}.balance{width:auto;min-width:50%}.balance th,.balance td{padding-right:24pt}`;

export function summaryHtml(summary: Summary, language: Language): string {
  const t = (key: MessageKey) => escape(translate(language, key));
  const day = (date: string) => escape(language === "de" ? date.split("-").reverse().join(".") : date);
  const money = (cents: number) => escape(formatAmount(cents, language));
  const notCounted = (counted: boolean) => counted ? "" : ` <em>(${t("notCounted")})</em>`;
  const row = (cells: string[]) => `<tr>${cells.join("")}</tr>`;
  const cell = (value: string, kind = "") => `<td${kind && ` class="${kind}"`}>${value}</td>`;
  const head = (...cells: [MessageKey, string?][]) => `<thead>${row(cells.map(([key, kind]) => `<th${kind ? ` class="${kind}"` : ""}>${t(key)}</th>`))}</thead>`;
  const section = (title: MessageKey, entries: unknown[], content: () => string) => `<h2>${t(title)}</h2>${entries.length ? content() : `<p>${t("noEntries")}</p>`}`;

  const { balance } = summary;
  const figure = (label: string, cents: number) => row([`<th>${label}</th>`, cell(money(cents), "number")]);
  const balances = balance ? `<table class="balance">${[
    figure(`${t("kindOpening")}${balance.openingDate ? ` (${day(balance.openingDate)})` : ""}`, balance.opening),
    figure(t("kindFunding"), balance.totals.funding),
    figure(t("kindDonation"), balance.totals.donation),
    figure(t("kindRefund"), balance.totals.refund),
    figure(t("invoiceTotal"), balance.totals.invoices),
    figure(t("closingBalance"), balance.closing)
  ].join("")}</table>` : `<p>${t("noBalance")}</p>`;

  const invoices = section("invoices", summary.invoices, () => summary.invoices.map(invoice => `<h3>${day(invoice.date)} · ${escape(invoice.supplier)}${notCounted(invoice.counted)}</h3><table>${head(["itemNumberColumn", "id"], ["title"], ["price", "number"])}<tbody>${
    invoice.items.map(item => row([cell(escape(item.catalogId), "id"), cell(escape(item.title)), cell(money(item.price), "number")])).join("")
  }${row([cell(""), cell(t("shipping")), cell(money(invoice.shipping), "number")])}${row([cell(""), cell(`<strong>${t("total")}</strong>`), cell(`<strong>${money(invoice.total)}</strong>`, "number")])}</tbody></table>`).join(""));
  const entries = section("moneyEntries", summary.money, () => `<table>${head(["date", "date"], ["moneyKind"], ["amount", "number"])}<tbody>${
    summary.money.map(entry => row([cell(day(entry.date), "date"), cell(`${t(kindKeys[entry.kind])}${notCounted(entry.counted)}`), cell(money(entry.amount), "number")])).join("")
  }</tbody></table>`);
  const donated = section("donations", summary.donated, () => `<table>${head(["date", "date"], ["itemNumberColumn", "id"], ["title"])}<tbody>${
    summary.donated.map(entry => row([cell(day(entry.date), "date"), cell(escape(entry.catalogId), "id"), cell(escape(entry.title))])).join("")
  }</tbody></table>`);
  const retired = section("retiredMedia", summary.retired, () => `<table>${head(["date", "date"], ["itemNumberColumn", "id"], ["title"], ["reason"])}<tbody>${
    summary.retired.map(entry => row([cell(day(entry.date), "date"), cell(escape(entry.catalogId), "id"), cell(escape(entry.title)), cell(t(reasonKeys[entry.reason]))])).join("")
  }</tbody></table>`);

  const title = escape(translate(language, "summaryTitle", { year: String(summary.year) }));
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>${title}</title><style>${style}</style></head><body><h1>${title}</h1>${balances}${invoices}${entries}${donated}${retired}</body></html>`;
}
