import { useState, type FormEvent } from "react";
import type { ParityApi } from "../api";
import { exceedsMaximum, isLoanPeriods, type Settings } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { useUnsaved } from "../unsaved";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

const numberFields = [["last_number", "lastNumber", 0], ["last_year", "lastYear", 0], ["default_period", "defaultPeriod", 1], ["extension_period", "extension", 1]] as const;

/** Catalog numbering and loan periods, plus backup and restore. */
export default function SettingsScreen({ api, language, onRestored }: { api: ParityApi; language: Language; onRestored: () => void }) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [periods, setPeriods] = useState("");
  const [nextId, setNextId] = useState("");
  /** What was last loaded, saved or restored. */
  const [stored, setStored] = useState<{ settings: Settings; periods: string } | null>(null);
  useUnsaved(settings && { settings, periods }, stored);
  const show = (value: Settings) => {
    const text = value.available_periods.join(", ");
    setSettings(value); setPeriods(text); setStored({ settings: value, periods: text });
  };
  useLoaded(api, source => source.getSettings(), show, status.setError);
  const change = (value: Settings) => { setNextId(""); setSettings(value); };
  function save(event: FormEvent, current: Settings) {
    event.preventDefault();
    const values = periods.split(",").map(s => s.trim());
    const next = { ...current, available_periods: values.map(Number) };
    if (values.some(s => !/^\d+$/.test(s)) || !isLoanPeriods(next)) { status.setError("invalidPeriods"); return; }
    if (exceedsMaximum(next)) { status.setError("periodTooLong"); return; }
    void status.run(async () => { await api.saveSettings(next); setSettings(next); setStored({ settings: next, periods }); status.setNotice("saved"); });
  }
  const backup = () => void status.run(async () => { if (await api.backup(language)) status.setNotice("backupDone"); });
  const restore = () => {
    if (window.confirm(t("restoreConfirm"))) void status.run(async () => {
      if (await api.restore(language)) { onRestored(); show(await api.getSettings()); status.setNotice("restoreDone"); }
    });
  };
  return <Screen language={language} status={status}>
    {settings && <section className="parity-panel"><form className="parity-form" onSubmit={e => save(e, settings)}>
      <div className="parity-grid">
        <label>{t("format")}<input required value={settings.format} onChange={e => change({ ...settings, format: e.target.value })}/></label>
        {numberFields.map(([field, label, min]) => <label key={field}>{t(label)}<input type="number" min={min} required value={settings[field]} onChange={e => change({ ...settings, [field]: Number(e.target.value) })}/></label>)}
        <label>{t("availablePeriods")}<input required value={periods} onChange={e => setPeriods(e.target.value)}/></label>
      </div>
      <div className="parity-actions">
        <button type="button" disabled={status.busy} onClick={() => void status.run(async () => { setNextId(""); setNextId((await api.previewCatalogId(settings)).next_id); })}>{t("previewCatalogId")}</button>
        <button disabled={status.busy}>{t("save")}</button>
      </div>
      {nextId && <p role="status">{t("nextCatalogId")}: <strong>{nextId}</strong></p>}
      <hr />
      <div className="parity-actions plain">
        <button type="button" disabled={status.busy} onClick={backup}>{t("backup")}</button>
        <button type="button" disabled={status.busy} onClick={restore}>{t("restore")}</button>
      </div>
    </form></section>}
  </Screen>;
}
