import { useState } from "react";
import { Search } from "lucide-react";
import type { ParityApi } from "../api";
import { patronStatuses, type Patron, type PatronStatus } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { useUnsaved } from "../unsaved";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

const blankPatron = (): Patron => ({ first_name: "", last_name: "", email: "", phone: "", address: "", birthdate: "", status: "active" });
const fields = ["first_name", "last_name", "email", "phone", "address", "birthdate"] as const;

export default function Patrons({ api, language }: { api: ParityApi; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const [patrons, setPatrons] = useState<Patron[]>([]);
  const [edit, setEdit] = useState<Patron | null>(null);
  const [query, setQuery] = useState("");
  /** Counts openings, so that every one mounts a new form and focuses its first field. */
  const [opened, setOpened] = useState(0);
  const [initial, setInitial] = useState<Patron | null>(null);
  useUnsaved(edit, initial);
  useLoaded(api, source => source.listPatrons(), setPatrons, status.setError);
  const term = query.trim().toLocaleLowerCase();
  const found = patrons.filter(p => `${p.first_name} ${p.last_name} ${p.email} ${p.membership_id ?? ""}`.toLocaleLowerCase().includes(term));
  const open = (patron: Patron | null) => { status.setError(null); setEdit(patron); setInitial(patron); setOpened(count => count + 1); };
  return <Screen language={language} status={status}>
    <section className="parity-panel">
      <div className="parity-toolbar"><label className="search"><Search size={18} aria-hidden="true"/><span className="sr-only">{t("search")}</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder={t("patronSearchPlaceholder")}/></label><button onClick={() => open(blankPatron())}>{t("add")}</button></div>
      {edit && <form key={opened} className="parity-form" onSubmit={e => { e.preventDefault(); void status.run(async () => { await api.savePatron(edit); setEdit(null); setPatrons(await api.listPatrons()); status.setNotice("saved"); }); }}>
        <h2>{t(edit.id ? "edit" : "add")}</h2>
        <div className="parity-grid">
          {fields.map(key => <label key={key}>{t(key)}<input autoFocus={key === fields[0]} required={key === "first_name" || key === "last_name"} type={key === "email" ? "email" : key === "birthdate" ? "date" : "text"} value={edit[key]} onChange={e => setEdit({ ...edit, [key]: e.target.value })}/></label>)}
          <label>{t("status")}<select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value as PatronStatus })}>{patronStatuses.map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label>
        </div>
        <div className="parity-actions"><button type="button" onClick={() => open(null)}>{t("cancel")}</button><button disabled={status.busy}>{t("save")}</button></div>
      </form>}
      <div className="parity-table"><table>
        <thead><tr><th>{t("first_name")}</th><th>{t("last_name")}</th><th>{t("email")}</th><th>{t("status")}</th><th>{t("details")}</th></tr></thead>
        <tbody>{found.map(p => <tr key={p.id}><td>{p.first_name}</td><td>{p.last_name}<small>{p.membership_id}</small></td><td>{p.email}</td><td>{t(p.status)}</td><td><button onClick={() => open({ ...p })}>{t("edit")}</button> <button disabled={status.busy || !p.id} onClick={() => { if (p.id && window.confirm(t("confirmDelete"))) void status.run(async () => { await api.deletePatron(p.id!); setPatrons(await api.listPatrons()); }); }}>{t("remove")}</button></td></tr>)}</tbody>
      </table></div>
      {found.length === 0 && <p>{t("noEntries")}</p>}
    </section>
  </Screen>;
}
