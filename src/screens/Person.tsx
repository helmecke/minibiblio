import { useEffect, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import type { Book } from "../api";
import { isOpenLoan, localDate, type Patron, type PatronLoan } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import LoanRow, { type LoanActions } from "../LoanRow";
import { openLoans } from "../loans";
import { spineColor } from "../spine";
import { wrapTitle } from "../wrap-title";

export default function Person({ lending, person, books, loans, onLoans, onLoadError, revision, language, actions, saving, onBack, onEdit, onDelete }: {
  person: Patron & { id: string }; books: Book[];
  /** The section that lends several media. */
  lending: ReactNode;
  /** Every loan of the person; null while the first load runs. */
  loans: PatronLoan[] | null; onLoans: (loans: PatronLoan[]) => void; onLoadError: () => void;
  /** Changes with every change to loans. */
  revision: number; language: Language; actions: LoanActions; saving: boolean;
  onBack: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const t = (key: MessageKey) => translate(language, key);
  useEffect(() => {
    let active = true;
    window.library!.listPatronLoans(person.id).then(result => { if (active) onLoans(result); }).catch(() => { if (active) onLoadError(); });
    return () => { active = false; };
  }, [person.id, revision]);
  // The rows come from the media, so that a return or an extension shows at once and in the order of Loans.
  const open = new Set(loans?.filter(loan => isOpenLoan(loan.status)).map(loan => loan.itemId));
  const current = openLoans(books.filter(book => open.has(book.id)));
  const past = loans?.filter(loan => !isOpenLoan(loan.status)) ?? [];
  return <section className="person">
    <div className="details person-head">
      <button className="back" onClick={onBack}><ArrowLeft size={16}/> {t("backTo")} {t("patrons")}</button>
      <div className="eyebrow">{t("personEyebrow")} · {person.membership_id}</div>
      <h1>{person.first_name} {person.last_name}</h1>
      <div className="person-actions">
        <span className={`status ${person.status === "active" ? "" : person.status === "suspended" ? "overdue" : "retired"}`}><span/> {t(person.status)}</span>
        <button className="secondary" onClick={onEdit}>{t("edit")}</button>
        <button className="secondary" disabled={saving} onClick={onDelete}>{t("remove")}</button>
      </div>
      <div className="facts">
        {(["email", "phone", "address", "birthdate"] as const).map(key => <div key={key}><span>{t(key)}</span><strong>{person[key]}</strong></div>)}
      </div>
    </div>
    <div className="catalog-panel">
      <h2>{t("currentLoans")}</h2>
      {current.length > 0 && <div className="table-wrap"><table><thead><tr><th>{t("itemColumn")}</th><th>{t("dueColumn")}</th><th>{t("statusColumn")}</th><th><span className="sr-only">{t("actions")}</span></th></tr></thead>
        <tbody>{current.map(item => <LoanRow key={item.id} item={item} language={language} {...actions}/>)}</tbody></table></div>}
      {loans && current.length === 0 && <p className="none">{t("noCurrentLoans")}</p>}
    </div>
    {lending}
    <div className="catalog-panel">
      <h2>{t("pastLoans")}</h2>
      {past.length > 0 && <div className="table-wrap"><table><thead><tr><th>{t("itemColumn")}</th><th>{t("loanedColumn")}</th><th>{t("dueColumn")}</th><th>{t("returnedColumn")}</th></tr></thead>
        <tbody>{past.map(loan => <tr key={loan.loan_id}>
          <td><button className="book-link" onClick={() => actions.onOpen(loan.itemId)}><span className={`spine ${spineColor(books.find(book => book.id === loan.itemId)?.category ?? "")}`} aria-hidden="true"/><span><strong>{wrapTitle(loan.title)}</strong><small>{loan.author}</small></span></button></td>
          <td className="due">{localDate(loan.checkout_date)}</td>
          <td className="due">{loan.due_date && localDate(loan.due_date)}</td>
          <td className="due">{loan.status === "lost" ? t("lost") : loan.return_date && localDate(loan.return_date)}</td>
        </tr>)}</tbody></table></div>}
      {loans && past.length === 0 && <p className="none">{t("noPastLoans")}</p>}
    </div>
  </section>;
}
