/** Pictures of the German National Library for display. They are held in memory only and never written anywhere. */
import { addresses, DEADLINE, picture, type Fetch } from "./lookup";

/** The service's limits are unknown, so it is asked sparingly. */
const KEPT = 200, AT_ONCE = 4, PAUSE = 5 * 60 * 1000;

/** The picture type of the three formats `picture` lets through. */
export const pictureType = (image: Uint8Array): string => image[0] === 0xff ? "image/jpeg" : image[0] === 0x89 ? "image/png" : "image/gif";

export function createDnbPictures(fetch: Fetch, { now = Date.now, deadline = DEADLINE } = {}) {
  /** Null: the library has no picture for this ISBN. The oldest entry leaves first. */
  const kept = new Map<string, Uint8Array | null>();
  const loading = new Map<string, Promise<Uint8Array | null>>();
  const queue: (() => void)[] = [];
  let running = 0, pausedUntil = 0;
  async function load(isbn13: string): Promise<Uint8Array | null> {
    // A finishing request hands its place to the next one.
    if (running < AT_ONCE) running++; else await new Promise<void>(resolve => queue.push(resolve));
    try {
      if (now() < pausedUntil) return null;
      const image = await picture(fetch, addresses.dnbCover(isbn13), AbortSignal.timeout(deadline));
      kept.set(isbn13, image);
      if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
      return image;
    } catch {
      // A refusal or a network failure.
      pausedUntil = now() + PAUSE;
      return null;
    } finally {
      const next = queue.shift();
      if (next) next(); else running--;
    }
  }
  /** The picture, or null if there is none to show now. */
  return (isbn13: string): Promise<Uint8Array | null> => {
    if (kept.has(isbn13)) return Promise.resolve(kept.get(isbn13)!);
    let request = loading.get(isbn13);
    if (!request) loading.set(isbn13, request = load(isbn13).finally(() => loading.delete(isbn13)));
    return request;
  };
}
