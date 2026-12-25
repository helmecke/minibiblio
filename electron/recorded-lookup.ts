/** Recorded answers that take the place of the network in tests. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Fetch } from "./lookup";

/** What `index.json` holds per address. Without `file`, `status` alone is the answer. */
export type Answer = { file?: string; status?: number; location?: string; delay?: number; fail?: boolean };

/** Serves the answers of `folder`. An address that is not listed gets 404. */
export function recordedAnswers(folder: string): Fetch {
  const index = JSON.parse(readFileSync(join(folder, "index.json"), "utf8")) as Record<string, Answer>;
  return async (url, { signal }) => {
    const answer = index[url] ?? { status: 404 };
    if (answer.delay) await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, answer.delay);
      signal.addEventListener("abort", () => { clearTimeout(timer); reject(new Error("Aborted.")); });
    });
    if (answer.fail) return Response.error();
    const status = answer.status ?? 200;
    return new Response(answer.file ? new Uint8Array(readFileSync(join(folder, answer.file))) : status === 200 ? "" : null,
      { status, headers: answer.location ? { location: answer.location } : {} });
  };
}
