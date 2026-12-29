import { useEffect, useRef, useState, type FormEvent } from "react";
import { Archive, BookUp, CheckCheck, CircleCheck, CircleQuestionMark, Files, MapPinOff, SearchX, TriangleAlert } from "lucide-react";
import type { StocktakeBridge } from "../api";
import { localDate } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { ignoreRepeat } from "../LoanRow";
import { errorMessage } from "../validation";
import { compareDue, compareShelf, scopeKinds, shelfOrders, type LentCopy, type Outcome, type Reason, type RunningStocktake, type ScanResult, type Scope, type ShelfOrder, type StocktakeCopy, type StocktakeOverview, type Warning } from "../stocktake";
import { Screen, useScreenStatus, type ScreenStatus } from "./Screen";

const scopeLabels: Record<Scope["kind"], MessageKey> = { all: "scopeAll", location: "location", category: "category" };

/** How many outcomes the screen keeps. */
const KEPT = 20;
/** One entry as the screen shows it; "failed" is one that could not be recorded. */
type Entry = { key: number; outcome: Outcome | "failed"; entry: string; copies: ScanResult["copies"] };
/** Text, icon and status colour of every outcome: colour is never the only sign. */
const outcomes: Record<Entry["outcome"], { label: MessageKey; icon: typeof CircleCheck; tone: "ok" | "info" | "warn" | "bad" }> = {
  seen: { label: "outcomeSeen", icon: CircleCheck, tone: "ok" },
  alreadySeen: { label: "outcomeAlreadySeen", icon: CheckCheck, tone: "info" },
  onLoan: { label: "outcomeOnLoan", icon: BookUp, tone: "warn" },
  outside: { label: "outcomeOutside", icon: MapPinOff, tone: "warn" },
  retired: { label: "retired", icon: Archive, tone: "bad" },
  lost: { label: "outcomeLost", icon: SearchX, tone: "bad" },
  unknown: { label: "outcomeUnknown", icon: CircleQuestionMark, tone: "bad" },
  ambiguous: { label: "outcomeAmbiguous", icon: Files, tone: "bad" },
  failed: { label: "outcomeFailed", icon: TriangleAlert, tone: "bad" }
};
const views = [["scan", "stocktakeScan"], ["notSeen", "stocktakeNotSeen"], ["onLoan", "onLoan"]] as const;
type View = (typeof views)[number][0];
const orderLabels: Record<ShelfOrder, MessageKey> = { location: "location", callNumber: "call_number" };
const reasonLabels: Record<Reason, MessageKey> = { retired: "retired", lost: "reasonMarkedLost", onLoan: "outcomeOnLoan", outside: "outcomeOutside" };

/** A scope as staff chose it, such as "Location: Cellar". */
export function scopeText({ kind, value }: Scope, language: Language): string {
  return kind === "all" ? translate(language, "scopeAll") : `${translate(language, scopeLabels[kind])}: ${value}`;
}

export default function Stocktake({ api, language, revision }: { api: StocktakeBridge; language: Language; revision: number }) {
  const status = useScreenStatus(language);
  const [overview, setOverview] = useState<StocktakeOverview | null>(null);
  const load = () => api.overview().then(setOverview);
  // Again after every change to loans, such as an undone return.
  useEffect(() => { load().catch(() => status.setError("loadFailed")); }, [api, revision]);
  /** One entry. The counts and warnings it returns are shown at once; the lists are read when they are opened. */
  async function scan(runId: string, entry: string): Promise<ScanResult | null> {
    try {
      const result = await api.scan(runId, entry);
      if (result) setOverview(current => current?.running?.id === runId ? { ...current, running: { ...current.running, counts: result.counts, warnings: result.warnings } } : current);
      return result;
    } catch (error) {
      status.setError(errorMessage(error, "failed"));
      void load().catch(() => status.setError("loadFailed"));
      throw error;
    }
  }
  /** An action, after which the screen shows how the stocktake is now, also when it was refused. */
  const act = (work: () => Promise<void>) => void status.run(async () => {
    try { await work(); } finally { await load(); }
  });
  return <Screen language={language} status={status}>
    {overview && (overview.running
      ? <Running key={overview.running.id} run={overview.running} status={status} language={language} onScan={scan} onRefresh={() => load().catch(error => { status.setError("loadFailed"); throw error; })} onCancel={id => act(() => api.cancel(id))}/>
      : <StartForm overview={overview} status={status} language={language} onStart={scope => act(() => api.start(scope))}/>)}
  </Screen>;
}

