import { useRef, useState, type FormEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Dialog } from "@base-ui/react/dialog";
import { Tag, X } from "lucide-react";
import type { Book, DesktopLibraryApi } from "./api";
import { translate, type Language, type MessageKey } from "./i18n";
import { defaultSheets, inventoryNumber, isStart, labelKinds, pageCount, planLabels, positionsOn, rowAndColumn, sheetById, sheets, type LabelKind, type SkipReason } from "./labels";
import { errorMessage } from "./validation";

const kindNames: Record<LabelKind, MessageKey> = { spine: "labelSpine", barcode: "labelBarcode" };
const reasons: [SkipReason, MessageKey][] = [["noCallNumber", "labelNoCallNumber"], ["tooLong", "labelTooLong"], ["tooLongEverywhere", "labelTooLongEverywhere"], ["characters", "labelCharacters"]];
const sheetKeys: Record<LabelKind, string> = { spine: "labelSheetSpine", barcode: "labelSheetBarcode" };
// Kept in the renderer profile like the theme. Unknown values are ignored.
const storedKind = () => labelKinds.find(kind => kind === localStorage.getItem("labelKind")) ?? "spine";
const storedSheet = (kind: LabelKind) => sheetById(localStorage.getItem(sheetKeys[kind]) ?? "")?.id ?? defaultSheets[kind];

type Props = { api: DesktopLibraryApi; books: Book[]; language: Language; container: RefObject<HTMLDivElement | null>; finalFocus: RefObject<HTMLElement | null>; onClose: () => void };

/** Chooses kind, sheet and first free label, names the copies that get none and opens the PDF. */
export default function LabelDialog({ api, books, language, container, finalFocus, onClose }: Props) {
  const t = (key: MessageKey, values?: Record<string, string>) => translate(language, key, values);
  const [kind, setKind] = useState(storedKind);
  const [chosenSheets, setSheets] = useState(() => ({ spine: storedSheet("spine"), barcode: storedSheet("barcode") }));
  // Start and outlines begin anew: a forgotten value would leave gaps or print boxes on labels.
  const [entered, setEntered] = useState("1");
  const [outlines, setOutlines] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLSelectElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const sheet = sheetById(chosenSheets[kind])!;
  const start = /^\d+$/.test(entered) ? Number(entered) : NaN;
  const valid = isStart(sheet, start);
  const { labels, skipped } = planLabels(books, kind, sheet);
  const pages = valid ? pageCount(sheet, start, labels.length) : 0;
  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid || !labels.length) return;
    setBusy(true); setError(null);
    try {
      await api.openLabels({ itemIds: books.map(book => book.id), kind, sheet: sheet.id, start, outlines });
      localStorage.setItem("labelKind", kind);
      localStorage.setItem(sheetKeys[kind], sheet.id);
      onClose();
    } catch (e) {
      // For every failure to make or open the file: there is no copy that staff could save instead.
      const key = errorMessage(e, "labelsFailed");
      flushSync(() => { setError(key === "errorNotFound" || key === "errorRetired" ? key : "labelsFailed"); setBusy(false); });
      // Disabling the button while busy dropped the focus.
      confirmButton.current?.focus();
    }
  }
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <Dialog.Portal container={container}>
      <Dialog.Backdrop className="fixed inset-0 z-10 bg-[var(--backdrop)]" />
      <Dialog.Viewport className="fixed inset-0 z-10 grid place-items-center overflow-y-auto p-5">
        <Dialog.Popup initialFocus={first} finalFocus={finalFocus} className="dialog label-dialog">
          <div className="dialog-heading"><div className="dialog-icon"><Tag size={20}/></div><Dialog.Close aria-label={t("closeDialog")} className="close"><X size={18}/></Dialog.Close></div>
          <Dialog.Title>{t("labelTitle")}</Dialog.Title><Dialog.Description>{t("labelPrintHint")}</Dialog.Description>
          <form noValidate onSubmit={confirm}>
            <div className="label-fields">
              <label className="field">{t("labelKind")}<select ref={first} value={kind} onChange={event => { setError(null); setKind(event.target.value as LabelKind); }}>{labelKinds.map(value => <option key={value} value={value}>{t(kindNames[value])}</option>)}</select></label>
              <label className="field">{t("labelSheet")}<select value={sheet.id} onChange={event => { setError(null); setSheets(current => ({ ...current, [kind]: event.target.value })); }}>{sheets.map(value => <option key={value.id} value={value.id}>HERMA {value.id} ({language === "de" ? value.size.replaceAll(".", ",") : value.size} mm, {positionsOn(value)})</option>)}</select></label>
            </div>
            <div className="label-start">
              <label className="field">{t("labelStart")}<input type="number" inputMode="numeric" min={1} max={positionsOn(sheet)} value={entered} aria-invalid={!valid} aria-describedby="label-position" onChange={event => { setError(null); setEntered(event.target.value); }}/></label>
              <p id="label-position">{valid ? t("labelPosition", Object.fromEntries(Object.entries(rowAndColumn(sheet, start)).map(([key, value]) => [key, String(value)]))) : t("labelStartRange", { count: String(positionsOn(sheet)) })}</p>
            </div>
            <label className="check-filter"><input type="checkbox" checked={outlines} onChange={event => setOutlines(event.target.checked)}/>{t("labelOutlines")}</label>
            <p className="label-count" role="status">{!valid ? "" : labels.length === 0 ? t("labelNone") : labels.length === 1 ? t("labelCountOne") : t(pages === 1 ? "labelCountOneSheet" : "labelCountMany", { count: String(labels.length), pages: String(pages) })}</p>
            {reasons.map(([reason, heading]) => {
              const named = skipped.filter(entry => entry.reason === reason);
              if (!named.length) return null;
              return <div key={reason} className="label-skipped">
                <p id={`label-${reason}`}>{t(heading)}</p>
                {/* Reachable by keyboard, so that a long list can be scrolled. */}
                <ul className="retire-list" tabIndex={0} aria-labelledby={`label-${reason}`}>{named.map(({ copy }) => <li key={copy.id}>{inventoryNumber(copy)} · {copy.title}</li>)}</ul>
              </div>;
            })}
            {error && <p role="alert">{t(error)}</p>}
            <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>{t("cancel")}</button><button ref={confirmButton} className="primary" disabled={busy || !valid || !labels.length}>{t("labelOpen")}</button></div>
          </form>
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  </Dialog.Root>;
}
