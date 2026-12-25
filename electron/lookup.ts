/** Finding a medium on the internet by ISBN. The only code that names the services; the caller supplies `fetch`. */
import { LibraryError } from "../src/domain";
import { detailFields, normalizeIsbn, toIsbn13, type LookupCover, type LookupDetails, type LookupResult } from "../src/isbn-lookup";

export type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;
export const DEADLINE = 15000;
/** A record of the German National Library has a few kilobytes; 25 full ones, the most asked for, fit with room. */
const DATA_LIMIT = 512 * 1024;
const PICTURE_LIMIT = 5 * 1024 * 1024;

const hosts = ["services.dnb.de", "portal.dnb.de", "openlibrary.org", "covers.openlibrary.org", "archive.org"];
/** Who answers for a permitted host. */
const service = (hostname: string) => hostname.endsWith(".dnb.de") ? "dnb" : "openlibrary";
/**
 * Every request and redirect must pass this. Open Library's covers are delivered by servers of the archive.
 * A redirect of the request for `asked` must stay with its service, so that a picture of the German National Library
 * can never arrive as one of Open Library, which would be stored.
 */
export function allowedAddress(address: string, asked?: string): boolean {
  let url: URL;
  try { url = new URL(address); } catch { return false; }
  return url.protocol === "https:" && !url.port && !url.username && !url.password && (hosts.includes(url.hostname) || url.hostname.endsWith(".archive.org"))
    && (asked === undefined || service(new URL(asked).hostname) === service(url.hostname));
}

export const addresses = {
  dnb: (isbn: string) => `https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query=num%3D${isbn}&recordSchema=MARC21-xml&maximumRecords=25`,
  dnbCover: (isbn13: string) => `https://portal.dnb.de/opac/mvb/cover?isbn=${isbn13}`,
  openLibrary: (isbn: string, command: "data" | "details") => `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=${command}`,
  openLibraryCover: (isbn: string) => `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`
};

/** One request within the lookup's deadline. Null means the service does not have it (404); every other problem throws. */
async function request(fetch: Fetch, url: string, limit: number, signal: AbortSignal): Promise<Uint8Array | null> {
  // Only aborting the request closes its connection; in Electron, cancelling the body leaves it waiting to be read.
  const own = new AbortController();
  let abort = () => {}, complete = false;
  const expired = new Promise<never>((_resolve, reject) => {
    abort = () => { own.abort(); reject(new Error("The lookup took too long.")); };
    if (signal.aborted) abort(); else signal.addEventListener("abort", abort);
  });
  const load = async () => {
    const response = await fetch(url, { signal: own.signal });
    if (response.status === 404) return null;
    if (!response.ok || !response.body) throw new Error(`The service answered ${response.status}.`);
    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), expired]);
      if (done) { complete = true; return Buffer.concat(chunks); }
      size += value.length;
      if (size > limit) throw new Error("The answer is too large.");
      chunks.push(value);
    }
  };
  try { return await Promise.race([load(), expired]); }
  finally {
    signal.removeEventListener("abort", abort);
    // Whatever was not read to its end is abandoned: 404, another refusal and too large an answer.
    if (!complete) own.abort();
  }
}
async function data(fetch: Fetch, url: string, signal: AbortSignal): Promise<string> {
  const body = await request(fetch, url, DATA_LIMIT, signal);
  if (!body) throw new Error("The service answered 404.");
  return new TextDecoder("utf-8", { fatal: true }).decode(body);
}
/** JPEG, PNG or GIF. A page sent instead of a picture is a failure. */
export async function picture(fetch: Fetch, url: string, signal: AbortSignal): Promise<Uint8Array | null> {
  const body = await request(fetch, url, PICTURE_LIMIT, signal);
  if (body && !["ffd8ff", "89504e", "474946"].includes(Buffer.from(body.subarray(0, 3)).toString("hex"))) throw new Error("The answer is not a picture.");
  return body;
}

