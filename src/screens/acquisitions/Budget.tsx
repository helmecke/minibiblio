import { useState, type FormEvent } from "react";
import { amountText, FIRST_RECORD_DATE, formatAmount, moneyKinds, parseAmount, type MoneyEntry, type MoneyKind } from "../../acquisitions";
import { localDate } from "../../domain";
import { translate, type MessageKey } from "../../i18n";
import { kindKeys } from "../../validation";
import { useUnsaved } from "../../unsaved";
import type { SectionProps } from "./section";

type Draft = { id?: string; kind: MoneyKind; date: string; amount: string; donor: string; note: string };

/** Balance, totals per kind and the money entries. */
export default function Budget({ api, overview, language, status, act }: SectionProps) {
  const t = (key: MessageKey) => translate(language, key);
  const money = (cents: number) => formatAmount(cents, language);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [initial, setInitial] = useState<Draft | null>(null);
  useUnsaved(draft, initial);
  const start = (value: Draft) => { setInitial(value); setDraft(value); };
  const opening = overview.money.find(entry => entry.kind === "opening");
  const today = localDate(new Date());
  const open = (entry?: MoneyEntry) => start(entry ? { id: entry.id, kind: entry.kind, date: entry.date, amount: amountText(entry.amount, language), donor: entry.donor, note: entry.note } : { kind: "funding", date: today, amount: "", donor: "", note: "" });
  function save(event: FormEvent, current: Draft) {
    event.preventDefault();
    const amount = parseAmount(current.amount);
    if (amount === null || (current.kind !== "opening" && amount <= 0)) { status.setError("errorAmount"); return; }
    void act(async () => { await api.saveMoney({ ...current, amount }); setDraft(null); });
  }
  const remove = (entry: MoneyEntry) => { if (window.confirm(t("confirmDelete"))) void act(async () => { await api.deleteMoney(entry.id); setDraft(null); }); };
  return <>
    <section className="parity-panel" aria-labelledby="budget-title">
      <h2 id="budget-title">{t("budget")}</h2>
      {overview.reopenableYear !== null && <p>{t("errorOpeningLocked")}</p>}
      <dl className="totals">
        <dt>{t("kindOpening")}</dt><dd>{opening ? `${money(opening.amount)} (${opening.date})` : t("noOpening")}</dd>
        <dt>{t("kindFunding")}</dt><dd>{money(overview.totals.funding)}</dd>
        <dt>{t("kindDonation")}</dt><dd>{money(overview.totals.donation)}</dd>
        <dt>{t("kindRefund")}</dt><dd>{money(overview.totals.refund)}</dd>
        <dt>{t("invoiceTotal")}</dt><dd>{money(overview.totals.invoices)}</dd>
        <dt className="balance">{t("balance")}</dt><dd className="balance">{money(overview.balance)}</dd>
      </dl>
    </section>
    <section className="parity-panel" aria-labelledby="money-title">
      <div className="parity-toolbar"><h2 id="money-title">{t("moneyEntries")}</h2><button type="button" onClick={() => open()}>{t("add")}</button></div>
      {draft && <form className="parity-form" noValidate onSubmit={event => save(event, draft)}>
        <div className="parity-grid">
          <label>{t("moneyKind")}<select value={draft.kind} onChange={event => setDraft({ ...draft, kind: event.target.value as MoneyKind })}>{moneyKinds.map(kind => <option key={kind} value={kind} disabled={kind === "opening" && overview.reopenableYear !== null}>{t(kindKeys[kind])}</option>)}</select></label>
          <label>{t("date")}<input type="date" min={FIRST_RECORD_DATE} max={today} value={draft.date} onChange={event => setDraft({ ...draft, date: event.target.value })}/></label>
          <label>{t("amount")}<input inputMode="decimal" value={draft.amount} onChange={event => setDraft({ ...draft, amount: event.target.value })}/></label>
          {draft.kind === "donation" && <label>{t("donor")}<input maxLength={255} value={draft.donor} onChange={event => setDraft({ ...draft, donor: event.target.value })}/></label>}
          <label>{t("note")}<textarea maxLength={10000} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })}/></label>
        </div>
        <div className="parity-actions"><button type="button" onClick={() => setDraft(null)}>{t("cancel")}</button><button disabled={status.busy}>{t("save")}</button></div>
      </form>}
      <div className="parity-table"><table aria-labelledby="money-title">
        <thead><tr><th>{t("date")}</th><th>{t("moneyKind")}</th><th>{t("amount")}</th><th>{t("donorColumn")}</th><th>{t("note")}</th><th><span className="sr-only">{t("actions")}</span></th></tr></thead>
        <tbody>{overview.money.map(entry => <tr key={entry.id}>
          <td>{entry.date}{!entry.counted && <small>{t("notCounted")}</small>}{entry.locked && <small>{t("locked")}</small>}</td><td>{t(kindKeys[entry.kind])}</td><td>{money(entry.amount)}</td><td>{entry.donor}</td><td>{entry.note}</td>
          <td><button type="button" disabled={entry.locked} onClick={() => open(entry)}>{t("edit")}</button> <button type="button" disabled={entry.locked} onClick={() => remove(entry)}>{t("remove")}</button></td>
        </tr>)}</tbody>
      </table></div>
      {overview.money.length === 0 && <p>{t("noEntries")}</p>}
    </section>
  </>;
}
