import { useState } from "react";
import type { ParityApi } from "../api";
import { catalogStatuses, catalogTypes, type Catalog, type CatalogStatus, type CatalogType } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { useUnsaved } from "../unsaved";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

type Draft = Omit<Catalog, "cover">;
const blankCatalog = (): Draft => ({ title: "", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" });
const textFields = ["title", "author", "isbn", "publisher", "year", "genre", "language", "location", "description"] as const;

/** Adds a catalog item (`itemId` "new") or edits an existing one. */
export default function CatalogEditor({ api, language, itemId, retired, onClose, onChanged }: { api: ParityApi; language: Language; itemId: string; /** A retired copy keeps its status. */ retired: boolean; onClose: () => void; onChanged: () => void }) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const [edit, setEdit] = useState<Draft | null>(() => itemId === "new" ? blankCatalog() : null);
  const [mayKeepBorrowed, setMayKeepBorrowed] = useState(false);
  const [loaded, setLoaded] = useState<Draft | null>(edit);
  useUnsaved(edit, loaded);
  // A new item needs no load, so nothing can overwrite what is being typed.
  useLoaded(api, async source => itemId === "new" ? undefined : (await source.listCatalog()).find(entry => entry.id === itemId), item => {
    if (!item) return;
    // The form does not change the cover, and saving without one keeps it.
    const { cover, ...draft } = item;
    setEdit(draft);
    setLoaded(draft);
    setMayKeepBorrowed(item.status === "borrowed");
  }, status.setError);
  return <Screen language={language} status={status}>
    <section className="parity-panel">
      {edit && <form className="parity-form" onSubmit={e => { e.preventDefault(); void status.run(async () => { await api.saveCatalog(edit); onChanged(); onClose(); }); }}>
        <h2>{t(edit.id ? "edit" : "add")}</h2>
        <div className="parity-grid">
          {textFields.map(key => <label key={key}>{key === "isbn" ? "ISBN" : t(key)}<input required={key === "title"} type={key === "year" ? "number" : "text"} value={edit[key]} onChange={e => setEdit({ ...edit, [key]: e.target.value })}/></label>)}
          <label>{t("type")}<select value={edit.type} onChange={e => setEdit({ ...edit, type: e.target.value as CatalogType })}>{catalogTypes.map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label>
          <label>{t("status")}{retired ? <input readOnly value={t("retired")}/> : <select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value as CatalogStatus })}>{catalogStatuses.filter(v => v !== "borrowed" || mayKeepBorrowed).map(v => <option key={v} value={v}>{t(v)}</option>)}</select>}</label>
        </div>
        <div className="parity-actions"><button type="button" onClick={onClose}>{t("cancel")}</button><button disabled={status.busy}>{t("save")}</button></div>
      </form>}
    </section>
  </Screen>;
}
