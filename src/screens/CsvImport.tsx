import { useEffect, useState } from "react";
import type { ParityApi } from "../api";
import type { CsvPreview, CsvResult, DuplicateHandling } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { csvMessage } from "../validation";
import { useUnsaved } from "../unsaved";
import { Screen, useScreenStatus } from "./Screen";

export default function CsvImport({ api, language }: { api: ParityApi; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const [file, setFile] = useState<File | null>(null);
  // Counts the choices of a file: another file can have the same name, size and time.
  const [selection, setSelection] = useState(0);
  // With the bytes it was read from: they are what is imported, whatever has happened to the file since.
  const [preview, setPreview] = useState<(CsvPreview & { bytes: Uint8Array }) | null>(null);
  const [result, setResult] = useState<CsvResult | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateHandling>("skip");
  const [importLanguage, setImportLanguage] = useState("German");
  const [importRetired, setImportRetired] = useState(false);
  // A choice for one export, so it is not input that leaving would lose.
  const [includeRetired, setIncludeRetired] = useState(false);
  const retiredRows = preview?.rows.filter(row => row.retired).length ?? 0;
  // What an import would read: the chosen file and its options. An imported choice is saved.
  const chosen = { file: file && selection, duplicates, importLanguage, importRetired };
  const [imported, setImported] = useState<typeof chosen>({ file: null, duplicates: "skip", importLanguage: "German", importRetired: false });
  useUnsaved(chosen, imported);
  const reset = () => { setPreview(null); setResult(null); };
  useEffect(reset, [language]);
  return <Screen language={language} status={status}>
    <section className="parity-panel">
      <div className="reading">
        <h2 className="section-heading">{t("exportHeading")}</h2>
        <label><input type="checkbox" disabled={status.busy} checked={includeRetired} onChange={e => setIncludeRetired(e.target.checked)}/>{t("includeRetired")}</label>
        <p>{t("exportNotice")}</p>
        <div className="parity-actions"><button disabled={status.busy} onClick={() => void status.run(async () => {
          const saved = await api.exportCsv(includeRetired, language);
          if (saved !== "cancelled") status.setNotice(saved === "saved" ? "csvExported" : "csvExportedTooLarge");
        })}>{t("exportCatalog")}</button></div>
      </div>
    </section>
    <section className="parity-panel">
      <div className="reading">
      <h2 className="section-heading">{t("importHeading")}</h2>
      <label>{t("csvFile")}<input disabled={status.busy} type="file" accept=".csv,text/csv" onChange={e => { setFile(e.target.files?.[0] ?? null); setSelection(count => count + 1); setImportRetired(false); reset(); }}/></label>
      <div className="parity-actions"><button disabled={status.busy || !file} onClick={() => { if (file) void status.run(async () => {
        reset();
        const bytes = new Uint8Array(await file.arrayBuffer());
        setPreview({ ...await api.previewCsv(bytes), bytes });
      }); }}>{t("preview")}</button></div>
      </div>
      {preview && <>
        <p>{t("rows")}: {preview.total_rows} · {t("valid")}: {preview.valid_rows} · {t("warning")}: {preview.warning_rows} · {t("error")}: {preview.error_rows}</p>
        <p>{preview.columns_detected.join(", ")}</p>
        {retiredRows > 0 && <p>{translate(language, "csvRetiredRows", { count: String(retiredRows) })}</p>}
        <div className="parity-table"><table>
          <thead><tr><th>#</th><th>{t("title")}</th><th>{t("author")}</th><th>{t("status")}</th><th>{t("details")}</th></tr></thead>
          <tbody>{preview.rows.map(row => <tr key={row.row_number}><td>{row.row_number}</td><td>{row.title}</td><td>{row.author}</td><td>{t(row.status)}</td><td>{[...[...row.errors, ...row.warnings].map(value => csvMessage(value, language)), ...(row.duplicate ? [t("duplicateCatalogId")] : [])].join("; ")}</td></tr>)}</tbody>
        </table></div>
        <div className="reading">
        <div className="parity-grid">
          <label>{t("duplicates")}<select value={duplicates} onChange={e => setDuplicates(e.target.value as DuplicateHandling)}>{(["skip", "update"] as const).map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label>
          <label>{t("importLanguage")}<input value={importLanguage} onChange={e => setImportLanguage(e.target.value)}/></label>
        </div>
        <p role="status">{duplicates === "update" && translate(language, "csvOverwritten", { details: preview.details.map(t).join(", ") })}</p>
        {retiredRows > 0 && <label><input type="checkbox" disabled={status.busy} checked={importRetired} onChange={e => setImportRetired(e.target.checked)}/>{t("importRetired")}</label>}
        <div className="parity-actions"><button disabled={status.busy} onClick={() => { void status.run(async () => { setResult(await api.importCsv(preview.bytes, { duplicate_handling: duplicates, default_language: importLanguage, import_retired: importRetired })); setPreview(null); setImported(chosen); }); }}>{t("import")}</button></div>
        </div>
      </>}
      {result && <div role="status">
        <h2>{t("importResult")}</h2>
        <p>{t("imported")}: {result.success_count} · {t("skipped")}: {result.skipped_count} · {t("updated")}: {result.updated_count} · {t("error")}: {result.error_count}</p>
        {result.errors.map((e, i) => <p key={i}>{t("rows")} {e.row_number}: {e.error.split("; ").map(value => csvMessage(value, language)).join("; ")}</p>)}
      </div>}
    </section>
  </Screen>;
}
