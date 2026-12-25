import { useRef, useState } from "react";
import { translate, type MessageKey } from "../../i18n";
import type { SectionProps } from "./section";

/** Closing and reopening years, and the yearly summary. */
export default function Closing({ api, overview, language, status, act }: SectionProps) {
  const t = (key: MessageKey) => translate(language, key);
  const inYear = (key: MessageKey, year: number) => translate(language, key, { year: String(year) });
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const { closableYear, reopenableYear } = overview;
  const save = () => void status.run(async () => { if (await api.exportSummary(Number(year), language)) status.setNotice("saved"); });
  const state = useRef<HTMLParagraphElement>(null);
  const change = (work: () => Promise<void>) => void act(work).then(() => state.current?.focus());
  const close = (closing: number) => { if (window.confirm(inYear("confirmCloseYear", closing))) change(() => api.closeYear(closing)); };
  const reopen = (reopening: number) => { if (window.confirm(inYear("confirmReopenYear", reopening))) change(() => api.reopenYear(reopening)); };
  return <>
    <section className="parity-panel" aria-labelledby="closing-title">
      <div className="reading">
      <h2 id="closing-title">{t("yearClosing")}</h2>
      <p ref={state} tabIndex={-1}>{reopenableYear === null ? t("nothingClosed") : inYear("closedThrough", reopenableYear)}</p>
      {closableYear === null && <p>{t("nothingToClose")}</p>}
      <div className="parity-actions">
        {reopenableYear !== null && <button type="button" disabled={status.busy} onClick={() => reopen(reopenableYear)}>{inYear("reopenYear", reopenableYear)}</button>}
        {closableYear !== null && <button type="button" disabled={status.busy} onClick={() => close(closableYear)}>{inYear("closeYear", closableYear)}</button>}
      </div>
      </div>
    </section>
    <section className="parity-panel" aria-labelledby="summary-title">
      <div className="reading">
      <h2 id="summary-title">{t("yearlySummary")}</h2>
      <div className="parity-grid">
        <label>{t("year")}<input type="number" min={1900} max={new Date().getFullYear()} value={year} onChange={event => setYear(event.target.value)}/></label>
      </div>
      <div className="parity-actions"><button type="button" disabled={status.busy || !year} onClick={save}>{t("savePdf")}</button></div>
      </div>
    </section>
  </>;
}
