import { useEffect, useState, type FormEvent } from "react";
import type { StocktakeBridge } from "../api";
import { localDate } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { ignoreRepeat } from "../LoanRow";
import { scopeKinds, type RunningStocktake, type Scope, type StocktakeOverview } from "../stocktake";
import { Screen, useScreenStatus, type ScreenStatus } from "./Screen";

const scopeLabels: Record<Scope["kind"], MessageKey> = { all: "scopeAll", location: "location", category: "category" };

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
  /** An action, after which the screen shows how the stocktake is now, also when it was refused. */
  const act = (work: () => Promise<void>) => void status.run(async () => {
    try { await work(); } finally { await load(); }
  });
  return <Screen language={language} status={status}>
    {overview && (overview.running
      ? <Running key={overview.running.id} run={overview.running} status={status} language={language} onCancel={id => act(() => api.cancel(id))}/>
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

function Running({ run, status, language, onCancel }: { run: RunningStocktake; status: ScreenStatus; language: Language; onCancel: (runId: string) => void }) {
  const t = (key: MessageKey) => translate(language, key);
  const { counts } = run;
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
  </div>;
}
