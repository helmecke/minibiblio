import { useState, type FormEvent, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Archive, X } from "lucide-react";
import type { AcquisitionsBridge, Book } from "./api";
import { FIRST_RECORD_DATE, retirementReasons, type RetirementReason } from "./acquisitions";
import { localDate } from "./domain";
import { translate, type Language, type MessageKey } from "./i18n";
import { errorMessage } from "./validation";

export const reasonKeys: Record<RetirementReason, MessageKey> = { worn_out: "reasonWornOut", outdated: "reasonOutdated", lost: "lost", sold: "reasonSold", given_away: "reasonGivenAway", other: "other" };

type Props = { api: AcquisitionsBridge; books: Book[]; language: Language; container: RefObject<HTMLDivElement | null>; finalFocus: RefObject<HTMLElement | null>; onClose: () => void; onRetired: () => Promise<void> };

/** Lists the copies to retire and asks for date, reason and note. Built like the checkout dialog. */
export default function RetireDialog({ api, books, language, container, finalFocus, onClose, onRetired }: Props) {
  const t = (key: MessageKey) => translate(language, key);
  const today = localDate(new Date());
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState<RetirementReason | "">("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!reason) return;
    setBusy(true); setError(null);
    try {
      await api.retire({ itemIds: books.map(book => book.id), date, reason, note });
      await onRetired();
    } catch (e) { setError(errorMessage(e, "failed")); setBusy(false); }
  }
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal container={container}>
      <Dialog.Backdrop className="fixed inset-0 z-10 bg-[#11111999]" />
      <Dialog.Viewport className="fixed inset-0 z-10 grid place-items-center overflow-y-auto p-5">
        <Dialog.Popup finalFocus={finalFocus} className="dialog">
          <div className="dialog-heading"><div className="dialog-icon"><Archive size={20}/></div><Dialog.Close aria-label={t("closeDialog")} className="close"><X size={18}/></Dialog.Close></div>
          <Dialog.Title>{t("retireTitle")}</Dialog.Title><Dialog.Description>{t("retireDescription")}</Dialog.Description>
          <form noValidate onSubmit={confirm}>
            <ul className="retire-list">{books.map(book => <li key={book.id}>{book.catalogId ?? book.id} · {book.title}</li>)}</ul>
            <label className="field">{t("retiredOn")}<input type="date" min={FIRST_RECORD_DATE} max={today} value={date} onChange={event => setDate(event.target.value)}/></label>
            <label className="field">{t("reason")}<select value={reason} onChange={event => setReason(event.target.value as RetirementReason | "")}><option value="">{t("select")}</option>{retirementReasons.map(value => <option key={value} value={value}>{t(reasonKeys[value])}</option>)}</select></label>
            <label className="field">{t("note")}<textarea maxLength={10000} value={note} onChange={event => setNote(event.target.value)}/></label>
            {error && <p role="alert">{t(error)}</p>}
            <div className="dialog-actions"><button type="button" className="secondary" onClick={onClose}>{t("cancel")}</button><button className="primary" disabled={busy || !reason || !books.length}>{t("confirmRetire")}</button></div>
          </form>
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  </Dialog.Root>;
}
