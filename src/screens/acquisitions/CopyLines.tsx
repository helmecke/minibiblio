import { useState, type ReactNode } from "react";
import type { Book } from "../../api";
import type { NewCopy } from "../../acquisitions";
import { catalogTypes, type CatalogType } from "../../domain";
import { translate, type Language, type MessageKey } from "../../i18n";
import { searchMedia } from "../../media-search";
import { spineColor } from "../../spine";
import { CoverPreview, IsbnField, Offer, previewAddress, useLookup, type Found } from "../LookupField";

/** One copy of an invoice or donation form: an existing one, or one to be added to the catalog. */
export type LineDraft = { key: string; price: string } & ({ itemId: string; label: string } | { copy: NewCopy });

type Props = {
  books: Book[]; language: Language; lines: LineDraft[];
  /** Changes the latest lines: a lookup answers later than it was started. */
  onChange: (update: (lines: LineDraft[]) => LineDraft[]) => void;
  /** Invoice lines have a price. */
  priced?: boolean;
  /** Copies the saved record already holds, which may be picked again after removing them. */
  held?: string[];
};

type NewCopyProps = { books: Book[]; language: Language; copy: NewCopy; onChange: (change: (copy: NewCopy) => NewCopy) => void; children: ReactNode };
/** A copy to be added to the catalog, which the ISBN lookup can complete. */
function NewCopyFields({ books, language, copy, onChange, children }: NewCopyProps) {
  const t = (key: MessageKey) => translate(language, key);
  const set = (values: Found) => onChange(current => ({ ...current, ...values }));
  // Its language is preset from the interface.
  const lookup = useLookup(copy, { hasCover: Boolean(copy.cover), languagePreset: true, fill: set });
  const field = (name: "title" | "author" | "publisher" | "year" | "language") => <div>
    <label>{t(name)}<input type={name === "year" ? "number" : "text"} value={copy[name]} onChange={event => { if (name === "language") lookup.touchLanguage(); set({ [name]: event.target.value }); }}/></label>
    <Offer language={language} field={name} current={copy[name]} lookup={lookup}/>
  </div>;
  return <div className="new-copy">
    <div className="parity-grid">
      {/* First, because a lookup starts here. */}
      <IsbnField language={language} value={copy.isbn} onChange={isbn => onChange(current => ({ ...current, isbn }))} lookup={lookup} books={books}/>
      <label>{t("type")}<select value={copy.type} onChange={event => onChange(current => ({ ...current, type: event.target.value as CatalogType }))}>{catalogTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}</select></label>
      {field("title")}
      {field("author")}
      {field("publisher")}
      {field("year")}
      {field("language")}
      {children}
    </div>
    <CoverPreview language={language} url={copy.cover && previewAddress(copy.cover)} color={spineColor("")} notStored={copy.cover?.source === "dnb"} onRemove={() => onChange(({ cover, ...rest }) => rest)} lookup={lookup}/>
  </div>;
}

/** The copies of a form, with the picker over the existing media. */
export default function CopyLines({ books, language, lines, onChange, priced = false, held = [] }: Props) {
  const t = (key: MessageKey) => translate(language, key);
  const [query, setQuery] = useState("");
  const chosen = new Set(lines.flatMap(line => "itemId" in line ? [line.itemId] : []));
  const eligible = books.filter(book => !chosen.has(book.id) && (held.includes(book.id) || (!book.origin && !book.retirement)));
  const found = query.trim() ? searchMedia(eligible, query).slice(0, 8) : [];
  const change = (changed: LineDraft) => onChange(current => current.map(line => line.key === changed.key ? changed : line));
  const changeCopy = (key: string, changeOf: (copy: NewCopy) => NewCopy) => onChange(current => current.map(line => line.key === key && "copy" in line ? { ...line, copy: changeOf(line.copy) } : line));
  const price = (line: LineDraft) => priced && <label>{t("price")}<input inputMode="decimal" value={line.price} onChange={event => change({ ...line, price: event.target.value })}/></label>;
  return <fieldset className="copy-lines">
    <legend>{t("copies")}</legend>
    {lines.map((line, index) => <div className="copy-line" role="group" aria-label={`${t("copy")} ${index + 1}`} key={line.key}>
      {"itemId" in line ? <><strong>{line.label}</strong>{price(line)}</> : <NewCopyFields books={books} language={language} copy={line.copy} onChange={changeOf => changeCopy(line.key, changeOf)}>{price(line)}</NewCopyFields>}
      <button type="button" onClick={() => onChange(current => current.filter(other => other.key !== line.key))}>{t("removeCopy")}</button>
    </div>)}
    <label>{t("pickCopy")}<input type="search" value={query} placeholder={t("searchPlaceholder")} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}/></label>
    {found.length > 0 && <ul className="copy-results">{found.map(book => <li key={book.id}>
      <span>{book.catalogId} · {book.title}</span>
      <button type="button" aria-label={`${book.title} ${t("addCopy")}`} onClick={() => { onChange(current => [...current, { key: book.id, itemId: book.id, label: `${book.catalogId} · ${book.title}`, price: "" }]); setQuery(""); }}>{t("add")}</button>
    </li>)}</ul>}
    {query.trim() && found.length === 0 && <p>{t("noEligibleCopies")}</p>}
    <div className="parity-actions plain"><button type="button" onClick={() => onChange(current => [...current, { key: crypto.randomUUID(), price: "", copy: { title: "", author: "", type: "book", isbn: "", publisher: "", year: "", language: language === "de" ? "German" : "English" } }])}>{t("newCopy")}</button></div>
  </fieldset>;
}
