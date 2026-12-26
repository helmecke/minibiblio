import { useState, type FormEvent } from "react";
import { FIRST_RECORD_DATE, type Donation } from "../../acquisitions";
import { localDate } from "../../domain";
import { translate, type MessageKey } from "../../i18n";
import { useUnsaved } from "../../unsaved";
import CopyLines, { type LineDraft } from "./CopyLines";
import type { SectionProps } from "./section";

/** `itemId` is set while one record is changed; otherwise the lines name the donated copies. */
type Draft = { itemId?: string; date: string; donor: string; lines: LineDraft[] };

/** The donated-media records and their form. */
export default function Donations({ api, books, overview, language, status, act }: SectionProps) {
  const t = (key: MessageKey) => translate(language, key);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [initial, setInitial] = useState<Draft | null>(null);
  useUnsaved(draft, initial);
  const start = (value: Draft) => { setInitial(value); setDraft(value); };
  const today = localDate(new Date());
  function save(event: FormEvent, { itemId, date, donor, lines }: Draft) {
    event.preventDefault();
    void act(async () => {
      if (itemId) await api.updateDonation({ itemId, date, donor });
      else await api.addDonations({ date, donor, items: lines.map(line => "itemId" in line ? { itemId: line.itemId } : { copy: line.copy }) });
      setDraft(null);
    });
  }
  const remove = (entry: Donation) => { if (window.confirm(t("confirmRemoveDonation"))) void act(async () => { await api.removeDonation(entry.itemId); setDraft(null); }); };
  const changed = overview.donations.find(entry => entry.itemId === draft?.itemId);
  return <>
    {draft && <section className="parity-panel" aria-labelledby="donation-form-title">
      <h2 id="donation-form-title">{changed ? `${t("editDonation")}: ${changed.catalogId} · ${changed.title}` : t("newDonation")}</h2>
      <form noValidate onSubmit={event => save(event, draft)}>
        <div className="parity-grid">
          <label>{t("donationDate")}<input type="date" min={FIRST_RECORD_DATE} max={today} value={draft.date} onChange={event => setDraft({ ...draft, date: event.target.value })}/></label>
          <label>{t("donor")}<input maxLength={255} value={draft.donor} onChange={event => setDraft({ ...draft, donor: event.target.value })}/></label>
        </div>
        {!draft.itemId && <CopyLines books={books} language={language} lines={draft.lines} onChange={update => setDraft(current => current && { ...current, lines: update(current.lines) })}/>}
        <div className="parity-actions"><button type="button" onClick={() => setDraft(null)}>{t("cancel")}</button><button disabled={status.busy}>{t("save")}</button></div>
      </form>
    </section>}
    <section className="parity-panel" aria-labelledby="donations-title">
      <div className="parity-toolbar"><h2 id="donations-title">{t("donations")}</h2><button type="button" onClick={() => start({ date: today, donor: "", lines: [] })}>{t("newDonation")}</button></div>
      <div className="parity-table"><table aria-labelledby="donations-title">
        <thead><tr><th>{t("donationDate")}</th><th>{t("itemNumberColumn")}</th><th>{t("title")}</th><th>{t("donorColumn")}</th><th><span className="sr-only">{t("actions")}</span></th></tr></thead>
        <tbody>{overview.donations.map(entry => <tr key={entry.itemId}>
          <td>{entry.date}{entry.locked && <small>{t("locked")}</small>}</td><td>{entry.catalogId}</td><td>{entry.title}</td><td>{entry.donor}</td>
          <td><button type="button" disabled={entry.locked} onClick={() => start({ itemId: entry.itemId, date: entry.date, donor: entry.donor, lines: [] })}>{t("edit")}</button> <button type="button" disabled={entry.locked} onClick={() => remove(entry)}>{t("remove")}</button></td>
        </tr>)}</tbody>
      </table></div>
      {overview.donations.length === 0 && <p>{t("noEntries")}</p>}
    </section>
  </>;
}
