import { useState } from "react";
import type { ImportSummary } from "./domain";
import { translate, type Language, type MessageKey } from "./i18n";
import { legacyMessage } from "./validation";
import { useUnsaved } from "./unsaved";

export interface LegacyImportApi {
  chooseLegacyExport(): Promise<ImportSummary | null>;
  commitLegacyExport(): Promise<ImportSummary>;
}

/** The main process owns the selected file and revalidates it before commit. */
export default function LegacyImport({ api, onImported, language }: { api: LegacyImportApi; onImported: () => void; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const [preview, setPreview] = useState<ImportSummary | null>(null);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  // A preview that can be imported, with or without consent, is work that leaving would drop.
  useUnsaved(preview !== null && !preview.errors.length, false);
  async function choose() {
    setBusy(true); setError(""); setComplete(false); setConfirm(false);
    try { setPreview(await api.chooseLegacyExport()); }
    catch { setPreview(null); setError(t("exportUnreadable")); }
    finally { setBusy(false); }
  }
  async function commit() {
    setBusy(true); setError("");
    try { await api.commitLegacyExport(); setComplete(true); setPreview(null); onImported(); }
    catch { setError(t("importAborted")); }
    finally { setBusy(false); }
  }
  return <section className="panel" aria-labelledby="migration-title"><div className="reading">
    <h2 id="migration-title">{t("importLibrary")}</h2>
    <p>{t("importFormatNotice")}</p>
    <p>{t("importPrivacyNotice")}</p>
    <button className="secondary" disabled={busy} onClick={choose}>{t("chooseExport")}</button>
    {error && <p role="alert">{error}</p>}
    {complete && <p role="status">{t("importComplete")}</p>}
    {preview && <div>
      <h2>{t("preview")}</h2>
      <p>{t("sourceRevision")}: {preview.revision}</p>
      <ul><li>{t("items")}: {preview.counts.catalog_items}</li><li>{t("patrons")}: {preview.counts.patrons}</li><li>{t("loans")}: {preview.counts.loans}</li><li>{t("settings")}: {preview.counts.app_settings}</li></ul>
      {preview.errors.length ? <div role="alert"><h2>{t("cannotImport")}</h2><ul>{preview.errors.map((issue, index) => <li key={index}>{legacyMessage(issue, language)}</li>)}</ul></div> : <>
        <p>{t("replacementNotice")}</p>
        <label><input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} /> {t("replacementConsent")}</label>
        <div><button className="primary" disabled={!confirm || busy} onClick={commit}>{t("confirmImport")}</button></div>
      </>}
    </div>}
  </div></section>;
}
