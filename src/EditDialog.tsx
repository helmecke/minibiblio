import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Pencil, X } from "lucide-react";
import type { Book, ParityBridge } from "./api";
import { valuesInUse } from "./cataloguing";
import { catalogTypes } from "./domain";
import { clearable, editFields, editMaxLength, enteredValue, reviewEdit, storedValue, type EditChanges, type EditField, type EditValue } from "./edit-several";
import { translate, type Language, type MessageKey } from "./i18n";
import { ignoreRepeat } from "./LoanRow";
import { errorMessage } from "./validation";

const labels = { category: "genre", location: "location", minAge: "min_age", series: "series", type: "type" } as const;
type Choice = "keep" | "set" | "clear";
type Draft = Record<EditField, { choice: Choice; value: string }>;
const untouched = () => Object.fromEntries(editFields.map(field => [field, { choice: "keep", value: "" }])) as Draft;

type Props = {
  api: ParityBridge;
  /** The selected copies as the library has them now. */
  books: Book[];
  /** The media the list shows behind the dialog. */
  displayed: ReadonlySet<Book>;
  /** The current collection, whose values are suggested. */
  collection: Book[];
  language: Language;
  container: RefObject<HTMLDivElement | null>;
  finalFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** The change is stored; this many copies differed. Never rejects. */
  onSaved: (count: number) => Promise<void>;
  /** Loads the media anew, after a change that the library refused. */
  onRefused: () => Promise<void>;
};

