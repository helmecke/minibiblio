import { useLayoutEffect, useState } from "react";
import { Search } from "lucide-react";
import type { Book, ParityApi } from "../api";
import { patronStatuses, type Patron, type PatronLoan, type PatronStatus } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { useUnsaved } from "../unsaved";
import type { LoanActions } from "../LoanRow";
import Lending, { noLending, type LendingDraft } from "./Lending";
import Person from "./Person";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

/** Held by the app, because a medium opened from a person page replaces Patrons on screen. */
export type People = { records: Patron[]; query: string; person: string | null; loans: PatronLoan[] | null; lending: LendingDraft };
/** No person page open, and nothing collected on one. */
export const noPerson = { person: null, loans: null, lending: noLending };
export const noPeople: People = { records: [], query: "", ...noPerson };

const blankPatron = (): Patron => ({ first_name: "", last_name: "", email: "", phone: "", address: "", birthdate: "", status: "active" });
const fields = ["first_name", "last_name", "email", "phone", "address", "birthdate"] as const;

export default function Patrons({ api, language, people, onPeople, books, revision, actions, onOpenPerson, onChanged, onLent }: {
  api: ParityApi; language: Language; people: People; onPeople: (change: Partial<People>) => void;
  books: Book[]; revision: number; actions: LoanActions; onOpenPerson: (id: string) => void;
  /** After a person was saved or deleted: borrowers and loans may read differently. */
  onChanged: () => void;
  onLent: () => Promise<void>;
}) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const { records: patrons, query } = people;
  const setPatrons = (records: Patron[]) => onPeople({ records });
  const [edit, setEdit] = useState<Patron | null>(null);
  /** Counts openings, so that every one mounts a new form and focuses its first field. */
  const [opened, setOpened] = useState(0);
  const [initial, setInitial] = useState<Patron | null>(null);
  useUnsaved(edit, initial);
  useLoaded(api, source => source.listPatrons(), setPatrons, status.setError);
  const term = query.trim().toLocaleLowerCase();
  const found = patrons.filter(p => `${p.first_name} ${p.last_name} ${p.email} ${p.membership_id ?? ""}`.toLocaleLowerCase().includes(term));
  const open = (patron: Patron | null) => { status.setError(null); status.setNotice(null); setEdit(patron); setInitial(patron); setOpened(count => count + 1); };
  const person = patrons.find(patron => patron.id === people.person);
  // "Saved" does not follow to another person or back to the list.
  useLayoutEffect(() => { status.setError(null); status.setNotice(null); }, [people.person]);
  // A form open above the list is dropped, as on leaving for another screen.
  const show = (id: string) => { setEdit(null); onOpenPerson(id); };
  async function remove(id: string, deleted?: () => void) {
    if (!window.confirm(t("confirmDelete"))) return;
    await status.run(async () => { await api.deletePatron(id); deleted?.(); setPatrons(await api.listPatrons()); onChanged(); });
  }
  if (person && !edit) return <>
    {status.error && <div className="notice" role="alert">{t(status.error)}</div>}
    {status.notice && <div className="notice" role="status">{t(status.notice)}</div>}
    <Person person={{ ...person, id: person.id! }} books={books} loans={people.loans} onLoans={loans => onPeople({ loans })} onLoadError={() => status.setError("failed")} revision={revision} language={language} actions={actions} saving={status.busy}
      onBack={() => onPeople(noPerson)} onEdit={() => open({ ...person })} onDelete={() => void remove(person.id!, () => onPeople(noPerson))}
      lending={<Lending key={person.id} person={{ ...person, id: person.id! }} books={books} draft={people.lending} onDraft={lending => onPeople({ lending })} api={api} language={language} onLent={onLent}
        onPatronError={() => void api.listPatrons().then(setPatrons).catch(() => status.setError("failed"))}/>}/>
  </>;
  return <Screen language={language} status={status}>
    <section className="parity-panel">
      {!person && <div className="parity-toolbar"><label className="search"><Search size={18} aria-hidden="true"/><span className="sr-only">{t("search")}</span><input value={query} onChange={e => onPeople({ query: e.target.value })} placeholder={t("patronSearchPlaceholder")}/></label><button onClick={() => open(blankPatron())}>{t("add")}</button></div>}
      {edit && <form key={opened} className="parity-form" onSubmit={e => { e.preventDefault(); void status.run(async () => { await api.savePatron(edit); setPatrons(await api.listPatrons()); setEdit(null); status.setNotice("saved"); onChanged(); }); }}>
        <h2>{t(edit.id ? "edit" : "add")}</h2>
        <div className="parity-grid">
          {fields.map(key => <label key={key}>{t(key)}<input autoFocus={key === fields[0]} required={key === "first_name" || key === "last_name"} type={key === "email" ? "email" : key === "birthdate" ? "date" : "text"} value={edit[key]} onChange={e => setEdit({ ...edit, [key]: e.target.value })}/></label>)}
          <label>{t("status")}<select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value as PatronStatus })}>{patronStatuses.map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label>
        </div>
        <div className="parity-actions"><button type="button" onClick={() => open(null)}>{t("cancel")}</button><button disabled={status.busy}>{t("save")}</button></div>
      </form>}
      {!person && <><div className="parity-table"><table>
        <thead><tr><th>{t("first_name")}</th><th>{t("last_name")}</th><th>{t("email")}</th><th>{t("status")}</th><th>{t("details")}</th></tr></thead>
        <tbody>{found.map(p => <tr key={p.id}><td><button className="name-link" tabIndex={-1} onClick={() => show(p.id!)}>{p.first_name}</button></td><td><button className="name-link" aria-label={`${p.first_name} ${p.last_name}`} onClick={() => show(p.id!)}>{p.last_name}</button><small>{p.membership_id}</small></td><td>{p.email}</td><td>{t(p.status)}</td><td className="buttons"><button onClick={() => open({ ...p })}>{t("edit")}</button> <button disabled={status.busy || !p.id} onClick={() => void remove(p.id!)}>{t("remove")}</button></td></tr>)}</tbody>
      </table></div>
      {found.length === 0 && <p>{t("noEntries")}</p>}</>}
    </section>
  </Screen>;
}
