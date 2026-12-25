import type { RefObject } from "react";
import { Search } from "lucide-react";
import type { Book } from "../api";
import { translate, type Language, type MessageKey } from "../i18n";
import LoanRow, { type LoanActions } from "../LoanRow";
import { openLoans } from "../loans";

export default function Loans({ books, query, onQuery, language, browserMode, ...actions }: LoanActions & {
  books: Book[]; query: string; onQuery: (query: string) => void; language: Language; browserMode: boolean;
}) {
  const t = (key: MessageKey) => translate(language, key);
  const found = openLoans(books, query);
  return <section className="catalog-panel loans">
    <div className="catalog-top">
      <div>
        <h2>{t("currentLoans")}</h2>
        <p>{found.length} {t(found.length === 1 ? "loanCountOne" : "loanCountMany")} {t("shown")}{browserMode && <> · {t("sampleLoans")}</>}</p>
      </div>
      <label className="search">
        <Search size={18} aria-hidden="true"/>
        <span className="sr-only">{t("searchLoans")}</span>
        <input value={query} onChange={event => onQuery(event.target.value)} placeholder={t("searchPlaceholder")} />
      </label>
    </div>
    <div className="table-wrap"><table><thead><tr><th>{t("itemColumn")}</th><th>{t("borrowerColumn")}</th><th>{t("dueColumn")}</th><th>{t("statusColumn")}</th><th><span className="sr-only">{t("actions")}</span></th></tr></thead>
      <tbody>{found.map(item => <LoanRow key={item.id} item={item} borrower language={language} {...actions}/>)}</tbody></table>
      {found.length === 0 && <div className="empty">{t(openLoans(books).length ? "noMatchingLoans" : "noOpenLoans")}</div>}
    </div>
  </section>;
}