function StartForm({ overview, status, language, onStart }: { overview: StocktakeOverview; status: ScreenStatus; language: Language; onStart: (scope: Scope) => void }) {
  const t = (key: MessageKey) => translate(language, key);
  const [kind, setKind] = useState<Scope["kind"]>("all");
  const [chosen, setChosen] = useState("");
  const values = kind === "location" ? overview.locations : kind === "category" ? overview.categories : [];
  const value = values.includes(chosen) ? chosen : values[0] ?? "";
  function start(event: FormEvent) {
    event.preventDefault();
    onStart({ kind, value });
  }
  return <section className="parity-panel"><form className="parity-form" onSubmit={start}>
    <div className="parity-grid">
      <label>{t("stocktakeScope")}<select value={kind} onChange={event => { setKind(event.target.value as Scope["kind"]); setChosen(""); }}>
        {scopeKinds.map(option => <option key={option} value={option}>{t(scopeLabels[option])}</option>)}
      </select></label>
      {kind !== "all" && <label>{t(scopeLabels[kind])}<select value={value} onChange={event => setChosen(event.target.value)}>
        {values.map(option => <option key={option} value={option}>{option}</option>)}
      </select></label>}
    </div>
    <div className="parity-actions">
      <button disabled={status.busy || (kind !== "all" && !value)} onKeyDown={ignoreRepeat}>{t("stocktakeStart")}</button>
    </div>
  </form></section>;
}

function Running({ run, status, language, onScan, onRefresh, onCancel }: {
  run: RunningStocktake; status: ScreenStatus; language: Language;
  onScan: (runId: string, entry: string) => Promise<ScanResult | null>; onRefresh: () => Promise<void>; onCancel: (runId: string) => void;
}) {
  const t = (key: MessageKey) => translate(language, key);
  const { counts } = run;
  const [view, setView] = useState<View>("scan");
  const [order, setOrder] = useState<ShelfOrder>("location");
  /** The view asked for last, which a reply that comes late must not override. */
  const wanted = useRef<View>("scan");
  /** A list is read before it is shown, as entries change only the counts and warnings: it is never out of date. */
  function open(next: View) {
    wanted.current = next;
    if (next === "scan") return setView(next);
    onRefresh().then(() => { if (wanted.current === next) setView(next); }, () => {});
  }
  /** The latest first, kept while the stocktake is on screen. */
  const [entries, setEntries] = useState<Entry[]>([]);
  const sequence = useRef(0);
  const show = (entry: Omit<Entry, "key">) => setEntries(current => [{ ...entry, key: ++sequence.current }, ...current].slice(0, KEPT));
  // Calls are answered in the order they were made, so the list keeps the order of the entries.
  const enter = (entry: string) => void onScan(run.id, entry).then(result => { if (result) show(result); }, () => show({ outcome: "failed", entry, copies: [] }));
  return <div className="stocktake">
    <section className="parity-panel stocktake-head">
      <div>
        <h2>{scopeText(run.scope, language)}</h2>
        <p>{translate(language, "stocktakeStarted", { date: localDate(run.startedAt) })}</p>
        <p className="stocktake-progress">
          <strong>{translate(language, "stocktakeSeenOf", { seen: String(counts.seen), expected: String(counts.expected) })}</strong>
          <span>{translate(language, "stocktakeOnLoanCount", { count: String(counts.onLoan) })}</span>
          <span>{translate(language, "stocktakeMissingCount", { count: String(counts.missing) })}</span>
        </p>
        <progress value={counts.seen} max={counts.expected || 1} aria-label={translate(language, "stocktakeSeenOf", { seen: String(counts.seen), expected: String(counts.expected) })}/>
      </div>
      <div className="parity-actions plain">
        <button type="button" disabled={status.busy} onKeyDown={ignoreRepeat} onClick={event => { if (event.detail <= 1 && window.confirm(t("stocktakeCancelConfirm"))) onCancel(run.id); }}>{t("stocktakeCancel")}</button>
      </div>
    </section>
    <div className="parity-tabs" role="group" aria-label={t("stocktakeViews")}>
      {views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => open(key)}>{t(label)}</button>)}
    </div>
    {view === "scan" ? <ScanView entries={entries} warnings={run.warnings} language={language} onEnter={enter}/>
      : view === "notSeen" ? <NotSeen copies={run.notSeen} order={order} onOrder={setOrder} language={language}/>
        : <OnLoan copies={run.onLoan} language={language}/>}
  </div>;
}

