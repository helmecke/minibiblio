/** The ISBN lookup as the catalog form and the new copies of invoices and donations share it. */
import { useEffect, useRef, useState } from "react";
import type { Book } from "../api";
import Cover from "../Cover";
import type { CoverInput } from "../domain";
import { translate, type Language, type MessageKey } from "../i18n";
import { detailFields, mergeDetails, normalizeIsbn, type DetailField, type LookupDetails } from "../isbn-lookup";
import { encodeCover } from "../picture";
import { errorMessage } from "../validation";
import KnownIsbn from "./KnownIsbn";

type LookupDraft = Record<DetailField, string> & { isbn: string };
/** What a lookup or an offer changes in a form. */
export type Found = LookupDetails & { cover?: CoverInput };

type Options = {
  /** Whether the medium has a cover now; then a found one is only offered. */
  hasCover: boolean;
  /** A new medium has a preset language, which counts as empty until staff change it. */
  languagePreset: boolean;
  /** Applies values to the latest state of the form. `taken`: staff took over an offer. */
  fill: (values: Found, taken: boolean) => void;
};

export function useLookup(draft: LookupDraft, options: Options) {
  const [preset, setPreset] = useState(options.languagePreset);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<MessageKey[]>([]);
  const [offers, setOffers] = useState<Found>({});
  /** Counts the answers that reached the form; a preview that failed loads again after each. */
  const [answers, setAnswers] = useState(0);
  /** Raised to drop the answer of a running lookup. */
  const request = useRef(0);
  // The answer meets the form as it is then.
  const latest = useRef({ draft, preset, ...options });
  latest.current = { draft, preset, ...options };
  // Another ISBN, a removed line and a closed form drop what is running and what was found.
  useEffect(() => {
    setBusy(false); setMessages([]); setOffers({});
    return () => { request.current++; };
  }, [draft.isbn]);

  function fill(values: Found, taken = false) {
    if (values.language !== undefined) setPreset(false);
    latest.current.fill(values, taken);
  }
  async function find() {
    const isbn = normalizeIsbn(latest.current.draft.isbn);
    setOffers({});
    if (!isbn) { setMessages(["invalidIsbn"]); return; }
    const own = ++request.current;
    setBusy(true); setMessages(["lookupRunning"]);
    try {
      const result = await window.library!.lookup.find(isbn);
      let cover: CoverInput | undefined, coverFailed = false;
      if (result.cover?.source === "dnb") cover = result.cover;
      else if (result.cover) {
        try { cover = { source: "openlibrary", image: await encodeCover(new Blob([result.cover.image as Uint8Array<ArrayBuffer>])) }; }
        catch { coverFailed = true; }
      }
      if (own !== request.current) return;
      const { draft, preset, hasCover } = latest.current;
      const merged = mergeDetails(draft, result.details, preset);
      const values: Found = {}, offered: Found = merged.offers;
      for (const field of Object.keys(result.details) as DetailField[]) if (merged.draft[field] !== draft[field]) values[field] = merged.draft[field];
      if (cover) (hasCover ? offered : values).cover = cover;
      fill(values);
      setOffers(offered);
      setAnswers(count => count + 1);
      const nothing = !cover && !Object.keys(result.details).length;
      setMessages(result.unreachable ? ["lookupUnreachable"] : [
        nothing ? "lookupNothing" : "lookupDone",
        ...(result.incomplete || coverFailed ? ["lookupIncomplete" as const] : []),
        ...(result.several ? ["lookupSeveral" as const] : [])
      ]);
    } catch (error) {
      if (own === request.current) setMessages([errorMessage(error, "lookupUnreachable")]);
    } finally {
      if (own === request.current) setBusy(false);
    }
  }
  // What is offered now; a value staff have typed meanwhile is not shown any more.
  const values = detailFields.some(field => offers[field] && offers[field] !== draft[field]), cover = Boolean(offers.cover);
  const offering: MessageKey | undefined = values && cover ? "lookupOffersBoth" : values ? "lookupOffers" : cover ? "lookupOffersCover" : undefined;
  return {
    busy, offers, answers, find,
    // Offers stand beside their fields, which the status does not reach by itself.
    messages: offering ? [...messages, offering] : messages,
    /** Staff changed the language themselves. */
    touchLanguage: () => setPreset(false),
    take(key: keyof Found) {
      fill({ [key]: offers[key] }, true);
      setOffers(current => ({ ...current, [key]: undefined }));
    }
  };
}
export type Lookup = ReturnType<typeof useLookup>;