/** Longer than any field the catalog keeps. Cut before anything else, so that no text costs more than this. */
const FIELD_LIMIT = 1000;
/** Text as the catalog stores it: without the non-sorting marks of library records, composed, single spaces. */
const clean = (value: unknown): string => typeof value === "string" ? value.slice(0, FIELD_LIMIT).replace(/[\u0098\u009c]/g, "").normalize("NFC").replace(/\s+/g, " ").trim() : "";
const year = (value: unknown): string => /\d{4}/.exec(clean(value))?.[0] ?? "";
/** "Last, First" becomes "First Last". */
function personName(value: unknown): string {
  const parts = clean(value).split(",").map(part => part.trim());
  return parts.length === 2 && parts[0] && parts[1] ? `${parts[1]} ${parts[0]}` : clean(value);
}
const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
/** The stored English name of a MARC language code. */
function language(code: unknown): string {
  const value = clean(code);
  return /^[a-z]{3}$/.test(value) && !["und", "mul", "zxx", "mis"].includes(value) ? languageNames.of(value) ?? "" : "";
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const decode = (value: string) => value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name: string) => {
  if (name[0] !== "#") return entities[name] ?? match;
  const point = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return point <= 0x10ffff ? String.fromCodePoint(point) : match;
});
type Field = { tag: string; second: string; subfields: [code: string, value: string][] };
type MarcRecord = { control: Map<string, string>; fields: Field[] };
const attribute = (attributes: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1] ?? "";
/**
 * The elements of one name, each as its attributes and content: every closing tag ends the one opened last before it.
 * Each part of the text is read once, whatever the answer holds.
 */
function elements(xml: string, name: string): [attributes: string, content: string][] {
  const opening = new RegExp(`<${name}(?=[\\s/>])`);
  return xml.split(`</${name}>`).slice(0, -1).flatMap(part => {
    const opened = part.split(opening);
    if (opened.length < 2) return [];
    const element = opened[opened.length - 1], end = element.indexOf(">");
    return end < 0 ? [] : [[element.slice(0, end), element.slice(end + 1)] as [string, string]];
  });
}
/** Elements that hold text only. */
const texts = (xml: string, name: string) => elements(xml, name).filter(([, content]) => !content.includes("<"));
/** The flat MARC XML of an answer of the German National Library. Throws on anything else. */
function marcRecords(xml: string): MarcRecord[] {
  const count = /<numberOfRecords>(\d+)<\/numberOfRecords>/.exec(xml);
  if (!count || !xml.trimEnd().endsWith("</searchRetrieveResponse>")) throw new Error("The answer is malformed.");
  // The record of the search result around each one has no such attribute.
  const records = elements(xml, "record").filter(([attributes]) => attributes.includes("MARC21/slim")).map(([, body]) => ({
    control: new Map(texts(body, "controlfield").map(([attributes, value]) => [attribute(attributes, "tag"), decode(value)])),
    fields: elements(body, "datafield").map(([attributes, content]): Field => ({
      tag: attribute(attributes, "tag"), second: attribute(attributes, "ind2"),
      subfields: texts(content, "subfield").map(([sub, value]) => [attribute(sub, "code"), decode(value)])
    }))
  }));
  if (Number(count[1]) > 0 && !records.length) throw new Error("The answer is malformed.");
  return records;
}

const fields = (record: MarcRecord, tag: string) => record.fields.filter(field => field.tag === tag);
const values = (field: Field | undefined, code: string) => field?.subfields.filter(([name]) => name === code).map(([, value]) => value) ?? [];
const value = (field: Field | undefined, code: string) => values(field, code)[0];
/** Without the punctuation that leads on to the next part of a catalogue record. */
function trimPunctuation(text: string): string {
  let end = text.length;
  while (end && "/:;=, ".includes(text[end - 1])) end--;
  return text.slice(0, end);
}
/**
 * The title with the number and name of a volume. Subtitles (245 $b) are left out, and so is a statement of
 * responsibility, which some records put behind " / " inside the number or name of a volume. In $a it is the title's own.
 */
