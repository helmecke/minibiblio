import type { KeyboardEvent } from "react";
import type { Book } from "./api";
import { localDate } from "./domain";
import { translate, type Language } from "./i18n";
import { openLoan } from "./loans";
import { spineColor } from "./spine";
import Status from "./Status";
import { wrapTitle } from "./wrap-title";

/** A held key acts once: its repeats never reach the button that has taken the focus meanwhile. */
export function ignoreRepeat(event: KeyboardEvent) {
  if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
}

export type LoanActions = {
  busy: boolean;
  onOpen: (id: string) => void;
  onExtend: (item: Book, trigger: HTMLElement) => void;
  onReturn: (item: Book) => void;
};

/** One open loan, in Loans and on the person page. */
export default function LoanRow({ item, borrower, language, busy, onOpen, onExtend, onReturn }: LoanActions & { item: Book; borrower?: boolean; language: Language }) {
  const loan = openLoan(item)!;
  return <tr>
    <td><button className="book-link" onClick={() => onOpen(item.id)}><span className={`spine ${spineColor(item.category)}`} aria-hidden="true"/><span><strong>{wrapTitle(item.title)}</strong><small>{[item.author, item.year].filter(Boolean).join(" · ")}</small></span></button></td>
    {borrower && <td className="borrower">{loan.patron}</td>}
    <td className="due">{loan.dueDate && localDate(loan.dueDate)}</td>
    <td><Status book={item} language={language}/></td>
    {/* The second click of a double click can meet the next loan's button, once the list has moved. */}
    <td className="row-actions">
      <button className="secondary" aria-label={translate(language, "extendRow", { title: item.title })} disabled={busy} onKeyDown={ignoreRepeat} onClick={event => { if (event.detail <= 1) onExtend(item, event.currentTarget); }}>{translate(language, "extend")}</button>
      <button className="secondary" aria-label={translate(language, "returnRow", { title: item.title })} disabled={busy} onKeyDown={ignoreRepeat} onClick={event => { if (event.detail <= 1) onReturn(item); }}>{translate(language, "returnShort")}</button>
    </td>
  </tr>;
}
