import { useState } from "react";
import type { ParityApi } from "../api";
import { localDate, type Patron, type Report } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { loanStatusKeys } from "../validation";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

export default function Reports({ api, language }: { api: ParityApi; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const [patrons, setPatrons] = useState<Patron[]>([]);
  const [type, setType] = useState<"patron" | "yearly">("patron");
  const [patronId, setPatronId] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [report, setReport] = useState<Report | null>(null);
  useLoaded(api, source => source.listPatrons(), setPatrons, status.setError);
  return <Screen language={language} status={status}>
    <section className="parity-panel">
      <div className="reading">
      <div className="parity-grid">
        <label>{t("reports")}<select value={type} onChange={e => { setType(e.target.value as "patron" | "yearly"); setReport(null); }}><option value="patron">{t("patronHistory")}</option><option value="yearly">{t("yearly")}</option></select></label>
        {type === "patron"
          ? <label>{t("patrons")}<select value={patronId} onChange={e => { setPatronId(e.target.value); setReport(null); }}><option value="">{t("select")}</option>{patrons.map(p => <option key={p.id} value={p.id}>{p.first_name} {p.last_name} · {p.membership_id}</option>)}</select></label>
          : <label>{t("year")}<input type="number" min="1" value={year} onChange={e => { setYear(Number(e.target.value)); setReport(null); }}/></label>}
      </div>
      <div className="parity-actions"><button disabled={status.busy || (type === "patron" && !patronId) || (type === "yearly" && year < 1)} onClick={() => void status.run(async () => { setReport(null); setReport(await api.getReport(type === "patron" ? { type: "patron", patronId } : { type: "yearly", year })); })}>{t("show")}</button></div>
      </div>
      {report?.type === "patron" && <>
        <h2>{report.patron_name}</h2>
        <p>{t("totalLoans")}: {report.total_loans} · {t("activeLoans")}: {report.active_loans}</p>
        <div className="parity-table"><table>
          <thead><tr><th>{t("title")}</th><th>{t("checkedOutColumn")}</th><th>{t("due")}</th><th>{t("returned")}</th><th>{t("status")}</th></tr></thead>
          <tbody>{report.loans.map(l => <tr key={l.loan_id}><td>{l.title} ({l.catalog_id})</td><td>{l.checkout_date.slice(0, 10)}</td><td>{localDate(l.due_date)}</td><td>{l.return_date?.slice(0, 10) ?? "—"}</td><td><span className={l.status === "overdue" ? "overdue-mark" : undefined}>{t(loanStatusKeys[l.status] ?? l.status as MessageKey)}</span></td></tr>)}</tbody>
        </table></div>
      </>}
      {report?.type === "yearly" && <>
        <h2>{report.year}</h2>
        <p>{t("totalLoans")}: {report.total_loans} · {t("uniqueItems")}: {report.unique_books} · {t("uniquePatrons")}: {report.unique_patrons}</p>
        <h2>{t("monthlyLoans")}</h2>
        <ul>{report.monthly_breakdown.map(m => <li key={m.month}>{m.month}: {m.count}</li>)}</ul>
        <h2>{t("mostBorrowed")}</h2>
        <ul>{report.top_borrowed_books.map(b => <li key={b.item_id}>{b.title}: {b.loan_count}</li>)}</ul>
      </>}
    </section>
  </Screen>;
}