/** Sets or clears details of all selected copies: first what to change, then what that replaces. Nothing is undoable. */
export default function EditDialog({ api, books, displayed, collection, language, container, finalFocus, onClose, onSaved, onRefused }: Props) {
  const t = (key: MessageKey) => translate(language, key);
  const count = (one: MessageKey, many: MessageKey, number: number, values: Record<string, string> = {}) => translate(language, number === 1 ? one : many, { count: String(number), ...values });
  const [draft, setDraft] = useState(untouched);
  const [reviewing, setReviewing] = useState(false);
  const [errors, setErrors] = useState<MessageKey[]>([]);
  const [busy, setBusy] = useState(false);
  /** Also between a click and the render that disables the button. */
  const saving = useRef(false);
  const first = useRef<HTMLSelectElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const id = useId();
  // Never on the confirming button: a held or second Enter must not save what was not read.
  useEffect(() => { (reviewing ? summary : first).current?.focus(); }, [reviewing, errors]);
  const chosen = editFields.filter(field => draft[field].choice !== "keep");
  const changes: EditChanges = {};
  let invalid = false;
  for (const field of chosen) {
    const value = draft[field].choice === "clear" ? null : enteredValue(field, draft[field].value);
    if (value === undefined) invalid = true;
    else changes[field] = value;
  }
  const ready = chosen.length > 0 && !invalid;
  const { changing, replaced } = reviewEdit(books, changes);
  const hidden = changing.filter(book => !displayed.has(book)).length;
  const change = (field: EditField, values: Partial<Draft[EditField]>) => setDraft(current => ({ ...current, [field]: { ...current[field], ...values } }));
  function review(event: FormEvent) {
    event.preventDefault();
    if (ready) setReviewing(true);
  }
  async function confirm() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true); setErrors([]);
    let number: number;
    try {
      // With the values just shown, so that the library refuses a review that is out of date.
      number = await api.editMany(books.map(book => ({ id: book.id, before: Object.fromEntries(chosen.map(field => [field, storedValue(book[field])])) })), changes);
    } catch (error) {
      const key = errorMessage(error, "failed");
      const refused = key === "editRefused" || key === "errorNotFound" || key === "errorRetired";
      const reloaded = !refused || await onRefused().then(() => true, () => false);
      setErrors([refused ? "editRefused" : key, ...(reloaded ? [] : ["loadFailed" as const])]);
      saving.current = false;
      setBusy(false);
      return;
    }
    await onSaved(number);
  }
  /** A stored or new value as the review shows it; spaces around one are made visible by quotes. */
  function shown(field: EditField, value: EditValue) {
    if (value === null) return <em className="edit-none">{t("editNone")}</em>;
    const text = field === "type" ? translate(language, value as MessageKey) : value;
    return <span className="edit-value">{text === text.trim() ? text : language === "de" ? `„${text}“` : `“${text}”`}</span>;
  }
  return <Dialog.Root open disablePointerDismissal onOpenChange={open => { if (!open && !saving.current) onClose(); }}>
    <Dialog.Portal container={container}>
      <Dialog.Backdrop className="fixed inset-0 z-10 bg-[var(--backdrop)]" />
      <Dialog.Viewport className="fixed inset-0 z-10 grid place-items-center overflow-y-auto p-5">
        <Dialog.Popup initialFocus={first} finalFocus={finalFocus} className="dialog edit-dialog">
          <div className="dialog-heading"><div className="dialog-icon"><Pencil size={20}/></div><Dialog.Close aria-label={t("closeDialog")} className="close" disabled={busy}><X size={18}/></Dialog.Close></div>
          <Dialog.Title>{t("editTitle")}</Dialog.Title><Dialog.Description>{translate(language, "selectedCount", { count: String(books.length) })}</Dialog.Description>
          {!reviewing ? <form noValidate onSubmit={review}>
            {editFields.map((field, index) => {
              const { choice, value } = draft[field], name = `${t(labels[field])}: ${t("editSet")}`;
              const suggestions = field === "category" || field === "location" || field === "series" ? valuesInUse(collection.map(book => book[field] ?? ""), language) : undefined;
              return <div className="edit-row" key={field}>
                <label htmlFor={`${id}${field}`}>{t(labels[field])}</label>
                <select id={`${id}${field}`} ref={index ? undefined : first} value={choice} onChange={event => change(field, { choice: event.target.value as Choice })}>
                  <option value="keep">{t("editKeep")}</option>
                  <option value="set">{t("editSet")}</option>
                  {clearable(field) && <option value="clear">{t("editClear")}</option>}
                </select>
                {choice === "set" && (field === "type" ? <select aria-label={name} value={value} onChange={event => change(field, { value: event.target.value })}>
                  <option value="">{t("select")}</option>
                  {catalogTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}
                </select> : <input aria-label={name} value={value} onChange={event => change(field, { value: event.target.value })}
                  {...(field === "minAge" ? { type: "number", min: 0, max: 99 } : { type: "text", maxLength: editMaxLength[field], list: `${id}${field}list` })}/>)}
                {choice === "set" && suggestions && <datalist id={`${id}${field}list`}>{suggestions.map(entry => <option key={entry} value={entry}/>)}</datalist>}
              </div>;
            })}
            <div className="dialog-actions"><button type="button" className="secondary" onClick={onClose}>{t("cancel")}</button><button className="primary" disabled={!ready}>{t("editContinue")}</button></div>
          </form> : <>
            <div ref={summary} tabIndex={-1} className="edit-summary">
              {changing.length ? <p>{count("editChangedOne", "editChangedMany", changing.length, { changed: String(changing.length), selected: String(books.length) })}</p> : <p>{t("editNothing")}</p>}
              {hidden > 0 && <p><strong>{count("editHiddenOne", "editHiddenMany", hidden)}</strong></p>}
              <p>{t("editFinal")}</p>
            </div>
            <dl className="edit-changes">
              {chosen.map(field => {
                const values = replaced.get(field) ?? [];
                return <div key={field}>
                  <dt>{t(labels[field])}</dt>
                  <dd>{changes[field] === null ? <strong>{t("editCleared")}</strong> : <>{t("editSet")} <strong>{shown(field, changes[field]!)}</strong></>}</dd>
                  {values.length > 0 && <dd>
                    <span id={`${id}${field}was`}>{t("editReplaces")}</span>
                    <ul className="retire-list" tabIndex={0} aria-labelledby={`${id}${field}was`}>{values.map(entry => <li key={entry.value ?? ""}>{shown(field, entry.value)} <span className="muted">{entry.count}×</span></li>)}</ul>
                  </dd>}
                </div>;
              })}
            </dl>
            {errors.map(error => <p key={error} role="alert">{t(error)}</p>)}
            <div className="dialog-actions">
              <button type="button" className="secondary" disabled={busy} onClick={onClose}>{t("cancel")}</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => { setErrors([]); setReviewing(false); }}>{t("editBack")}</button>
              {/* The second click of a double click on Continue may meet this button. */}
              <button type="button" className="primary" disabled={busy || !changing.length} onKeyDown={ignoreRepeat} onClick={event => { if (event.detail <= 1) void confirm(); }}>{count("editConfirmOne", "editConfirmMany", changing.length)}</button>
            </div>
          </>}
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  </Dialog.Root>;
}
