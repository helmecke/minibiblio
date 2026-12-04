import React, { useEffect, useState } from "react";
import "./parity.css";

export type Language = "de" | "en";
export type CatalogType = "book" | "dvd" | "cd" | "magazine" | "other";
export type CatalogStatus = "available" | "borrowed" | "reserved" | "damaged" | "lost";
export type PatronStatus = "active" | "inactive" | "suspended";
export type Catalog = { id?: string; catalog_id?: string; title: string; author: string; isbn: string; publisher: string; year: string; description: string; genre: string; language: string; location: string; type: CatalogType; status: CatalogStatus };
export type Patron = { id?: string; membership_id?: string; first_name: string; last_name: string; email: string; phone: string; address: string; birthdate: string; status: PatronStatus };
export type DuplicateHandling = "skip" | "update";
export type CsvPreview = { total_rows: number; valid_rows: number; warning_rows: number; error_rows: number; columns_detected: string[]; rows: { row_number: number; title?: string | null; author?: string | null; catalog_id?: string | null; duplicate: boolean; status: "valid" | "warning" | "error"; errors: string[]; warnings: string[] }[] };
export type CsvResult = { success_count: number; skipped_count: number; updated_count: number; error_count: number; errors: { row_number: number; error: string }[] };
export type Settings = { format: string; last_number: number; last_year: number; default_period: number; available_periods: number[]; extension_period: number };
export type ReportRequest = { type: "patron"; patronId: string } | { type: "yearly"; year: number };
export type Report = { type: "patron"; patron_name: string; total_loans: number; active_loans: number; loans: { loan_id: string; catalog_id: string; title: string; checkout_date: string; due_date: string; return_date: string | null; status: string }[] } | { type: "yearly"; year: number; total_loans: number; unique_books: number; unique_patrons: number; monthly_breakdown: { month: number; count: number }[]; top_borrowed_books: { item_id: string; title: string; loan_count: number }[] };

/** Adapter boundary. Save methods create when id is absent and update otherwise.
 * The host owns persistence, authorization, duplicate resolution and validation.
 * CSV calls receive the same File; preview must not modify data. The adapter
 * handles German/English column aliases and reports validation errors. Reject failures.
 * list methods must return stable, nonempty ids for persisted records. */
export interface ParityApi {
  listCatalog(): Promise<Catalog[]>;
  saveCatalog(item: Catalog): Promise<void>;
  deleteCatalog(id: string): Promise<void>;
  listPatrons(): Promise<Patron[]>;
  savePatron(patron: Patron): Promise<void>;
  deletePatron(id: string): Promise<void>;
  previewCsv(file: File): Promise<CsvPreview>;
  importCsv(file: File, options: { duplicate_handling: DuplicateHandling; default_language: string }): Promise<CsvResult>;
  getReport(request: ReportRequest): Promise<Report>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  previewCatalogId(settings: Settings): Promise<{ next_id: string; current_number: number; current_year: number }>;
  backup(): Promise<boolean>;
  restore(): Promise<boolean>;
}

