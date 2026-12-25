import { useState, type FormEvent } from "react";
import { amountText, FIRST_RECORD_DATE, formatAmount, parseAmount, type Invoice, type LineInput } from "../../acquisitions";
import { localDate } from "../../domain";
import { translate, type MessageKey } from "../../i18n";
import { useUnsaved } from "../../unsaved";
import CopyLines, { type LineDraft } from "./CopyLines";
import InvoiceFiles from "./InvoiceFiles";
import type { SectionProps } from "./section";

type Draft = { id?: string; supplier: string; date: string; shipping: string; note: string; lines: LineDraft[]; held: string[] };

/** The invoice list, one open invoice and the invoice form. */
export default function Invoices(props: SectionProps) {
  const { api, books, overview, language, status, act } = props;
  const t = (key: MessageKey) => translate(language, key);
  const money = (cents: number) => formatAmount(cents, language);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [initial, setInitial] = useState<Draft | null>(null);
  useUnsaved(draft, initial);
  const start = (value: Draft) => { setInitial(value); setDraft(value); };
  const [openId, setOpenId] = useState<string | null>(null);
  const invoice = overview.invoices.find(entry => entry.id === openId);
  const today = localDate(new Date());
  const create = () => { setOpenId(null); start({ supplier: "", date: today, shipping: "0", note: "", lines: [], held: [] }); };
  const edit = (entry: Invoice) => start({ id: entry.id, supplier: entry.supplier, date: entry.date, shipping: amountText(entry.shipping, language), note: entry.note, held: entry.lines.map(line => line.itemId),
    lines: entry.lines.map(line => ({ key: line.itemId, itemId: line.itemId, label: `${line.catalogId} · ${line.title}`, price: amountText(line.price, language) })) });
  function save(event: FormEvent, current: Draft) {
    event.preventDefault();
    const amount = (text: string) => { const cents = parseAmount(text); return cents === null || cents < 0 ? null : cents; };
    const shipping = amount(current.shipping), prices = current.lines.map(line => amount(line.price));
    if (shipping === null || prices.includes(null)) { status.setError("errorPrice"); return; }
    const lines: LineInput[] = current.lines.map((line, index) => "itemId" in line ? { itemId: line.itemId, price: prices[index]! } : { copy: line.copy, price: prices[index]! });
    void act(async () => {
      setOpenId(await api.saveInvoice({ id: current.id, supplier: current.supplier, date: current.date, shipping, note: current.note, lines }));
      setDraft(null);
    });
  }
  const remove = (entry: Invoice) => { if (window.confirm(t("confirmDeleteInvoice"))) void act(async () => { await api.deleteInvoice(entry.id); setOpenId(null); }); };
  const total = draft ? [draft.shipping, ...draft.lines.map(line => line.price)].reduce((sum, text) => sum + (parseAmount(text) ?? 0), 0) : 0;
  return <>
    {draft ? <section className="parity-panel" aria-labelledby="invoice-form-title">
      <h2 id="invoice-form-title">{t(draft.id ? "editInvoice" : "newInvoice")}</h2>
      <form noValidate onSubmit={event => save(event, draft)}>
        <div className="parity-grid">
          <label>{t("supplier")}<input maxLength={255} value={draft.supplier} onChange={event => setDraft({ ...draft, supplier: event.target.value })}/></label>
          <label>{t("invoiceDate")}<input type="date" min={FIRST_RECORD_DATE} max={today} value={draft.date} onChange={event => setDraft({ ...draft, date: event.target.value })}/></label>
          <label>{t("shipping")}<input inputMode="decimal" value={draft.shipping} onChange={event => setDraft({ ...draft, shipping: event.target.value })}/></label>
          <label>{t("note")}<textarea maxLength={10000} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })}/></label>
        </div>
        <CopyLines books={books} language={language} lines={draft.lines} held={draft.held} priced onChange={update => setDraft(current => current && { ...current, lines: update(current.lines) })}/>
        <p>{t("total")}: <strong>{money(total)}</strong></p>
        <div className="parity-actions"><button type="button" onClick={() => setDraft(null)}>{t("cancel")}</button><button disabled={status.busy}>{t("saveInvoice")}</button></div>
      </form>
    </section> : invoice && <section className="parity-panel" aria-labelledby="invoice-title">
      <h2 id="invoice-title">{t("invoice")}: {invoice.supplier} · {invoice.date}</h2>
      {!invoice.counted && <p>{t("notCounted")}</p>}
      {invoice.locked && <p>{t("lockedNotice")}</p>}
      {invoice.note && <p>{invoice.note}</p>}
      <div className="parity-table"><table aria-labelledby="invoice-title">
        <thead><tr><th>{t("itemNumberColumn")}</th><th>{t("title")}</th><th>{t("price")}</th></tr></thead>
        <tbody>{invoice.lines.map(line => <tr key={line.itemId}><td>{line.catalogId}</td><td>{line.title}</td><td>{money(line.price)}</td></tr>)}</tbody>
      </table></div>
      <p>{t("shipping")}: {money(invoice.shipping)}<br/>{t("total")}: <strong>{money(invoice.total)}</strong></p>
      <InvoiceFiles {...props} invoice={invoice}/>
      <div className="parity-actions"><button type="button" onClick={() => setOpenId(null)}>{t("close")}</button><button type="button" disabled={invoice.locked} onClick={() => remove(invoice)}>{t("remove")}</button><button type="button" disabled={invoice.locked} onClick={() => edit(invoice)}>{t("edit")}</button></div>
    </section>}
    <section className="parity-panel" aria-labelledby="invoices-title">
      <div className="parity-toolbar"><h2 id="invoices-title">{t("invoices")}</h2><button type="button" onClick={create}>{t("newInvoice")}</button></div>
      <div className="parity-table"><table aria-labelledby="invoices-title">
        <thead><tr><th>{t("invoiceDate")}</th><th>{t("supplier")}</th><th>{t("copies")}</th><th>{t("total")}</th><th><span className="sr-only">{t("actions")}</span></th></tr></thead>
        <tbody>{overview.invoices.map(entry => <tr key={entry.id}>
          <td>{entry.date}{!entry.counted && <small>{t("notCounted")}</small>}{entry.locked && <small>{t("locked")}</small>}</td><td>{entry.supplier}</td><td>{entry.lines.length}</td><td>{money(entry.total)}</td>
          <td><button type="button" aria-label={`${entry.supplier} ${entry.date} ${t("view")}`} onClick={() => { setDraft(null); setOpenId(entry.id); }}>{t("open")}</button></td>
        </tr>)}</tbody>
      </table></div>
      {overview.invoices.length === 0 && <p>{t("noEntries")}</p>}
    </section>
  </>;
}