function marcTitle(record: MarcRecord): string {
  const parts = fields(record, "245")[0]?.subfields.filter(([code]) => code === "a" || code === "n" || code === "p").map(([code, part]) => trimPunctuation(code === "a" ? clean(part) : clean(part).split(" / ")[0])).filter(Boolean) ?? [];
  return parts.length > 1 ? parts.map(part => part.replace(/\.$/, "")).join(". ") : parts[0] ?? "";
}
function marcDetails(record: MarcRecord): LookupDetails {
  const author = fields(record, "100")[0] ?? fields(record, "700").find(field => values(field, "4").includes("aut") || values(field, "e").some(role => role.startsWith("Verfasser")));
  // 264 also names producers and distributors; the second indicator 1 marks the publisher.
  const imprints = [...fields(record, "264").sort((a, b) => Number(b.second === "1") - Number(a.second === "1")), ...fields(record, "260")];
  const first = (code: string) => imprints.map(field => value(field, code)).find(Boolean);
  return {
    title: marcTitle(record),
    author: personName(value(author, "a")),
    publisher: clean(first("b")),
    year: year(first("c")),
    language: language(value(fields(record, "041")[0], "a")) || language(record.control.get("008")?.slice(35, 38))
  };
}
/** Only records that carry the ISBN itself count. */
function fromNationalLibrary(xml: string, isbn13: string): { details: LookupDetails; several: boolean } {
  const matching = marcRecords(xml).filter(record => fields(record, "020").some(field => values(field, "a").some(entry => {
    const isbn = normalizeIsbn(/^\s*[\dXx-]+/.exec(entry)?.[0] ?? "");
    return isbn !== undefined && toIsbn13(isbn) === isbn13;
  })));
  const titles = new Set(matching.map(record => marcTitle(record).toLocaleLowerCase("de")).filter(Boolean));
  return { details: matching.length ? marcDetails(matching[0]) : {}, several: titles.size > 1 };
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
const firstOf = (value: unknown): unknown => Array.isArray(value) ? value[0] : undefined;
/** The entry for the ISBN in an answer of Open Library, which is an empty object if it does not know it. */
function openLibraryEntry(json: string, isbn: string): Json {
  const answer: unknown = JSON.parse(json);
  if (!answer || typeof answer !== "object" || Array.isArray(answer)) throw new Error("The answer is malformed.");
  return object((answer as Json)[`ISBN:${isbn}`]);
}
/** `data` names authors and publishers, `details` the language; each fills gaps of the other. */
function fromOpenLibrary(entry: Json, details: Json): LookupDetails {
  const key = object(firstOf(details.languages)).key;
  return {
    title: clean(entry.title) || clean(details.title),
    author: clean(object(firstOf(entry.authors)).name) || clean(object(firstOf(details.authors)).name),
    publisher: clean(object(firstOf(entry.publishers)).name) || clean(firstOf(details.publishers)),
    year: year(entry.publish_date) || year(details.publish_date),
    language: language(typeof key === "string" ? key.split("/").pop() : "")
  };
}

/** The lengths the catalog accepts. */
const limits: Partial<Record<(typeof detailFields)[number], number>> = { title: 500, author: 255, publisher: 255, language: 50 };
/** The German National Library first, field by field. */
function merge(first: LookupDetails, second: LookupDetails): LookupDetails {
  const merged: LookupDetails = {};
  for (const field of detailFields) {
    const found = (first[field] || second[field])?.slice(0, limits[field]).replace(/[\ud800-\udbff]$/, "").trim();
    if (found) merged[field] = found;
  }
  return merged;
}

export function createLookup(fetch: Fetch, deadline = DEADLINE) {
  return {
    /** Rejects an invalid ISBN without a request. A failing source never rejects: it is reported in the result. */
    async find(input: string): Promise<LookupResult> {
      const isbn = typeof input === "string" ? normalizeIsbn(input) : undefined;
      if (!isbn) throw new LibraryError("ERR_INPUT", "Invalid ISBN");
      const isbn13 = toIsbn13(isbn);
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), deadline), { signal } = controller;
      try {
        /** Open Library first; the German National Library only if that has none, not if it fails. Its bytes stay here. */
        const findCover = async (): Promise<LookupCover | undefined> => {
          const image = await picture(fetch, addresses.openLibraryCover(isbn), signal);
          if (image) return { source: "openlibrary", image };
          if (await picture(fetch, addresses.dnbCover(isbn13), signal)) return { source: "dnb", isbn: isbn13 };
        };
        const [dnb, entry, more, cover] = await Promise.allSettled([
          data(fetch, addresses.dnb(isbn), signal).then(xml => fromNationalLibrary(xml, isbn13)),
          data(fetch, addresses.openLibrary(isbn, "data"), signal).then(json => openLibraryEntry(json, isbn)),
          data(fetch, addresses.openLibrary(isbn, "details"), signal).then(json => object(openLibraryEntry(json, isbn).details)),
          findCover()
        ]);
        const details = merge(dnb.status === "fulfilled" ? dnb.value.details : {},
          fromOpenLibrary(entry.status === "fulfilled" ? entry.value : {}, more.status === "fulfilled" ? more.value : {}));
        const found = cover.status === "fulfilled" ? cover.value : undefined;
        const openLibraryFailed = entry.status === "rejected" || more.status === "rejected";
        return {
          details, cover: found,
          several: dnb.status === "fulfilled" && dnb.value.several,
          incomplete: dnb.status === "rejected" || openLibraryFailed || cover.status === "rejected",
          unreachable: dnb.status === "rejected" && openLibraryFailed && !found && !Object.keys(details).length
        };
      } finally { clearTimeout(timer); }
    }
  };
}