/**
 * Typed input reaches `field` wherever the focus is. A scanner types like a keyboard and nobody may be looking: what it
 * types after a click elsewhere must not be lost, and its Enter must not press whatever button has the focus.
 */
function useKeepTyping(field: { current: HTMLInputElement | null }) {
  useEffect(() => {
    const input = field.current!;
    input.focus({ preventScroll: true });
    const elsewhere = (target: EventTarget | null) => target instanceof Element && target !== input && !target.closest("input, textarea, select, [role=dialog]");
    function redirect(event: KeyboardEvent) {
      if (!elsewhere(event.target)) return;
      const key = event.key, paste = (event.ctrlKey || event.metaKey) && key.toLowerCase() === "v";
      // AltGr, which types characters such as "@" on a German keyboard, reports Ctrl and Alt on Windows.
      const shortcut = (event.ctrlKey || event.metaKey || event.altKey) && !event.getModifierState("AltGraph");
      // Space presses a focused button. "Unidentified" is how some programs that type for a scanner report a character.
      const typed = !shortcut && (key === "Unidentified" || key === "Process" || (key.length === 1 && !(key === " " && (event.target as Element).closest("button, a, summary"))));
      if (typed || paste) input.focus();
    }
    function back(event: MouseEvent) {
      // A button pressed by keyboard keeps the focus; the next character brings it back.
      if (event.detail && elsewhere(event.target) && !window.getSelection()?.toString()) input.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", redirect, true);
    document.addEventListener("click", back);
    return () => { window.removeEventListener("keydown", redirect, true); document.removeEventListener("click", back); };
  }, []);
}

function ScanView({ entries, warnings, language, onEnter }: { entries: Entry[]; warnings: Warning[]; language: Language; onEnter: (entry: string) => void }) {
  const t = (key: MessageKey) => translate(language, key);
  const field = useRef<HTMLInputElement>(null);
  useKeepTyping(field);
  const [latest, ...earlier] = entries;
  /** Takes the value and empties the field at once, so that the next entry never joins this one. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const entry = field.current!.value;
    field.current!.value = "";
    if (entry.trim()) onEnter(entry);
  }
  return <>
    <section className="parity-panel">
      <form className="scan-form" onSubmit={submit}>
        {/* Never disabled and not controlled by React: a scanner types faster than a reply comes. */}
        <label>{t("itemNumberColumn")}<input ref={field} autoComplete="off" spellCheck={false}/></label>
      </form>
      <div className="latest-outcome" role="status" aria-atomic="true">
        {/* A new element for every entry, so that the same outcome twice is announced twice. */}
        {latest && <Result key={latest.key} result={latest} language={language}/>}
      </div>
      {earlier.length > 0 && <ol className="earlier-outcomes" aria-label={t("stocktakeEarlier")}>
        {earlier.map(result => <li key={result.key}><Result result={result} language={language}/></li>)}
      </ol>}
    </section>
    <section className="parity-panel" aria-labelledby="stocktake-warnings">
      <h2 id="stocktake-warnings">{t("stocktakeWarnings")}</h2>
      {warnings.length ? <div className="parity-table stocktake-table"><table>
        <thead><tr><th>{t("title")}</th><th>{t("itemNumberColumn")}</th><th>{t("location")}</th><th>{t("stocktakeNotes")}</th></tr></thead>
        <tbody>{warnings.map(copy => <tr key={copy.id}><td>{copy.title}</td><td className="number">{copy.number}</td><td>{copy.location}</td><td>{copy.reasons.map(reason => t(reasonLabels[reason])).join(", ")}</td></tr>)}</tbody>
      </table></div> : <p>{t("stocktakeNoWarnings")}</p>}
    </section>
  </>;
}

