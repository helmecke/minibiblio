import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { Book, ParityApi } from "../api";
import type { LoanPeriods, Patron } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { ignoreRepeat } from "../LoanRow";
import { searchMedia } from "../media-search";
import { spineColor } from "../spine";
import Status, { mediaStatus } from "../Status";
import { errorMessage } from "../validation";

/** What would be lent together: media in the order they were added, one period (null: the default) and one note. */
export type LendingDraft = { items: string[]; dueDays: number | null; note: string };
export const noLending: LendingDraft = { items: [], dueDays: null, note: "" };
const shownMatches = 6;

/** A copy that is retired, on loan, or not available cannot be lent. */
const lendable = (book: Book) => !book.retirement && !book.patron && mediaStatus(book) === "available";
/** Why the library refused a medium, as it looks after reloading. */
function refusalKey(book: Book | undefined): MessageKey {
  if (book?.retirement) return "lendRetired";
  if (book?.patron || book?.status === "borrowed") return "lendOnLoan";
  return book?.status === "damaged" ? "lendDamaged" : book?.status === "lost" ? "lendLost" : book?.status === "reserved" ? "lendReserved" : "lendUnavailable";
}

export default function Lending({ person, books, draft, onDraft, api, language, onLent, onPatronError }: {
  person: Patron & { id: string }; books: Book[]; draft: LendingDraft; onDraft: (draft: LendingDraft) => void;
  api: ParityApi; language: Language;
  /** Reloads the media and loans, after a lending or a refused one. */
  onLent: () => Promise<void>;
  /** The person may have stopped being allowed to borrow. */
  onPatronError: () => void;
}) {
  const t = (key: MessageKey) => translate(language, key);
  const [query, setQuery] = useState("");
  const [periods, setPeriods] = useState<LoanPeriods | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ itemId: string; title: string } | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [lent, setLent] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    api.getSettings().then(settings => { if (active) setPeriods(settings); }).catch(() => { if (active) setError("loadFailed"); });
    return () => { active = false; };
  }, [api]);

  const matches = query.trim() ? searchMedia(books, query) : [];
  const collected = draft.items.flatMap(id => books.find(book => book.id === id) ?? []);
  const name = `${person.first_name} ${person.last_name}`;
  function change(next: Partial<LendingDraft>) {
    setRefused(null); setError(null); setLent(0);
    onDraft({ ...draft, ...next });
  }
  /** Back to the search, with its text selected: the next medium is typed straight away. */
  function searchAgain() { search.current?.focus(); search.current?.select(); }
  async function lend() {
    if (!periods) return;
    setBusy(true); setRefused(null); setError(null); setLent(0);
    try {
      const refusal = await window.library!.checkoutMany(draft.items, person.id, { dueDays: draft.dueDays ?? periods.default_period, notes: draft.note });
      // Reloaded first: the reason is read from the medium as it is now.
      await onLent();
      if (refusal) setRefused({ itemId: refusal.itemId, title: books.find(book => book.id === refusal.itemId)?.title ?? "" });
      else { setLent(draft.items.length); setQuery(""); onDraft(noLending); search.current?.focus(); }
    } catch (e) {
      const message = errorMessage(e, "loanFailed");
      setError(message);
      if (message === "errorPatron") onPatronError();
    } finally { setBusy(false); }
  }

  const reason = refused && translate(language, refusalKey(books.find(book => book.id === refused.itemId)), { title: refused.title });
  return <div className="catalog-panel lending">
    <h2>{t("lendMedia")}</h2>
    <div className="lending-body">
      {lent > 0 && <p className="lending-done" role="status">{translate(language, lent === 1 ? "lentOne" : "lentMany", { count: String(lent), person: name })}</p>}
      {person.status !== "active" ? <>
        {error && <p className="lending-error" role="alert">{t(error)}</p>}
        <p className="none">{t("onlyActiveBorrow")}</p>
      </> : <>
        <label className="search">
          <Search size={18} aria-hidden="true"/>
          <span className="sr-only">{t("searchToLend")}</span>
          <input ref={search} value={query} onChange={event => setQuery(event.target.value)} placeholder={t("lendingPlaceholder")}/>
        </label>
        {matches.length > 0 && <ul className="media-lines matches" aria-label={t("matches")}>{matches.slice(0, shownMatches).map(book => {
          const added = draft.items.includes(book.id);
          return <li key={book.id}>
            <span className={`spine ${spineColor(book.category)}`} aria-hidden="true"/>
            <span className="medium"><strong>{book.title}</strong><small>{[book.author, book.catalogId ?? book.id].filter(Boolean).join(" · ")}</small></span>
            <Status book={book} language={language}/>
            <button className="secondary" aria-label={translate(language, added ? "addedRow" : "addRow", { title: book.title })} disabled={added || !lendable(book)} onKeyDown={ignoreRepeat} onClick={() => { change({ items: [...draft.items, book.id] }); searchAgain(); }}>{t(added ? "added" : "add")}</button>
          </li>;
        })}</ul>}
        {matches.length > shownMatches && <p className="none">{t("moreMatches")}</p>}
        {query.trim() && matches.length === 0 && <p className="none">{t("noMatchingItems")}</p>}
        {collected.length > 0 && <>
          <h3>{t("toLend")}</h3>
          <ul className="media-lines" aria-label={t("toLend")}>{collected.map(book => <li key={book.id}>
            <span className={`spine ${spineColor(book.category)}`} aria-hidden="true"/>
            <span className="medium"><strong>{book.title}</strong><small>{[book.author, book.catalogId ?? book.id].filter(Boolean).join(" · ")}</small></span>
            <Status book={book} language={language}/>
            <button className="row-arrow" aria-label={translate(language, "removeRow", { title: book.title })} disabled={busy} onKeyDown={ignoreRepeat} onClick={event => {
              // The second click of a double click meets the next medium, once the list has moved up.
              if (event.detail > 1) return;
              change({ items: draft.items.filter(id => id !== book.id) }); searchAgain();
            }}><X size={16}/></button>
          </li>)}</ul>
          <div className="lending-terms">
            <label className="field">{t("loanPeriod")}<select value={draft.dueDays ?? periods?.default_period ?? ""} onChange={event => { const days = Number(event.target.value); change({ dueDays: days === periods?.default_period ? null : days }); }}>{periods?.available_periods.map(days => <option key={days} value={days}>{days} {t("days")}</option>)}</select></label>
            <label className="field">{t("notes")}<textarea rows={1} maxLength={10000} value={draft.note} onChange={event => change({ note: event.target.value })}/></label>
          </div>
        </>}
        {(reason || error) && <p className="lending-error" role="alert">{reason ?? t(error!)}</p>}
        {collected.length > 0 && <button className="primary" disabled={busy || !periods} onKeyDown={ignoreRepeat} onClick={event => { if (event.detail <= 1) void lend(); }}>{translate(language, collected.length === 1 ? "lendOne" : "lendMany", { count: String(collected.length) })}</button>}
      </>}
    </div>
  </div>;
}