type IsbnProps = {
  language: Language;
  value: string;
  onChange: (value: string) => void;
  lookup: Lookup;
  /** The media of the library, where a new one is described: copies with this ISBN are named. */
  books?: Book[];
  onCopy?: (source: Book) => void;
};
/** The ISBN with the button that looks it up, what came of it, and the copies the library already has. */
export function IsbnField({ language, value, onChange, lookup, books, onCopy }: IsbnProps) {
  return <div className="isbn-field">
    <div className="isbn-row">
      <label>ISBN<input value={value} onChange={event => onChange(event.target.value)}/></label>
      {/* Not disabled, which would drop the focus. */}
      <button type="button" aria-disabled={lookup.busy} onClick={() => { if (!lookup.busy) void lookup.find(); }}>{translate(language, "lookupButton")}</button>
    </div>
    <div className="lookup-status" role="status">{lookup.messages.map(key => <p key={key}>{translate(language, key)}</p>)}</div>
    {books && <KnownIsbn language={language} books={books} isbn={value} onCopy={onCopy}/>}
  </div>;
}

/** A found value beside a field that holds something else. */
export function Offer({ language, field, current, lookup }: { language: Language; field: DetailField; current: string; lookup: Lookup }) {
  const value = lookup.offers[field];
  if (!value || value === current) return null;
  return <p className="offer">
    <span>{translate(language, "offered", { value })}</span>
    <button type="button" aria-label={translate(language, "takeField", { field: translate(language, field), value })} onClick={event => {
      // The offer goes away, so the focus moves to the field it filled.
      event.currentTarget.closest(".offer")!.parentElement!.querySelector("input")!.focus();
      lookup.take(field);
    }}>{translate(language, "take")}</button>
  </p>;
}

/** The address a form shows a cover under before it is saved. */
export const previewAddress = (cover: CoverInput): string =>
  cover.source === "dnb" ? `minibiblio://app/cover/dnb/${cover.isbn}` : `data:image/jpeg;base64,${cover.image}`;

type PreviewProps = {
  language: Language;
  /** Of the cover the form holds now. */
  url: string | undefined;
  color: string;
  /** It is a picture of the German National Library. */
  notStored: boolean;
  onRemove: () => void;
  lookup: Lookup;
};
/** The cover of a form, with its removal and the offer of a found one. */
export function CoverPreview({ language, url, color, notStored, onRemove, lookup }: PreviewProps) {
  const t = (key: MessageKey) => translate(language, key);
  const offered = lookup.offers.cover;
  const previews = useRef<HTMLDivElement>(null);
  /** A cover action removes the button that did it. */
  const acted = useRef(false);
  useEffect(() => {
    if (!acted.current) return;
    acted.current = false;
    // Another cover button, else the file field, else (a new copy) the lookup that can find a cover again.
    (previews.current!.querySelector("button") ?? previews.current!.parentElement!.querySelector<HTMLElement>('input[type="file"], .isbn-row button'))!.focus();
  });
  return <div ref={previews} className="cover-previews">
    {url && <div>
      <Cover key={lookup.answers} url={url} color={color} alt={t("cover")}/>
      <button type="button" onClick={() => { acted.current = true; onRemove(); }}>{t("removeCover")}</button>
      {notStored && <p>{t("coverNotStored")}</p>}
    </div>}
    {offered && <div>
      <Cover key={lookup.answers} url={previewAddress(offered)} color={color} alt={t("foundCover")}/>
      <button type="button" onClick={() => { acted.current = true; lookup.take("cover"); }}>{t("takeCover")}</button>
      {offered.source === "dnb" && <p>{t("coverNotStored")}</p>}
    </div>}
  </div>;
}