/** The copies to look for at the shelves. */
function NotSeen({ copies, order, onOrder, language }: { copies: StocktakeCopy[]; order: ShelfOrder; onOrder: (order: ShelfOrder) => void; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const sorted = [...copies].sort(compareShelf(order));
  return <section className="parity-panel">
    <label className="stocktake-sort">{t("sortBy")}<select value={order} onChange={event => onOrder(event.target.value as ShelfOrder)}>
      {shelfOrders.map(option => <option key={option} value={option}>{t(orderLabels[option])}</option>)}
    </select></label>
    {sorted.length ? <div className="parity-table stocktake-table"><table>
      <thead><tr><th>{t("title")}</th><th>{t("author")}</th><th>{t("itemNumberColumn")}</th><th>{t("location")}</th><th>{t("call_number")}</th><th>{t("status")}</th></tr></thead>
      <tbody>{sorted.map(copy => <tr key={copy.id}><td>{copy.title}</td><td>{copy.author}</td><td className="number">{copy.number}</td><td>{copy.location}</td><td>{copy.callNumber}</td><td>{t(copy.status)}</td></tr>)}</tbody>
    </table></div> : <p>{t("stocktakeAllSeen")}</p>}
  </section>;
}

function OnLoan({ copies, language }: { copies: LentCopy[]; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  return <section className="parity-panel">
    {copies.length ? <div className="parity-table stocktake-table"><table>
      <thead><tr><th>{t("title")}</th><th>{t("itemNumberColumn")}</th><th>{t("borrower")}</th><th>{t("due")}</th></tr></thead>
      <tbody>{[...copies].sort(compareDue).map(copy => <tr key={copy.id}><td>{copy.title}</td><td className="number">{copy.number}</td><td>{copy.borrower}</td><td>{copy.dueDate && localDate(copy.dueDate)}</td></tr>)}</tbody>
    </table></div> : <p>{t("stocktakeNoLoans")}</p>}
  </section>;
}

/** What one entry meant: the outcome, and the copy or, where none was found, what was entered. */
function Result({ result, language }: { result: Entry; language: Language }) {
  const { label, icon: Icon, tone } = outcomes[result.outcome];
  const [first] = result.copies;
  return <div className={`outcome ${tone}`}>
    <Icon aria-hidden="true"/>
    <div>
      <strong>{translate(language, label)}</strong>
      {result.copies.length ? result.copies.map(copy => <span key={copy.id}>{copy.title} · <span className="number">{copy.number}</span></span>)
        : <span className="number">{result.entry}</span>}
      {result.outcome === "outside" && first && [first.location && `${translate(language, "location")}: ${first.location}`, first.category && `${translate(language, "category")}: ${first.category}`]
        .filter(Boolean).map(detail => <span key={detail as string}>{detail}</span>)}
    </div>
  </div>;
}
