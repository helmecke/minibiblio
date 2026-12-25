import type { Session } from "electron";
import type { Fetch } from "./lookup";

/** Requests of a session that neither sends nor keeps cookies, and caches nothing. */
export const sessionFetch = (network: Session): Fetch => (url, { signal }) => network.fetch(url, { signal, credentials: "omit", cache: "no-store" });
