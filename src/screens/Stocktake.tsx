import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Archive, BookUp, CheckCheck, CircleCheck, CircleQuestionMark, Files, MapPinOff, SearchX, TriangleAlert } from "lucide-react";
import type { StocktakeBridge } from "../api";
import { localDate } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { ignoreRepeat } from "../LoanRow";
import { errorMessage } from "../validation";
import { compareDue, compareShelf, scopeKinds, shelfOrders, type FinishedStocktake, type LentCopy, type MissingCopy, type OpenEntry, type Outcome, type Reason, type RunningStocktake, type ScanResult, type Scope, type ShelfOrder, type StocktakeCopy, type StocktakeOverview, type Warning } from "../stocktake";
import { useUnsaved } from "../unsaved";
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
  /** Set while the message shown is that of an entry that could not be recorded. */
  const failed = useRef(false);
  /** One entry. The counts and warnings it returns are shown at once; the lists are read when they are opened. */
  async function scan(runId: string, entry: string): Promise<ScanResult | null> {
    try {
      const result = await api.scan(runId, entry);
      if (failed.current) { failed.current = false; status.setError(null); }
      if (result) setOverview(current => current?.running?.id === runId ? { ...current, running: { ...current.running, counts: result.counts, warnings: result.warnings, openEntries: result.openEntries } } : current);
      return result;
    } catch (error) {
      failed.current = true;
      status.setError(errorMessage(error, "failed"));
      void load().catch(() => status.setError("loadFailed"));
      throw error;
    }
  }
  /** Without the busy state of an action, which would disable and move what is on screen while scanning goes on. */
  async function remove(runId: string, entry: string) {
    try { await api.remove(runId, entry); }
    catch (error) { status.setError(errorMessage(error, "failed")); }
    await load().catch(() => status.setError("loadFailed"));
  }
  /** An action, after which the screen shows how the stocktake is now, also when it was refused. */
  const act = (work: () => Promise<void>) => void status.run(async () => {
    try { await work(); } finally { await load(); }
  });
  return <Screen language={language} status={status}>
    {overview && (overview.running
      ? <Running key={overview.running.id} run={overview.running} status={status} language={language} onScan={scan} onRemove={(id, entry) => void remove(id, entry)} onRefresh={() => load().catch(error => { status.setError("loadFailed"); throw error; })} onCancel={id => act(() => api.cancel(id))}
          onFinish={(id, itemIds) => act(async () => { await api.finish(id, itemIds); status.setNotice("stocktakeDone"); })}/>
      : <><StartForm overview={overview} status={status} language={language} onStart={scope => act(() => api.start(scope))}/>
          <Finished api={api} stocktakes={overview.finished} status={status} language={language}/></>)}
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

