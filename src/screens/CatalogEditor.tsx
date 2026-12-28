import { useEffect, useId, useRef, useState } from "react";
import type { Book, ParityApi } from "../api";
import { copyDraft, valuesInUse } from "../cataloguing";
import { itemCover } from "../Cover";
import { catalogStatuses, catalogTypes, type CatalogInput, type CatalogStatus, type CatalogType, type CoverInfo } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { detailFields, type DetailField } from "../isbn-lookup";
import { coverFromFile } from "../picture";
import { spineColor } from "../spine";
import { useUnsaved } from "../unsaved";
import { CoverPreview, IsbnField, Offer, previewAddress, useLookup } from "./LookupField";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

/** A new medium is preset to the language of the interface when its form opens. */
const blankCatalog = (language: Language): CatalogInput => ({ title: "", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: language === "de" ? "German" : "English", location: "", type: "book", status: "available", call_number: "", min_age: "", series: "", series_volume: "" });
const textFields = ["title", "author", "isbn", "publisher", "year", "genre", "language", "location", "call_number", "min_age", "series", "series_volume", "description"] as const;
/** As long as the library accepts. */
const maxLengths: Partial<Record<(typeof textFields)[number], number>> = { call_number: 50, series: 255, series_volume: 20 };
const offerable = (field: string): field is DetailField => (detailFields as readonly string[]).includes(field);

type Props = {
  api: ParityApi;
  language: Language;
  books: Book[];
  itemId: string;
  /** A new item is filled from this record, as another copy of it. */
  copyOf?: string;
  /** A retired copy keeps its status. */
  retired: boolean;
  onClose: () => void;
  /** Reloads the media after a save. */
  onChanged: () => Promise<void>;
  /** Opens the form of another copy of this record in place of this one. */
  onCopy: (id: string) => void;
  /** Another copy was saved and is in the list; its page shows the new inventory number. */
  onCopied: (id: string) => void;
};