const blankCatalog = (): Catalog => ({ title: "", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" });
const blankPatron = (): Patron => ({ first_name: "", last_name: "", email: "", phone: "", address: "", birthdate: "", status: "active" });
const words = {
  de: { catalog: "Katalog", patrons: "Personen", csv: "CSV-Import", reports: "Berichte", settings: "Einstellungen", title: "Titel", author: "Autor/in", type: "Medientyp", status: "Status", publisher: "Verlag", year: "Jahr", description: "Beschreibung", genre: "Kategorie", language: "Sprache", location: "Standort", first_name: "Vorname", last_name: "Nachname", email: "E-Mail", phone: "Telefon", address: "Adresse", birthdate: "Geburtsdatum", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", remove: "Löschen", add: "Hinzufügen", search: "Suchen", empty: "Keine Einträge gefunden.", confirm: "Diesen Eintrag wirklich löschen?", failed: "Die Aktion ist fehlgeschlagen.", loading: "Wird geladen…", saved: "Gespeichert.", file: "CSV-Datei", preview: "Vorschau", importing: "Importieren", duplicates: "Bei Duplikaten", skip: "Überspringen", update: "Aktualisieren", create: "Neu erstellen", rows: "Zeilen", valid: "Gültig", warning: "Warnung", error: "Fehler", result: "Importergebnis", success: "Importiert", skipped: "Übersprungen", updated: "Aktualisiert", patronHistory: "Personenverlauf", yearly: "Jahresstatistik", select: "Bitte auswählen", show: "Anzeigen", total: "Ausleihen gesamt", activeLoans: "Aktive Ausleihen", books: "Verschiedene Medien", people: "Verschiedene Personen", monthly: "Monatliche Ausleihen", top: "Meist ausgeliehene Medien", checkout: "Ausgeliehen", due: "Fällig", returned: "Zurückgegeben", format: "Katalognummernformat", lastNumber: "Letzte Nummer", lastYear: "Letztes Jahr", defaultPeriod: "Standard-Leihfrist (Tage)", availablePeriods: "Verfügbare Leihfristen (Tage, kommagetrennt)", extension: "Verlängerung (Tage)", invalidPeriods: "Leihfristen müssen positive ganze Zahlen sein und die Standardfrist enthalten.", demo: "Nur Testdaten verwenden. Nicht für echte Bibliotheksdaten.", chooseFile: "Bitte zuerst eine Datei auswählen und prüfen.", details: "Details", book: "Buch", dvd: "DVD", cd: "CD", magazine: "Zeitschrift", other: "Sonstiges", available: "Verfügbar", borrowed: "Ausgeliehen", reserved: "Reserviert", damaged: "Beschädigt", lost: "Verloren", active: "Aktiv", inactive: "Inaktiv", suspended: "Gesperrt", importLanguage: "Standardsprache der Medien", backup: "Sicherung erstellen", restore: "Sicherung wiederherstellen", backupDone: "Sicherung erstellt.", restoreConfirm: "Wiederherstellung ersetzt die aktuelle Bibliothek. Vorher wird eine Sicherheitssicherung erstellt. Fortfahren?", restoreDone: "Sicherung wiederhergestellt." },
  en: { catalog: "Catalog", patrons: "Patrons", csv: "CSV import", reports: "Reports", settings: "Settings", title: "Title", author: "Author", type: "Media type", status: "Status", publisher: "Publisher", year: "Year", description: "Description", genre: "Category", language: "Language", location: "Location", first_name: "First name", last_name: "Last name", email: "Email", phone: "Phone", address: "Address", birthdate: "Date of birth", save: "Save", cancel: "Cancel", edit: "Edit", remove: "Delete", add: "Add", search: "Search", empty: "No entries found.", confirm: "Delete this entry?", failed: "The action failed.", loading: "Loading…", saved: "Saved.", file: "CSV file", preview: "Preview", importing: "Import", duplicates: "For duplicates", skip: "Skip", update: "Update", create: "Create new", rows: "Rows", valid: "Valid", warning: "Warning", error: "Error", result: "Import result", success: "Imported", skipped: "Skipped", updated: "Updated", patronHistory: "Patron history", yearly: "Yearly statistics", select: "Please select", show: "Show", total: "Total loans", activeLoans: "Active loans", books: "Unique items", people: "Unique patrons", monthly: "Monthly loans", top: "Most borrowed items", checkout: "Checked out", due: "Due", returned: "Returned", format: "Catalog ID format", lastNumber: "Last number", lastYear: "Last year", defaultPeriod: "Default loan period (days)", availablePeriods: "Available loan periods (days, comma separated)", extension: "Extension (days)", invalidPeriods: "Loan periods must be positive integers and include the default.", demo: "Use test data only. Not for real library data.", chooseFile: "Select and preview a file first.", details: "Details", book: "Book", dvd: "DVD", cd: "CD", magazine: "Magazine", other: "Other", available: "Available", borrowed: "Borrowed", reserved: "Reserved", damaged: "Damaged", lost: "Lost", active: "Active", inactive: "Inactive", suspended: "Suspended", importLanguage: "Default item language", backup: "Create backup", restore: "Restore backup", backupDone: "Backup created.", restoreConfirm: "Restoring replaces the current library. A safety copy is created first. Continue?", restoreDone: "Backup restored." }
} as const;
type View = "catalog" | "patrons" | "csv" | "reports" | "settings";

export default function Parity({ api, lang }: { api: ParityApi; lang?: Language }) {
  const [localLanguage, setLocalLanguage] = useState<Language>("de");
  const language = lang ?? localLanguage;
  const t = words[language];
  const [view, setView] = useState<View>("catalog");
  const [catalog, setCatalog] = useState<Catalog[]>([]);
  const [patrons, setPatrons] = useState<Patron[]>([]);
  const [catalogEdit, setCatalogEdit] = useState<Catalog | null>(null);
  const [patronEdit, setPatronEdit] = useState<Patron | null>(null);
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [result, setResult] = useState<CsvResult | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateHandling>("skip");
  const [importLanguage, setImportLanguage] = useState("German");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [periods, setPeriods] = useState("");
  const [nextId, setNextId] = useState("");
  const [reportType, setReportType] = useState<"patron" | "yearly">("patron");
  const [patronId, setPatronId] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => { setError(""); setNotice(""); setPreview(null); setResult(null); }, [language]);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setError(code.includes("ERR_HISTORY") ? (language === "de" ? "Einträge mit Ausleihverlauf können nicht gelöscht werden." : "Entries with loan history cannot be deleted.")
        : code.includes("ERR_FORMAT") ? (language === "de" ? "Das Katalognummernformat ist ungültig. Verwende {number} und optional {year}." : "Invalid catalog ID format. Use {number} and optionally {year}.")
        : code.includes("ERR_CSV") ? (language === "de" ? "Die CSV-Datei enthält ungültige Anführungszeichen. Bitte korrigiere die Datei." : "The CSV file contains invalid quotation marks. Correct the file.")
        : code.includes("ERR_DUPLICATE") ? (language === "de" ? "Diese Kennung existiert bereits. Bitte verwende eine andere." : "This identifier already exists. Use a different one.")
        : code.includes("ERR_INPUT") ? (language === "de" ? "Die Eingabe ist ungültig. Bitte prüfe die Felder." : "The input is invalid. Check the fields.")
        : t.failed);
    }
    finally { setBusy(false); }
  }
  useEffect(() => {
    let active = true;
    setError("");
    Promise.all([api.listCatalog(), api.listPatrons(), api.getSettings()]).then(([c, p, s]) => {
      if (!active) return;
      setCatalog(c); setPatrons(p); setSettings(s); setPeriods(s.available_periods.join(", "));
    }).catch(() => { if (active) setError(language === "de" ? words.de.failed : words.en.failed); });
    return () => { active = false; };
  }, [api]);
  function navigate(v: View) { setView(v); setQuery(""); setError(""); setNotice(""); setNextId(""); }
  const includes = (s: string) => s.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  return <div className="parity" lang={language}>
    <aside className="parity-sidebar"><div className="parity-brand">✳ <strong>minibiblio</strong></div><nav aria-label={language === "de" ? "Arbeitsbereich" : "Workspace"}>{(["catalog", "patrons", "csv", "reports", "settings"] as View[]).map(v => <button key={v} className={view === v ? "selected" : ""} aria-current={view === v ? "page" : undefined} onClick={() => navigate(v)}>{t[v]}</button>)}</nav></aside>
    <div className="parity-workspace"><header><span>minibiblio / <strong>{t[view]}</strong></span>{lang === undefined && <label>{t.language} <select value={language} onChange={e => setLocalLanguage(e.target.value as Language)}><option value="de">Deutsch</option><option value="en">English</option></select></label>}</header>
      <div className="parity-content"><div className="parity-banner">✦ {t.demo}</div><h1>{t[view]}</h1>
        {error && <div className="parity-message" role="alert">{error}</div>}{notice && <div className="parity-message" role="status">{notice}</div>}{busy && <div role="status">{t.loading}</div>}
        {view === "catalog" && <section className="parity-panel"><div className="parity-toolbar"><label>{t.search} <input value={query} onChange={e => setQuery(e.target.value)} /></label><button onClick={() => setCatalogEdit(blankCatalog())}>{t.add}</button></div>
          <div className="parity-table"><table><thead><tr><th>{t.title}</th><th>{t.author}</th><th>ISBN</th><th>{t.status}</th><th>{t.details}</th></tr></thead><tbody>{catalog.filter(c => includes(`${c.title} ${c.author} ${c.isbn} ${c.catalog_id ?? ""}`)).map(c => <tr key={c.id}><td>{c.title}<small>{c.catalog_id}</small></td><td>{c.author}</td><td>{c.isbn}</td><td>{t[c.status]}</td><td><button onClick={() => setCatalogEdit({ ...c })}>{t.edit}</button> <button disabled={busy || !c.id} onClick={() => { if (c.id && window.confirm(t.confirm)) void run(async () => { await api.deleteCatalog(c.id!); setCatalog(await api.listCatalog()); }); }}>{t.remove}</button></td></tr>)}</tbody></table></div>
          {catalog.filter(c => includes(`${c.title} ${c.author} ${c.isbn} ${c.catalog_id ?? ""}`)).length === 0 && <p>{t.empty}</p>}
          {catalogEdit && <form className="parity-form" onSubmit={e => { e.preventDefault(); void run(async () => { await api.saveCatalog(catalogEdit); setCatalogEdit(null); setCatalog(await api.listCatalog()); setNotice(t.saved); }); }}><h2>{catalogEdit.id ? t.edit : t.add}</h2><div className="parity-grid">{(["title", "author", "isbn", "publisher", "year", "genre", "language", "location", "description"] as const).map(key => <label key={key}>{key === "isbn" ? "ISBN" : t[key]}<input required={key === "title"} type={key === "year" ? "number" : "text"} value={catalogEdit[key]} onChange={e => setCatalogEdit({ ...catalogEdit, [key]: e.target.value })}/></label>)}<label>{t.type}<select value={catalogEdit.type} onChange={e => setCatalogEdit({ ...catalogEdit, type: e.target.value as CatalogType })}>{(["book", "dvd", "cd", "magazine", "other"] as const).map(v => <option key={v} value={v}>{t[v]}</option>)}</select></label><label>{t.status}<select value={catalogEdit.status} onChange={e => setCatalogEdit({ ...catalogEdit, status: e.target.value as CatalogStatus })}>{(["available", "borrowed", "reserved", "damaged", "lost"] as const).map(v => <option key={v} value={v}>{t[v]}</option>)}</select></label></div><div className="parity-actions"><button type="button" onClick={() => setCatalogEdit(null)}>{t.cancel}</button><button disabled={busy}>{t.save}</button></div></form>}
        </section>}
        {view === "patrons" && <section className="parity-panel"><div className="parity-toolbar"><label>{t.search} <input value={query} onChange={e => setQuery(e.target.value)}/></label><button onClick={() => setPatronEdit(blankPatron())}>{t.add}</button></div><div className="parity-table"><table><thead><tr><th>{t.first_name}</th><th>{t.last_name}</th><th>{t.email}</th><th>{t.status}</th><th>{t.details}</th></tr></thead><tbody>{patrons.filter(p => includes(`${p.first_name} ${p.last_name} ${p.email} ${p.membership_id ?? ""}`)).map(p => <tr key={p.id}><td>{p.first_name}</td><td>{p.last_name}<small>{p.membership_id}</small></td><td>{p.email}</td><td>{t[p.status]}</td><td><button onClick={() => setPatronEdit({ ...p })}>{t.edit}</button> <button disabled={busy || !p.id} onClick={() => { if (p.id && window.confirm(t.confirm)) void run(async () => { await api.deletePatron(p.id!); setPatrons(await api.listPatrons()); }); }}>{t.remove}</button></td></tr>)}</tbody></table></div>{patrons.filter(p => includes(`${p.first_name} ${p.last_name} ${p.email} ${p.membership_id ?? ""}`)).length === 0 && <p>{t.empty}</p>}
          {patronEdit && <form className="parity-form" onSubmit={e => { e.preventDefault(); void run(async () => { await api.savePatron(patronEdit); setPatronEdit(null); setPatrons(await api.listPatrons()); setNotice(t.saved); }); }}><h2>{patronEdit.id ? t.edit : t.add}</h2><div className="parity-grid">{(["first_name", "last_name", "email", "phone", "address", "birthdate"] as const).map(key => <label key={key}>{t[key]}<input required={key === "first_name" || key === "last_name"} type={key === "email" ? "email" : key === "birthdate" ? "date" : "text"} value={patronEdit[key]} onChange={e => setPatronEdit({ ...patronEdit, [key]: e.target.value })}/></label>)}<label>{t.status}<select value={patronEdit.status} onChange={e => setPatronEdit({ ...patronEdit, status: e.target.value as PatronStatus })}>{(["active", "inactive", "suspended"] as const).map(v => <option key={v} value={v}>{t[v]}</option>)}</select></label></div><div className="parity-actions"><button type="button" onClick={() => setPatronEdit(null)}>{t.cancel}</button><button disabled={busy}>{t.save}</button></div></form>}
        </section>}
        {view === "csv" && <section className="parity-panel"><label>{t.file}<input disabled={busy} type="file" accept=".csv,text/csv" onChange={e => { setFile(e.target.files?.[0] ?? null); setPreview(null); setResult(null); }}/></label><div className="parity-actions"><button disabled={busy || !file} onClick={() => { if (file) void run(async () => { setPreview(null); setResult(null); setPreview(await api.previewCsv(file)); }); }}>{t.preview}</button></div>{preview && <><p>{t.rows}: {preview.total_rows} · {t.valid}: {preview.valid_rows} · {t.warning}: {preview.warning_rows} · {t.error}: {preview.error_rows}</p><p>{preview.columns_detected.join(", ")}</p><div className="parity-table"><table><thead><tr><th>#</th><th>{t.title}</th><th>{t.author}</th><th>{t.status}</th><th>{t.details}</th></tr></thead><tbody>{preview.rows.map(row => <tr key={row.row_number}><td>{row.row_number}</td><td>{row.title}</td><td>{row.author}</td><td>{t[row.status]}</td><td>{[...row.errors, ...row.warnings].join("; ")}</td></tr>)}</tbody></table></div><div className="parity-grid"><label>{t.duplicates}<select value={duplicates} onChange={e => setDuplicates(e.target.value as DuplicateHandling)}>{(["skip", "update"] as const).map(v => <option key={v} value={v}>{t[v]}</option>)}</select></label><label>{t.importLanguage}<input value={importLanguage} onChange={e => setImportLanguage(e.target.value)}/></label></div><div className="parity-actions"><button disabled={busy || !file} onClick={() => { if (file && preview) void run(async () => { const r = await api.importCsv(file, { duplicate_handling: duplicates, default_language: importLanguage }); setResult(r); setPreview(null); setCatalog(await api.listCatalog()); }); }}>{t.importing}</button></div></>}{result && <div role="status"><h2>{t.result}</h2><p>{t.success}: {result.success_count} · {t.skipped}: {result.skipped_count} · {t.updated}: {result.updated_count} · {t.error}: {result.error_count}</p>{result.errors.map((e, i) => <p key={i}>{t.rows} {e.row_number}: {e.error}</p>)}</div>}</section>}
        {view === "reports" && <section className="parity-panel"><div className="parity-grid"><label>{t.reports}<select value={reportType} onChange={e => { setReportType(e.target.value as "patron" | "yearly"); setReport(null); }}><option value="patron">{t.patronHistory}</option><option value="yearly">{t.yearly}</option></select></label>{reportType === "patron" ? <label>{t.patrons}<select value={patronId} onChange={e => { setPatronId(e.target.value); setReport(null); }}><option value="">{t.select}</option>{patrons.map(p => <option key={p.id} value={p.id}>{p.first_name} {p.last_name} · {p.membership_id}</option>)}</select></label> : <label>{t.year}<input type="number" min="1" value={year} onChange={e => { setYear(Number(e.target.value)); setReport(null); }}/></label>}</div><div className="parity-actions"><button disabled={busy || (reportType === "patron" && !patronId) || (reportType === "yearly" && year < 1)} onClick={() => void run(async () => { setReport(null); setReport(await api.getReport(reportType === "patron" ? { type: "patron", patronId } : { type: "yearly", year })); })}>{t.show}</button></div>{report?.type === "patron" && <><h2>{report.patron_name}</h2><p>{t.total}: {report.total_loans} · {t.activeLoans}: {report.active_loans}</p><div className="parity-table"><table><thead><tr><th>{t.title}</th><th>{t.checkout}</th><th>{t.due}</th><th>{t.returned}</th><th>{t.status}</th></tr></thead><tbody>{report.loans.map(l => <tr key={l.loan_id}><td>{l.title} ({l.catalog_id})</td><td>{l.checkout_date.slice(0, 10)}</td><td>{l.due_date.slice(0, 10)}</td><td>{l.return_date?.slice(0, 10) ?? "—"}</td><td>{l.status}</td></tr>)}</tbody></table></div></>}{report?.type === "yearly" && <><h2>{report.year}</h2><p>{t.total}: {report.total_loans} · {t.books}: {report.unique_books} · {t.people}: {report.unique_patrons}</p><h2>{t.monthly}</h2><ul>{report.monthly_breakdown.map(m => <li key={m.month}>{m.month}: {m.count}</li>)}</ul><h2>{t.top}</h2><ul>{report.top_borrowed_books.map(b => <li key={b.item_id}>{b.title}: {b.loan_count}</li>)}</ul></>}</section>}
        {view === "settings" && settings && <form className="parity-panel parity-form" onSubmit={e => { e.preventDefault(); const values = periods.split(",").map(s => s.trim()); const parsed = values.map(Number); if (values.some(s => !/^\d+$/.test(s)) || parsed.some(n => !Number.isSafeInteger(n) || n < 1) || !parsed.includes(settings.default_period) || !Number.isSafeInteger(settings.extension_period) || settings.extension_period < 1) { setError(t.invalidPeriods); return; } void run(async () => { const next = { ...settings, available_periods: parsed }; await api.saveSettings(next); setSettings(next); setNotice(t.saved); }); }}>
          <div className="parity-grid">
            <label>{t.format}<input required value={settings.format} onChange={e => { setNextId(""); setSettings({ ...settings, format: e.target.value }); }}/></label>
            {(["last_number", "last_year", "default_period", "extension_period"] as const).map(key => <label key={key}>{t[key === "last_number" ? "lastNumber" : key === "last_year" ? "lastYear" : key === "default_period" ? "defaultPeriod" : "extension"]}<input type="number" min={key === "last_number" || key === "last_year" ? 0 : 1} required value={settings[key]} onChange={e => { setNextId(""); setSettings({ ...settings, [key]: Number(e.target.value) }); }}/></label>)}
            <label>{t.availablePeriods}<input required value={periods} onChange={e => setPeriods(e.target.value)}/></label>
          </div>
          <div className="parity-actions">
            <button type="button" disabled={busy} onClick={() => void run(async () => { setNextId(""); setNextId((await api.previewCatalogId(settings)).next_id); })}>{language === "de" ? "Nächste Katalognummer anzeigen" : "Preview next catalog ID"}</button>
            <button disabled={busy}>{t.save}</button>
          </div>
          {nextId && <p role="status">{language === "de" ? "Nächste Katalognummer" : "Next catalog ID"}: <strong>{nextId}</strong></p>}
          <hr />
          <div className="parity-actions">
            <button type="button" disabled={busy} onClick={() => void run(async () => { if (await api.backup()) setNotice(t.backupDone); })}>{t.backup}</button>
            <button type="button" disabled={busy} onClick={() => { if (window.confirm(t.restoreConfirm)) void run(async () => { if (await api.restore()) { const [c, p, s] = await Promise.all([api.listCatalog(), api.listPatrons(), api.getSettings()]); setCatalog(c); setPatrons(p); setSettings(s); setPeriods(s.available_periods.join(", ")); setNotice(t.restoreDone); } }); }}>{t.restore}</button>
          </div>
        </form>}
      </div></div>
  </div>;
}