function Running({ run, status, language, onScan, onRemove, onRefresh, onCancel, onFinish }: {
  run: RunningStocktake; status: ScreenStatus; language: Language;
  onScan: (runId: string, entry: string) => Promise<ScanResult | null>; onRemove: (runId: string, entry: string) => void; onRefresh: () => Promise<void>; onCancel: (runId: string) => void;
  onFinish: (runId: string, itemIds: string[]) => void;
}) {
  const t = (key: MessageKey) => translate(language, key);
  useNoScannedPresses();
  const { counts } = run;
  const [view, setView] = useState<View>("scan");
  const [order, setOrder] = useState<ShelfOrder>("location");
  const [finishing, setFinishing] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  /** Where the focus goes when a question closes: back to the scan field, or to the button that asked. */
  const asker = useRef<HTMLElement | null>(null);
  function ask(next: Question) {
    const field = document.querySelector<HTMLInputElement>(".scan-form input");
    // A code the question cuts off must not stay, or the next one joins it and may name another copy.
    if (field) field.value = "";
    asker.current = field ?? document.activeElement as HTMLElement | null;
    setQuestion(next);
  }
  const finishButton = useRef<HTMLButtonElement>(null);
  /** Set when the finishing view was left, so that the focus returns to where it was opened. */
  const left = useRef(false);
  useEffect(() => {
    if (finishing || !left.current) return;
    left.current = false;
    // The scan view takes the focus itself.
    if (wanted.current !== "scan") finishButton.current?.focus();
  }, [finishing]);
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
  // One that could not be recorded stays beyond the last twenty: nothing else holds it.
  const show = (entry: Omit<Entry, "key">) => setEntries(current => [{ ...entry, key: ++sequence.current }, ...current].filter((one, index) => index < KEPT || one.outcome === "failed"));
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
        <p className="stocktake-keys">{t("stocktakeKeys")}</p>
        <progress value={counts.seen} max={counts.expected || 1} aria-label={translate(language, "stocktakeSeenOf", { seen: String(counts.seen), expected: String(counts.expected) })}/>
      </div>
      {!finishing && <div className="parity-actions">
        <button type="button" disabled={status.busy} onClick={event => { if (event.detail <= 1) ask({ title: t("stocktakeCancelTitle"), text: t("stocktakeCancelConfirm"), keep: t("stocktakeKeep"), act: t("stocktakeDiscard"), onAct: () => onCancel(run.id) }); }}>{t("stocktakeCancel")}</button>
        <button ref={finishButton} type="button" disabled={status.busy} onKeyDown={ignoreRepeat} onClick={event => { if (event.detail <= 1) void onRefresh().then(() => setFinishing(true), () => {}); }}>{t("stocktakeFinish")}</button>
      </div>}
    </section>
    {finishing ? <Finishing copies={run.notSeen} openEntries={run.openEntries.length} order={order} onOrder={setOrder} language={language} busy={status.busy}
      onBack={() => { left.current = true; setFinishing(false); }} onAsk={ask} onFinish={itemIds => onFinish(run.id, itemIds)}/> : <>
    <div className="parity-tabs" role="group" aria-label={t("stocktakeViews")}>
      {views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => open(key)}>{t(label)}</button>)}
    </div>
    {view === "scan" ? <ScanView entries={entries} warnings={run.warnings} openEntries={run.openEntries} language={language} onEnter={enter} onRemove={entry => onRemove(run.id, entry)}/>
      : view === "notSeen" ? <NotSeen copies={run.notSeen} order={order} onOrder={setOrder} language={language}/>
        : <OnLoan copies={run.onLoan} language={language}/>}
    </>}
    {question && <Ask question={question} language={language} focus={asker} onClose={() => setQuestion(null)}/>}
  </div>;
}

