import { useEffect, useState, type ReactNode } from "react";
import "../parity.css";
import { translate, type Language, type MessageKey } from "../i18n";
import { errorMessage } from "../validation";

/** Busy, error and notice state of one management screen. A language change clears the messages. */
export function useScreenStatus(language: Language) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  useEffect(() => { setError(null); setNotice(null); }, [language]);
  async function run(work: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null);
    try { await work(); } catch (e) { setError(errorMessage(e, "failed")); }
    finally { setBusy(false); }
  }
  return { busy, error, notice, setError, setNotice, run };
}
export type ScreenStatus = ReturnType<typeof useScreenStatus>;

/** Loads a screen's data once per `source`; a result arriving after the screen closed is ignored. */
export function useLoaded<S, T>(source: S, load: (source: S) => Promise<T>, apply: (value: T) => void, setError: ScreenStatus["setError"]): void {
  useEffect(() => {
    let active = true;
    load(source).then(value => { if (active) apply(value); }).catch(() => { if (active) setError("failed"); });
    return () => { active = false; };
  }, [source]);
}

export function Screen({ language, status, children }: { language: Language; status: ScreenStatus; children: ReactNode }) {
  return <div className="parity" lang={language}>
    <div className="parity-workspace">
      <div className="parity-content">
        {status.error && <div className="parity-message" role="alert">{translate(language, status.error)}</div>}
        {status.notice && <div className="parity-message" role="status">{translate(language, status.notice)}</div>}
        {status.busy && <div role="status">{translate(language, "loading")}</div>}
        {children}
      </div>
    </div>
  </div>;
}