/** Adds a catalog item (`itemId` "new") or edits an existing one. */
export default function CatalogEditor({ api, language, books, itemId, copyOf, retired, onClose, onChanged, onCopy, onCopied }: Props) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const blank = itemId === "new" && !copyOf;
  /** The record to load: the edited one, or the one another copy is filled from. */
  const recordId = copyOf ?? itemId;
  const [sourceNumber, setSourceNumber] = useState("");
  const [edit, setEdit] = useState<CatalogInput | null>(() => blank ? blankCatalog(language) : null);
  /** Why there is no form any more; said in its place, with the way back. */
  const [ended, setEnded] = useState<MessageKey>();
  const [mayKeepBorrowed, setMayKeepBorrowed] = useState(false);
  const [loaded, setLoaded] = useState<CatalogInput | null>(edit);
  /** The cover the loaded record has in the library. The draft holds only a change to it. */
  const [saved, setSaved] = useState<CoverInfo | undefined>();
  const [reading, setReading] = useState(false);
  /** The chosen file could not be read; said beside the file field, where staff are. */
  const [unusable, setUnusable] = useState(false);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => { alert.current?.scrollIntoView({ block: "nearest" }); }, [unusable]);
  /** Raised by every cover action of staff, so that only the newest one takes effect. */
  const coverAction = useRef(0);
  useUnsaved(edit, loaded);
  /** False once staff have left this form; a save that ends later must not move them. */
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  // A new item needs no load, so nothing can overwrite what is being typed.
  useLoaded(api, async source => blank ? undefined : (await source.listCatalog()).find(entry => entry.id === recordId), item => {
    if (blank) return;
    if (!item) {
      setEnded("recordGone");
      // The list still shows it.
      void onChanged();
      return;
    }
    // Saving without a cover keeps the current one, or for another copy takes the one of its source.
    const { cover, ...stored } = item;
    const draft = copyOf ? copyDraft(item) : stored;
    setEdit(draft);
    setLoaded(draft);
    setSaved(cover);
    setSourceNumber(item.catalog_id ?? "");
    setMayKeepBorrowed(draft.status === "borrowed");
  }, status.setError);
  const change = (values: Partial<CatalogInput>) => setEdit(current => current && { ...current, ...values });
  const hasCover = edit?.cover === undefined ? Boolean(saved) : edit.cover !== null;
  // A file being read counts as a cover, so that a lookup only offers its own.
  const lookup = useLookup(edit ?? blankCatalog(language), { hasCover: hasCover || reading, languagePreset: blank, fill: (values, taken) => {
    // A cover the lookup fills in by itself is no action of staff; it comes only while no file is being read.
    if (taken && values.cover) newCoverAction();
    change(values);
  } });
  const shown = edit?.cover ? previewAddress(edit.cover) : hasCover ? itemCover(recordId, saved) : undefined;
  /** Drops the file that is still being read, and what was said about the last one. */
  function newCoverAction() {
    setReading(false);
    setUnusable(false);
    return ++coverAction.current;
  }
  // What media of the current collection have already, offered while typing; any other text stays possible.
  const listId = useId();
  const inUse = books.filter(book => !book.retirement);
  const suggestions: Partial<Record<(typeof textFields)[number], string[]>> = {
    genre: valuesInUse(inUse.map(book => book.category), language),
    location: valuesInUse(inUse.map(book => book.location ?? ""), language),
    call_number: valuesInUse(inUse.map(book => book.callNumber ?? ""), language),
    series: valuesInUse(inUse.map(book => book.series ?? ""), language)
  };
  function removeCover() {
    newCoverAction();
    setEdit(current => {
      if (!current) return current;
      const { cover, ...rest } = current;
      // Without a saved cover there is nothing to remove, and the form is as it was before one was found.
      return saved ? { ...rest, cover: null } : rest;
    });
  }
  /** Asks first if filling the form from a record would drop more than the ISBN. A file being read is not in the draft yet. */
  function copyFromNotice(source: Book) {
    const besidesIsbn = (draft: CatalogInput | null) => JSON.stringify(draft && { ...draft, isbn: "" });
    if ((reading || besidesIsbn(edit) !== besidesIsbn(loaded)) && !window.confirm(translate(language, "replaceWithCopy", { number: source.catalogId ?? "" }))) return;
    onCopy(source.id);
  }
  async function chooseCover(input: HTMLInputElement) {
    const file = input.files?.[0];
    // Choosing the same file again counts too.
    input.value = "";
    if (!file) return;
    const own = newCoverAction();
    setReading(true);
    const image = await coverFromFile(file);
    if (own !== coverAction.current) return;
    setReading(false);
    if (image === null) setUnusable(true);
    else change({ cover: { source: "file", image } });
  }
  return <Screen language={language} status={status}>
    <section className="parity-panel">
      {ended && <div>
        <p className="parity-message" role="alert">{t(ended)}</p>
        <div className="parity-actions"><button type="button" autoFocus onClick={onClose}>{t("backTo")} {t("catalog")}</button></div>
      </div>}
      {edit && <form className="parity-form" onSubmit={e => { e.preventDefault(); void status.run(async () => {
        const id = await api.saveCatalog(edit);
        if (!copyOf) {
          onChanged();
          if (open.current) onClose();
          return;
        }
        const listed = await onChanged().then(() => true, () => false);
        if (!open.current) return;
        if (listed) return onCopied(id);
        // It is stored: without the form it cannot be saved a second time.
        setEdit(null);
        setEnded("copyNotListed");
      }); }}>
        <h2>{copyOf ? translate(language, "anotherCopyOf", { number: sourceNumber }) : t(edit.id ? "edit" : "add")}</h2>
        <div className="parity-grid">
          {textFields.map(key => key === "isbn" ? <IsbnField key={key} language={language} value={edit.isbn} onChange={isbn => change({ isbn })} lookup={lookup} books={itemId === "new" ? books : undefined} onCopy={blank ? copyFromNotice : undefined}/> : <div key={key}>
            <label>{t(key)}<input autoFocus={key === "title" && Boolean(copyOf)} required={key === "title"} type={key === "year" || key === "min_age" ? "number" : "text"} {...(key === "min_age" && { min: 0, max: 99 })} maxLength={maxLengths[key]} value={edit[key]} list={suggestions[key] && `${listId}${key}`} onChange={e => { if (key === "language") lookup.touchLanguage(); change({ [key]: e.target.value }); }}/></label>
            {suggestions[key] && <datalist id={`${listId}${key}`}>{suggestions[key].map(value => <option key={value} value={value}/>)}</datalist>}
            {offerable(key) && <Offer language={language} field={key} current={edit[key]} lookup={lookup}/>}
          </div>)}
          <label>{t("type")}<select value={edit.type} onChange={e => change({ type: e.target.value as CatalogType })}>{catalogTypes.map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label>
          <label>{t("status")}{retired ? <input readOnly value={t("retired")}/> : <select value={edit.status} onChange={e => change({ status: e.target.value as CatalogStatus })}>{catalogStatuses.filter(v => v !== "borrowed" || mayKeepBorrowed).map(v => <option key={v} value={v}>{t(v)}</option>)}</select>}</label>
        </div>
        <fieldset>
          <legend>{t("cover")}</legend>
          <CoverPreview language={language} url={shown} color={spineColor(edit.genre)} notStored={(edit.cover ?? saved)?.source === "dnb"} onRemove={removeCover} lookup={lookup}/>
          <label>{t("chooseCover")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => void chooseCover(e.target)}/></label>
          {unusable && <p ref={alert} className="parity-message" role="alert">{t("coverUnusable")}</p>}
        </fieldset>
        <div className="parity-actions"><button type="button" onClick={onClose}>{t("cancel")}</button><button disabled={status.busy || reading}>{t("save")}</button></div>
      </form>}
    </section>
  </Screen>;
}
