import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Dialog } from "@base-ui/react/dialog";
import { ArrowDownLeft, ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Library, Moon, Search, Sun, Users, X } from "lucide-react";
import "./style.css";
import "./tailwind.css";
import type { Book, Patron, LibraryApi } from "./api";
import { browserApi } from "./browser-api";
import { translate, type Language } from "./i18n";
import { csvMessage } from "./validation";
import Parity, { type ParityApi } from "./Parity";
import LegacyImport, { type LegacyImportApi } from "./LegacyImport";
import { wrapTitle } from "./wrap-title";

const unavailable = async (): Promise<never> => { throw new Error("Desktop bridge unavailable"); };
const missingBridge: LibraryApi = { listBooks: unavailable, listPatrons: unavailable, checkout: unavailable, returnBook: unavailable, extendLoan: unavailable };
const browserMode = import.meta.env.DEV && !window.library;
const api = window.library ?? (import.meta.env.DEV ? browserApi : missingBridge);
type View = "catalog" | "loans" | "patrons" | "manage";
type Tool = "reports" | "csv" | "settings" | "migration";
function App() {
  const [books, setBooks] = useState<Book[]>([]);
  const [patrons, setPatrons] = useState<Patron[]>([]);
  const [view, setView] = useState<View>("catalog");
  const [tool, setTool] = useState<Tool | null>(null);
  const [catalogEditor, setCatalogEditor] = useState<string | null>(null);
  const [language, setLanguage] = useState<Language>("de");
  const t = (text: string) => translate(language, text);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [action, setAction] = useState<"checkout" | "return" | null>(null);
  const [patron, setPatron] = useState("");
  const [dueDays, setDueDays] = useState(14);
  const [periods, setPeriods] = useState([7, 14, 21, 28]);
  const [loanNotes, setLoanNotes] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const actionButton = useRef<HTMLButtonElement>(null);
  const appElement = useRef<HTMLDivElement>(null);
  const book = books.find((item) => item.id === selected);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => { setError(""); }, [view, tool, selected, catalogEditor]);
  // The adapter must keep its identity across language changes: a new one reloads Parity and drops unsaved edits.
  const languageRef = useRef(language);
  languageRef.current = language;
  const parity = window.library?.parity;
  const parityApi: ParityApi | undefined = useMemo(() => parity ? {
    ...parity,
    previewCsv: async (file) => {
      const preview = await parity.previewCsv(new Uint8Array(await file.arrayBuffer()));
      return { ...preview, rows: preview.rows.map(row => ({ ...row, errors: row.errors.map(value => csvMessage(value, languageRef.current)), warnings: [...row.warnings.map(value => csvMessage(value, languageRef.current)), ...(row.duplicate ? [languageRef.current === "de" ? "Doppelte Katalognummer" : "Duplicate catalog ID"] : [])] })) };
    },
    importCsv: async (file, options) => {
      const result = await parity.importCsv(new Uint8Array(await file.arrayBuffer()), options);
      return { ...result, errors: result.errors.map(row => ({ ...row, error: row.error.split("; ").map(value => csvMessage(value, languageRef.current)).join("; ") })) };
    }
  } : undefined, [parity]);
  useEffect(() => {
    Promise.all([api.listBooks(), api.listPatrons()]).then(([items, people]) => {
      setBooks(items); setPatrons(people); setPatron(people[0]?.id ?? "");
    }).catch(() => setError("Bibliothek konnte nicht geladen werden. Die Desktop-Verbindung ist möglicherweise nicht verfügbar."));
  }, []);
  const filtered = books.filter((item) => (view === "catalog" || item.patron) && `${item.title} ${item.author} ${item.id} ${item.catalogId ?? ""} ${item.isbn} ${item.patron ?? ""}`.toLocaleLowerCase("de").includes(query.toLocaleLowerCase("de").trim()));
  function navigate(next: View) {
    setView(next); setTool(null); setCatalogEditor(null); setSelected(null); setQuery(""); setNotice(""); setError("");
    if (next === "catalog" || next === "loans") {
      void Promise.all([api.listBooks(), api.listPatrons()]).then(([items, people]) => {
        setBooks(items); setPatrons(people);
        setPatron(current => people.some(person => person.id === current) ? current : (people[0]?.id ?? ""));
      }).catch(() => setError("Bibliothek konnte nicht geladen werden. Die Desktop-Verbindung ist möglicherweise nicht verfügbar."));
    }
  }
  function closeDialog() { setAction(null); setError(""); }
  async function save() {
    if (!book || !action) return;
    setBusy(true); setError("");
    try {
      if (action === "checkout") await api.checkout(book.id, patron, { dueDays, notes: loanNotes });
      else await api.returnBook(book.id, loanNotes);
      setBooks(await api.listBooks());
      const person = patrons.find(p => p.id === patron)?.name;
      setNotice(language === "de"
        ? (action === "checkout" ? `„${book.title}“ wurde an ${person} ausgeliehen.` : `„${book.title}“ wurde zurückgegeben.`)
        : (action === "checkout" ? `“${book.title}” was checked out to ${person}.` : `“${book.title}” was returned.`));
      closeDialog();
    } catch { setError("Die Aktion konnte nicht abgeschlossen werden. Bitte aktualisieren und erneut versuchen."); }
    finally { setBusy(false); }
  }
  async function beginAction() {
    if (!book) return;
    setError(""); setLoanNotes("");
    if (!book.patron && window.library) {
      try {
        const settings = await window.library.parity.getSettings();
        setPeriods(settings.available_periods); setDueDays(settings.default_period);
      } catch {
        setError("Bibliothek konnte nicht geladen werden. Die Desktop-Verbindung ist möglicherweise nicht verfügbar.");
        return;
      }
    }
    setAction(book.patron ? "return" : "checkout");
  }
  async function extend() {
    if (!book) return;
    setBusy(true); setError("");
    try {
      await api.extendLoan(book.id);
      setBooks(await api.listBooks());
      setNotice(language === "de" ? "Die Ausleihe wurde verlängert." : "The loan was extended.");
    } catch { setError("Die Aktion konnte nicht abgeschlossen werden. Bitte aktualisieren und erneut versuchen."); }
    finally { setBusy(false); }
  }
  async function deleteCatalog(id: string) {
    if (!parityApi || !window.confirm(language === "de" ? "Diesen Eintrag wirklich löschen?" : "Delete this entry?")) return;
    try {
      await parityApi.deleteCatalog(id);
      setBooks(await api.listBooks());
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error && e.message.includes("ERR_HISTORY")
        ? (language === "de" ? "Einträge mit Ausleihverlauf können nicht gelöscht werden." : "Entries with loan history cannot be deleted.")
        : (language === "de" ? "Die Aktion ist fehlgeschlagen." : "The action failed."));
    }
  }
  return <div ref={appElement} className="app" data-theme={theme}>
    <a className="skip" href="#main">{t("Zum Inhalt springen")}</a>
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><BookOpen size={19}/></div><div><strong>MiniBiblio</strong><small>{t("Bibliothek im Blick")}</small></div></div>
      <div className="side-label">{t("ARBEITSBEREICH")}</div>
      <nav aria-label={t("Hauptnavigation")}>
        <button className={view === "catalog" ? "nav active" : "nav"} aria-current={view === "catalog" ? "page" : undefined} onClick={() => navigate("catalog")}><Library size={18}/> {t("Katalog")} <span>›</span></button>
        <button className={view === "loans" ? "nav active" : "nav"} aria-current={view === "loans" ? "page" : undefined} onClick={() => navigate("loans")}><ArrowDownLeft size={18}/> {t("Ausleihen")} <span>›</span></button>
        <button className={view === "patrons" ? "nav active" : "nav"} aria-current={view === "patrons" ? "page" : undefined} onClick={() => navigate("patrons")}><Users size={18}/> {language === "de" ? "Personen" : "Patrons"} <span>›</span></button>
        <button className={view === "manage" ? "nav active" : "nav"} aria-current={view === "manage" ? "page" : undefined} onClick={() => navigate("manage")}><Users size={18}/> {language === "de" ? "Verwaltung" : "Management"} <span>›</span></button>
      </nav>
      <div className="side-bottom">{browserMode && <div className="prototype-box"><span className="sparkle">✳</span><div><strong>{t("Testbibliothek")}</strong><p>{t("Nur fiktive Daten. Nicht für den Bibliotheksbetrieb.")}</p></div></div>}<button className="theme" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={17}/> : <Sun size={17}/>} {t(theme === "light" ? "Dunkles Design" : "Helles Design")}</button><button className="theme" onClick={() => setLanguage(language === "de" ? "en" : "de")}>{language === "de" ? "English" : "Deutsch"}</button></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div><span className="breadcrumb">{t("Bibliothek")}</span><ChevronRight size={14}/>{view === "manage" && tool ? <><button className="breadcrumb" onClick={() => setTool(null)}>{language === "de" ? "Verwaltung" : "Management"}</button><ChevronRight size={14}/><strong>{({ reports: language === "de" ? "Berichte" : "Reports", csv: language === "de" ? "CSV-Import" : "CSV import", settings: language === "de" ? "Einstellungen" : "Settings", migration: "Migration" })[tool]}</strong></> : <strong>{view === "manage" ? (language === "de" ? "Verwaltung" : "Management") : view === "patrons" ? (language === "de" ? "Personen" : "Patrons") : t(view === "catalog" ? "Katalog" : "Ausleihen")}</strong>}{book && <><ChevronRight size={14}/><span>{book.title}</span></>}</div>{browserMode && <div className="top-right"><span className="demo-dot"/> {t("Browsermodus")}</div>}</header>
      <main id="main">
        {error && <div className="notice" role="alert">{t(error)}</div>}
        {notice && <div className="notice" role="status"><Check size={17}/>{notice}<button aria-label={t("Meldung schließen")} onClick={() => setNotice("")}><X size={16}/></button></div>}
        {view === "manage" ? (!tool ? <div className="management-overview">{(["reports", "csv", "settings", "migration"] as Tool[]).map(item => <button key={item} onClick={() => setTool(item)}>{({ reports: language === "de" ? "Berichte" : "Reports", csv: language === "de" ? "CSV-Import" : "CSV import", settings: language === "de" ? "Einstellungen" : "Settings", migration: "Migration" })[item]}</button>)}</div> : tool === "migration" ? (window.library ? <LegacyImport lang={language} api={window.library as LegacyImportApi} onImported={() => { void api.listBooks().then(setBooks); void api.listPatrons().then(setPatrons); }} /> : <p>{language === "de" ? "Migration ist nur im Desktop verfügbar." : "Migration is available in the desktop app."}</p>) : parityApi ? <Parity key={tool} api={parityApi} lang={language} view={tool}/> : <p>{language === "de" ? "Verwaltung ist nur im Desktop verfügbar." : "Management is available in the desktop app."}</p>) : view === "patrons" ? (parityApi ? <Parity key="patrons" api={parityApi} lang={language} view="patrons"/> : <p>{language === "de" ? "Personenverwaltung ist nur im Desktop verfügbar." : "Patron management is available in the desktop app."}</p>) : catalogEditor && parityApi ? <Parity key="catalog-editor" api={parityApi} lang={language} view="catalog" catalogEditor={catalogEditor} onCatalogClose={() => setCatalogEditor(null)} onCatalogChanged={() => { void api.listBooks().then(setBooks); }}/> : book ? <section className="details">
          <button className="back" onClick={() => setSelected(null)}><ArrowLeft size={16}/> {t("Zurück zu")} {t(view === "catalog" ? "Katalog" : "Ausleihen")}</button>
          <div className="detail-head"><div><div className="eyebrow">{t("MEDIUM")} · {book.catalogId ?? book.id}</div><h1>{book.title}</h1><p className="subtitle">{t("von")} {book.author}</p></div><div>{view === "catalog" && parityApi && <><button className="secondary" onClick={() => setCatalogEditor(book.id)}>{language === "de" ? "Bearbeiten" : "Edit"}</button> <button className="secondary" onClick={() => void deleteCatalog(book.id)}>{language === "de" ? "Löschen" : "Delete"}</button> </>}{book.patron && <button className="secondary" disabled={busy} onClick={extend}>{t("Ausleihe verlängern")}</button>} <button ref={actionButton} className="primary" disabled={!book.patron && !!book.status && book.status !== "available"} onClick={beginAction}>{t(book.patron ? "Rückgabe erfassen" : "Medium ausleihen")} <ArrowRight size={16}/></button></div></div>
          <div className="detail-grid"><div className={`cover large ${book.color}`}><BookOpen size={28}/><strong>{book.title}</strong><span>{book.author}</span></div><div className="detail-body"><div className="panel"><div className="panel-title"><h2>{t("Über dieses Medium")}</h2><Status book={book} language={language}/></div><p>{book.description}</p><div className="facts"><div><span>{t("Autorin / Autor")}</span><strong>{book.author}</strong></div><div><span>{t("Kategorie")}</span><strong>{book.category}</strong></div><div><span>{t("Erscheinungsjahr")}</span><strong>{book.year}</strong></div><div><span>ISBN</span><strong>{book.isbn}</strong></div></div></div><div className="panel"><h2>{t("Ausleihe")}</h2><p>{book.patron ? <>{t("Aktuell ausgeliehen an")} <strong>{book.patron}</strong>.</> : book.status && book.status !== "available" ? t("Dieses Medium ist nicht verfügbar.") : t("Dieses Medium ist verfügbar und bereit zur Ausleihe.")}</p><h2>{t("Verlauf")}</h2>{book.history.length ? book.history.map((loan, index) => <p key={`${loan.checkoutAt}-${index}`}>{loan.patron} · {t(loan.status === "lost" ? "Verloren" : loan.status === "overdue" ? "Überfällig" : loan.returnedAt ? "Zurückgegeben" : "Ausgeliehen")} · {loan.checkoutAt.slice(0, 10)}{loan.dueDate && ` · ${t("Fällig")}: ${loan.dueDate.slice(0, 10)}`}{loan.returnedAt && ` – ${loan.returnedAt.slice(0, 10)}`}</p>) : <p>{t("Noch keine Ausleihen.")}</p>}</div></div></div>
        </section> : <section>
          <div className="catalog-panel"><div className="catalog-top"><div><h2>{t(view === "catalog" ? "Medienübersicht" : "Aktuelle Ausleihen")}</h2><p>{t(view === "catalog" ? "Durchsuche deinen Bestand" : "Medien auswählen, um sie zurückzugeben")} · {filtered.length} {t(filtered.length === 1 ? "Medium" : "Medien")} {t("angezeigt")}{browserMode && <> · {t("Fiktiver Beispielbestand")}</>}</p></div>{view === "catalog" && parityApi && <button className="primary" onClick={() => setCatalogEditor("new")}>{language === "de" ? "Hinzufügen" : "Add"}</button>}<label className="search"><Search size={18}/><span className="sr-only">{t("Medien suchen")}</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Titel, Autor oder ISBN suchen")} /></label></div>
            <div className="table-wrap"><table><thead><tr><th>{t("MEDIUM")}</th><th>{t("KATEGORIE")}</th><th>{t("STATUS")}</th><th>{t(view === "loans" ? "AUSGELIEHEN AN" : "Inventarnummer")}</th><th><span className="sr-only">{t("Details")}</span></th></tr></thead><tbody>{filtered.map(item => <tr key={item.id}><td><button className="book-link" onClick={() => {setSelected(item.id); setNotice("");}}><div className={`cover small ${item.color}`}><BookOpen size={16}/></div><span><strong style={view === "catalog" ? { whiteSpace: "pre" } : undefined}>{view === "catalog" ? wrapTitle(item.title) : item.title}</strong><small>{item.author} · {item.year}</small></span></button></td><td>{item.category}</td><td><Status book={item} language={language}/></td><td className="muted">{view === "loans" ? item.patron : item.catalogId ?? item.id}</td><td><button className="row-arrow" aria-label={`${item.title} ${t("ansehen")}`} onClick={() => {setSelected(item.id); setNotice("");}}><ChevronRight size={18}/></button></td></tr>)}</tbody></table>{filtered.length === 0 && <div className="empty">{t("Keine passenden Medien gefunden. Versuche einen anderen Suchbegriff.")}</div>}</div>
          </div>
        </section>}
      </main><footer>MiniBiblio <span>{t("Ein ruhiger Ort für deinen Bibliotheksalltag.")}</span></footer>
    </div>
    <Dialog.Root open={!!action} onOpenChange={(open) => { if (!open) closeDialog(); }}>
    <Dialog.Portal container={appElement}>
    <Dialog.Backdrop className="fixed inset-0 z-10 bg-[#11111999]" />
    <Dialog.Viewport className="fixed inset-0 z-10 grid place-items-center overflow-y-auto p-5">
    {book && <Dialog.Popup finalFocus={actionButton} className="dialog">
      <div className="dialog-heading"><div className="dialog-icon">{action === "checkout" ? <Users size={20}/> : <ArrowDownLeft size={20}/>}</div><Dialog.Close aria-label={t("Dialog schließen")} className="close"><X size={18}/></Dialog.Close></div>
      <Dialog.Title>{t(action === "checkout" ? "Medium ausleihen" : "Rückgabe erfassen")}</Dialog.Title><Dialog.Description>{t(action === "checkout" ? "Wähle eine Person für diese Ausleihe aus." : "Dieses Medium wieder als verfügbar markieren?")}</Dialog.Description><div className="dialog-book"><BookOpen size={19}/><div><strong>{book.title}</strong><small>{book.author} · {book.catalogId ?? book.id}</small></div></div>
      {action === "checkout" ? <><label className="field">{t("Person")}<select value={patron} onChange={(e) => setPatron(e.target.value)}>{patrons.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="field">{t("Leihfrist")}<select value={dueDays} onChange={event => setDueDays(Number(event.target.value))}>{periods.map(days => <option key={days} value={days}>{days} {t("Tage")}</option>)}</select></label></> : <p>{t("Ausgeliehen an")} <strong>{book.patron}</strong></p>}
      <label className="field">{t("Notizen")}<textarea value={loanNotes} maxLength={10000} onChange={event => setLoanNotes(event.target.value)}/></label>
      {error && <div role="alert">{t(error)}</div>}
      {browserMode && <div className="dialog-note">{t("Nur Testdaten: Diese Aktion verändert keine echten Bibliotheksdaten.")}</div>}<div className="dialog-actions"><button className="secondary" onClick={closeDialog}>{t("Abbrechen")}</button><button className="primary" disabled={busy || (action === "checkout" && !patrons.some(p => p.id === patron))} onClick={save}>{t(action === "checkout" ? "Ausleihe bestätigen" : "Rückgabe bestätigen")}</button></div>
    </Dialog.Popup>}
    </Dialog.Viewport>
    </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
function Status({book, language}: {book: Book; language: Language}) {
  const labels = { available: "Verfügbar", borrowed: "Ausgeliehen", reserved: "Reserviert", damaged: "Beschädigt", lost: "Verloren" } as const;
  return <span className={`status ${book.patron || (book.status && book.status !== "available") ? "on-loan" : ""}`}><span/> {translate(language, labels[book.status ?? (book.patron ? "borrowed" : "available")])}</span>;
}

createRoot(document.getElementById("root")!).render(<App/>);
