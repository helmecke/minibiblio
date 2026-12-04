import { useState } from "react";
import { legacyMessage } from "./validation";

export type ImportSummary = {
  revision: string;
  counts: { catalog_items: number; patrons: number; loans: number; app_settings: number };
  errors: string[];
};
export interface LegacyImportApi {
  chooseLegacyExport(): Promise<ImportSummary | null>;
  commitLegacyExport(): Promise<ImportSummary>;
}

/** The main process owns the selected file and revalidates it before commit. */
export default function LegacyImport({ api, onImported, lang = "de" }: { api: LegacyImportApi; onImported: () => void; lang?: "de" | "en" }) {
  const text = (de: string, en: string) => lang === "en" ? en : de;
  const [preview, setPreview] = useState<ImportSummary | null>(null);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  async function choose() {
    setBusy(true); setError(""); setComplete(false); setConfirm(false);
    try { setPreview(await api.chooseLegacyExport()); }
    catch { setPreview(null); setError(text("Die Exportdatei konnte nicht gelesen werden. Bitte eine gültige Exportdatei wählen.", "The export could not be read. Choose a valid export file.")); }
    finally { setBusy(false); }
  }
  async function commit() {
    setBusy(true); setError("");
    try { await api.commitLegacyExport(); setComplete(true); setPreview(null); onImported(); }
    catch { setError(text("Der Import wurde abgebrochen. Die bestehende Bibliothek wurde nicht ersetzt.", "The import failed. The existing library was not replaced.")); }
    finally { setBusy(false); }
  }
  return <section className="panel" aria-labelledby="migration-title">
    <h1 id="migration-title">{text("Bibliothek importieren", "Import library")}</h1>
    <p>{text("Wähle einen selektiven, versionierten Export aus der bisherigen Bibliothek. Ein PostgreSQL-Backup ist keine Exportdatei und kann hier nicht direkt geöffnet werden.", "Choose a selective, versioned export from the previous library. A PostgreSQL backup is not an export and cannot be opened here directly.")}</p>
    <p>{text("Der Export kann persönliche Daten enthalten. Bewahre ihn geschützt auf; Benutzerkonten und Passwörter werden nicht importiert.", "The export may contain personal data. Keep it protected; accounts and passwords are not imported.")}</p>
    <button className="secondary" disabled={busy} onClick={choose}>{text("Exportdatei auswählen", "Choose export file")}</button>
    {error && <p role="alert">{error}</p>}
    {complete && <p role="status">{text("Die Bibliothek wurde importiert. Prüfe Bestand und Ausleihen, bevor du die alte Bibliothek außer Betrieb nimmst.", "Library imported. Check the catalog and loans before retiring the old library.")}</p>}
    {preview && <div>
      <h2>{text("Vorschau", "Preview")}</h2>
      <p>{text("Quellrevision", "Source revision")}: {preview.revision}</p>
      <ul><li>{text("Medien", "Items")}: {preview.counts.catalog_items}</li><li>{text("Personen", "Patrons")}: {preview.counts.patrons}</li><li>{text("Ausleihen", "Loans")}: {preview.counts.loans}</li><li>{text("Einstellungen", "Settings")}: {preview.counts.app_settings}</li></ul>
      {preview.errors.length ? <div role="alert"><h2>{text("Import nicht möglich", "Cannot import")}</h2><ul>{preview.errors.map((message, index) => <li key={index}>{legacyMessage(message, lang)}</li>)}</ul></div> : <>
        <p>{text("Der Import ersetzt die Daten der aktuellen Bibliothek. Vorher wird eine lokale Sicherung erstellt. Die Quelldatei und alte Bibliothek bleiben unverändert.", "Import replaces the current library. A local backup is made first. The source export and old library are unchanged.")}</p>
        <label><input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} /> {text("Ich habe die Vorschau geprüft und möchte die aktuelle Bibliothek ersetzen.", "I reviewed the preview and want to replace the current library.")}</label>
        <div><button className="primary" disabled={!confirm || busy} onClick={commit}>{text("Import verbindlich durchführen", "Confirm import")}</button></div>
      </>}
    </div>}
  </section>;
}
