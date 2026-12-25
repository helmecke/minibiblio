import { useState } from "react";
import { translate, type MessageKey } from "../../i18n";
import type { SectionProps } from "./section";

/** The yearly summary of the Acquisitions tool. */
export default function Closing({ api, language, status }: SectionProps) {
  const t = (key: MessageKey) => translate(language, key);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const save = () => void status.run(async () => { if (await api.exportSummary(Number(year), language)) status.setNotice("saved"); });
  return <section className="parity-panel" aria-labelledby="summary-title">
    <h2 id="summary-title">{t("yearlySummary")}</h2>
    <div className="parity-grid">
      <label>{t("year")}<input type="number" min={1900} max={new Date().getFullYear()} value={year} onChange={event => setYear(event.target.value)}/></label>
    </div>
    <div className="parity-actions"><button type="button" disabled={status.busy || !year} onClick={save}>{t("savePdf")}</button></div>
  </section>;
}
