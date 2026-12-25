import { useEffect, useRef } from "react";

/** One check per mounted form; the app has a single window, so the forms share one list. */
const forms = new Set<() => boolean>();

/** Whether any open form holds input that leaving would lose. */
export const hasUnsaved = () => [...forms].some(dirty => dirty());

/**
 * Registers a form while it is mounted. `draft` is everything the form would save, as one value;
 * it is compared as a whole with `baseline`, so new fields need no code. No draft, nothing to lose.
 */
export function useUnsaved(draft: unknown, baseline: unknown): void {
  const dirty = useRef(false);
  dirty.current = draft !== null && JSON.stringify(draft) !== JSON.stringify(baseline);
  useEffect(() => {
    const check = () => dirty.current;
    forms.add(check);
    return () => { forms.delete(check); };
  }, []);
}