/** Whether a key press types a character. "Unidentified" is how some programs that type for a scanner report one. */
function types(event: KeyboardEvent): boolean {
  // AltGr, which types characters such as "@" on a German keyboard, reports Ctrl and Alt on Windows.
  const shortcut = (event.ctrlKey || event.metaKey || event.altKey) && !event.getModifierState("AltGraph");
  return !shortcut && (event.key === "Unidentified" || event.key === "Process" || event.key.length === 1);
}
const pastes = (event: KeyboardEvent) => (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v";

/** What Enter or Space would activate. */
const CONTROLS = "button, a, summary, select, input[type=checkbox], input[type=radio]";

/**
 * While a stocktake is shown, a scanned code activates nothing: neither Enter nor Space, alone or with Ctrl or Shift,
 * presses a control, as a scanner can send them with any code, also after a Tab, and a program that types for one sends
 * a line feed as Ctrl+Enter. No typed text produces Alt, so Alt+Enter presses the focused control. The one exception is
 * Enter on `data-plain`, the declining button of a question, where a code can only say no. Not Space: one inside a code
 * would close the question and leave the rest of the code to be recorded as another number.
 */
function useNoScannedPresses() {
  useEffect(() => {
    // Not in the capture phase: the scan view's listener there has to move the focus first.
    function guard(event: KeyboardEvent) {
      if (event.key !== "Enter" && event.key !== " ") return;
      const control = event.target instanceof Element ? event.target.closest<HTMLElement>(CONTROLS) : null;
      // A space typed in the scan view has moved the focus to the field by now and belongs to the entry there.
      if (!control || !control.contains(document.activeElement)) return;
      const modified = event.ctrlKey || event.shiftKey || event.metaKey;
      if (event.key === "Enter" && !modified && !event.altKey && !event.repeat && control.dataset.plain !== undefined) return;
      event.preventDefault();
      if (event.type === "keydown" && event.key === "Enter" && event.altKey && !modified && !event.repeat) control.click();
    }
    window.addEventListener("keydown", guard);
    window.addEventListener("keyup", guard);
    return () => { window.removeEventListener("keydown", guard); window.removeEventListener("keyup", guard); };
  }, []);
}

/** A step that cannot be taken back, asked before it is taken. Only the pointer or Alt+Enter confirms it. */
type Question = { title: string; text: string; keep: string; act: string; onAct: () => void };

/** In the page and not the system's box, whose other button a Tab from a scanner would reach and its Enter press. */
function Ask({ question, language, focus, onClose }: { question: Question; language: Language; focus: { current: HTMLElement | null }; onClose: () => void }) {
  const keep = useRef<HTMLButtonElement>(null);
  return <Dialog.Root open disablePointerDismissal onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal container={document.querySelector<HTMLElement>(".app")}>
      <Dialog.Backdrop className="fixed inset-0 z-10 bg-[var(--backdrop)]" />
      <Dialog.Viewport className="fixed inset-0 z-10 grid place-items-center overflow-y-auto p-5">
        {/* Ctrl+F would leave with the question open. */}
        <Dialog.Popup initialFocus={keep} finalFocus={focus} className="dialog" lang={language}
          onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") { event.preventDefault(); event.stopPropagation(); } }}>
          <div className="dialog-icon"><TriangleAlert size={20}/></div>
          <Dialog.Title>{question.title}</Dialog.Title><Dialog.Description>{question.text}</Dialog.Description>
          <p className="stocktake-keys">{translate(language, "stocktakeConfirmKeys")}</p>
          <div className="dialog-actions">
            {/* A second click of a double click on the button that asked would land here. */}
            <button type="button" className="secondary" onClick={event => { if (event.detail <= 1) { onClose(); question.onAct(); } }}>{question.act}</button>
            <button ref={keep} data-plain type="button" className="primary" onClick={onClose}>{question.keep}</button>
          </div>
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  </Dialog.Root>;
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
      // Not while a question is open: after a Tab the focus is for a moment outside it, and what is typed then would
      // be recorded behind it.
      if (!elsewhere(event.target) || document.querySelector("[role=dialog]")) return;
      // A space too: it presses no button here, and a code can begin with one.
      if (types(event) || pastes(event)) input.focus();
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

function ScanView({ entries, warnings, openEntries, language, onEnter, onRemove }: {
  entries: Entry[]; warnings: Warning[]; openEntries: OpenEntry[]; language: Language; onEnter: (entry: string) => void; onRemove: (entry: string) => void;
}) {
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
      {!warnings.length && !openEntries.length && <p>{t("stocktakeNoWarnings")}</p>}
      {warnings.length > 0 && <div className="parity-table stocktake-table"><table>
        <thead><tr><th>{t("itemColumn")}</th><th>{t("location")}</th><th>{t("stocktakeNotes")}</th></tr></thead>
        <tbody>{warnings.map(copy => <tr key={copy.id}><Medium title={copy.title} number={copy.number}/><td>{copy.location}</td><td className="words">{copy.reasons.map(reason => t(reasonLabels[reason])).join(", ")}</td></tr>)}</tbody>
      </table></div>}
      {openEntries.length > 0 && <div className="parity-table stocktake-table open-entries"><table>
        <thead><tr><th>{t("stocktakeEntry")}</th><th>{t("stocktakeNotes")}</th><th><span className="sr-only">{t("removeCopy")}</span></th></tr></thead>
        <tbody>{openEntries.map(({ entry, copies }) => <tr key={entry}>
          <td className="entry">{entry}</td>
          <td>{copies.length === 0 ? t("outcomeUnknown")
            : copies.length === 1 ? translate(language, "stocktakeEntryNow", { title: copies[0].title, number: copies[0].number })
              : `${t("outcomeAmbiguous")}: ${copies.map(copy => `${copy.title} · ${copy.number}`).join(", ")}`}</td>
          <td className="buttons"><button type="button" aria-label={translate(language, "stocktakeEntryRemove", { entry })} onKeyDown={ignoreRepeat}
            onClick={event => {
              // A second click of a double click would hit the entry that moved up.
              if (event.detail > 1) return;
              field.current!.focus({ preventScroll: true });
              onRemove(entry);
            }}>{t("removeCopy")}</button></td>
        </tr>)}</tbody>
      </table></div>}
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
      <thead><tr><th>{t("itemColumn")}</th><th>{t("location")}</th><th>{t("call_number")}</th><th>{t("status")}</th></tr></thead>
      <tbody>{sorted.map(copy => <tr key={copy.id}><Medium title={copy.title} author={copy.author} number={copy.number}/><td>{copy.location}</td><td>{copy.callNumber}</td><td className="words">{t(copy.status)}</td></tr>)}</tbody>
    </table></div> : <p>{t("stocktakeAllSeen")}</p>}
  </section>;
}

function OnLoan({ copies, language }: { copies: LentCopy[]; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  return <section className="parity-panel">
    {copies.length ? <div className="parity-table stocktake-table"><table>
      <thead><tr><th>{t("itemColumn")}</th><th>{t("borrower")}</th><th>{t("due")}</th></tr></thead>
      <tbody>{[...copies].sort(compareDue).map(copy => <tr key={copy.id}><Medium title={copy.title} number={copy.number}/><td>{copy.borrower}</td><td className="date">{copy.dueDate && localDate(copy.dueDate)}</td></tr>)}</tbody>
    </table></div> : <p>{t("stocktakeNoLoans")}</p>}
  </section>;
}

/**
 * The last look before the stocktake ends: the copies not yet seen, none chosen. It is a view in the page and not a
 * dialog, so that a long list has the whole workspace.
 */
function Finishing({ copies, openEntries, order, onOrder, language, busy, onBack, onAsk, onFinish }: {
  copies: StocktakeCopy[]; openEntries: number; order: ShelfOrder; onOrder: (order: ShelfOrder) => void; language: Language; busy: boolean;
  onBack: () => void; onAsk: (question: Question) => void; onFinish: (itemIds: string[]) => void;
}) {
  const t = (key: MessageKey) => translate(language, key);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set<string>());
  useUnsaved([...selected], []);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const sorted = [...copies].sort(compareShelf(order));
  const eligible = sorted.filter(copy => copy.status !== "lost");
  // What is not listed any more is not chosen either.
  const chosen = eligible.filter(copy => selected.has(copy.id));
  const toggle = (id: string) => setSelected(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  function finish() {
    const count = String(chosen.length), ids = chosen.map(copy => copy.id);
    onAsk({
      title: t("stocktakeFinishQuestion"),
      text: chosen.length === 0 ? t("stocktakeConfirmNone") : chosen.length === 1 ? t("stocktakeConfirmOne") : translate(language, "stocktakeConfirmMany", { count }),
      keep: t("stocktakeKeepChoosing"),
      act: chosen.length === 0 ? t("stocktakeFinishUnmarked") : translate(language, "stocktakeFinishMarking", { count }),
      onAct: () => onFinish(ids)
    });
  }
  return <section className="parity-panel" aria-labelledby="stocktake-finish">
    <h2 id="stocktake-finish" ref={heading} tabIndex={-1}>{t("stocktakeFinishTitle")}</h2>
    <p>{t(sorted.length ? "stocktakeFinishHint" : "stocktakeAllSeen")}</p>
    {openEntries > 0 && <p>{openEntries === 1 ? t("stocktakeOpenOne") : translate(language, "stocktakeOpenMany", { count: String(openEntries) })}</p>}
    {sorted.length > 0 && <>
      <div className="stocktake-bar">
        <label className="stocktake-sort">{t("sortBy")}<select value={order} onChange={event => onOrder(event.target.value as ShelfOrder)}>
          {shelfOrders.map(option => <option key={option} value={option}>{t(orderLabels[option])}</option>)}
        </select></label>
        <button type="button" disabled={chosen.length === eligible.length} onClick={() => setSelected(new Set(eligible.map(copy => copy.id)))}>{t("stocktakeSelectAll")}</button>
        <span role="status">{translate(language, "selectedCount", { count: String(chosen.length) })}</span>
      </div>
      <div className="parity-table stocktake-table"><table>
        <thead><tr><th className="pick"><span className="sr-only">{t("stocktakeMarkLost")}</span></th><th>{t("itemColumn")}</th><th>{t("location")}</th><th>{t("call_number")}</th><th>{t("status")}</th></tr></thead>
        <tbody>{sorted.map(copy => <tr key={copy.id}>
          <td className="pick"><input type="checkbox" aria-label={translate(language, "selectCopy", { title: copy.title, number: copy.number })} disabled={copy.status === "lost"} checked={copy.status !== "lost" && selected.has(copy.id)} onChange={() => toggle(copy.id)}/></td>
          <Medium title={copy.title} author={copy.author} number={copy.number}/><td>{copy.location}</td><td>{copy.callNumber}</td><td className="words">{t(copy.status === "lost" ? "outcomeLost" : copy.status)}</td></tr>)}</tbody>
      </table></div>
    </>}
    <div className="parity-actions">
      <button type="button" onClick={onBack}>{t("stocktakeBack")}</button>
      <button type="button" disabled={busy} onClick={event => { if (event.detail <= 1) finish(); }}>{t("stocktakeFinishTitle")}</button>
    </div>
  </section>;
}

/** The finished stocktakes and, of the one chosen, its counts and what was missing when it ended. */
function Finished({ api, stocktakes, status, language }: { api: StocktakeBridge; stocktakes: FinishedStocktake[]; status: ScreenStatus; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const [shown, setShown] = useState<string | null>(null);
  const [missing, setMissing] = useState<{ id: string; copies: MissingCopy[] } | null>(null);
  useEffect(() => {
    if (!shown) return;
    let active = true;
    api.missing(shown).then(copies => { if (active) setMissing({ id: shown, copies }); }, () => { if (active) status.setError("loadFailed"); });
    return () => { active = false; };
  }, [shown]);
  const heading = useRef<HTMLHeadingElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  /** The row to give the focus back to after a result was closed. */
  const closed = useRef<string | null>(null);
  useEffect(() => {
    if (shown) heading.current?.focus();
    else if (closed.current) { buttons.current.get(closed.current)?.focus(); closed.current = null; }
  }, [shown]);
  const stocktake = stocktakes.find(entry => entry.id === shown);
  if (!stocktakes.length) return null;
  const counts = ({ result }: FinishedStocktake): [MessageKey, number][] => [["stocktakeExpected", result.expected], ["outcomeSeen", result.seen], ["onLoan", result.onLoan], ["stocktakeMissing", result.missing], ["stocktakeMarked", result.marked]];
  if (stocktake) {
    return <section className="parity-panel" aria-labelledby="stocktake-result">
      <h2 id="stocktake-result" ref={heading} tabIndex={-1}>{translate(language, "stocktakeResult", { date: localDate(stocktake.startedAt) })}</h2>
      <p className="stocktake-scope">{scopeText(stocktake.scope, language)} · {t("stocktakeEnded")}: {localDate(stocktake.finishedAt)}</p>
      <dl className="totals">{counts(stocktake).map(([label, value]) => <div key={label} className="contents"><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
      <h2>{t("stocktakeMissingList")}</h2>
      {missing?.id !== stocktake.id ? <p role="status">{t("loading")}</p> : missing.copies.length ? <div className="parity-table stocktake-table"><table>
        <thead><tr><th>{t("itemColumn")}</th><th>{t("location")}</th><th>{t("call_number")}</th><th>{t("stocktakeNotes")}</th></tr></thead>
        <tbody>{[...missing.copies].sort(compareShelf("location")).map(copy => <tr key={copy.number}><Medium title={copy.title} author={copy.author} number={copy.number}/><td>{copy.location}</td><td>{copy.callNumber}</td>
          <td className="words">{copy.lost === "marked" ? t("stocktakeMarked") : copy.lost === "before" ? t("outcomeLost") : ""}</td></tr>)}</tbody>
      </table></div> : <p>{t("stocktakeNoneMissing")}</p>}
      <div className="parity-actions"><button type="button" onClick={() => { closed.current = stocktake.id; setShown(null); }}>{t("stocktakeBack")}</button></div>
    </section>;
  }
  return <section className="parity-panel" aria-labelledby="stocktake-finished">
    <h2 id="stocktake-finished">{t("stocktakeFinishedList")}</h2>
    <div className="parity-table stocktake-table"><table>
      <thead><tr><th>{t("stocktake")}</th><th>{t("stocktakeOutcome")}</th><th><span className="sr-only">{t("details")}</span></th></tr></thead>
      <tbody>{stocktakes.map(entry => <tr key={entry.id}>
        <td><strong>{scopeText(entry.scope, language)}</strong><small>{t("stocktakeBegun")}: <span className="date">{localDate(entry.startedAt)}</span></small><small>{t("stocktakeEnded")}: <span className="date">{localDate(entry.finishedAt)}</span></small></td>
        <td><div className="stocktake-counts">{counts(entry).map(([label, value]) => <span key={label}>{t(label)}: {value}</span>)}</div></td>
        <td className="buttons"><button type="button" ref={element => { if (element) buttons.current.set(entry.id, element); else buttons.current.delete(entry.id); }}
          aria-label={translate(language, "stocktakeOpenRow", { date: localDate(entry.startedAt) })} onClick={() => setShown(entry.id)}>{t("stocktakeOpen")}</button></td></tr>)}</tbody>
    </table></div>
  </section>;
}

/** A copy as one column, as in the media list: title, author and inventory number, so that a narrow window needs no sideways scrolling. */
function Medium({ title, author, number }: { title: string; author?: string; number: string }) {
  return <td><strong>{title}</strong>{author && <small>{author}</small>}<small className="number">{number}</small></td>;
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
