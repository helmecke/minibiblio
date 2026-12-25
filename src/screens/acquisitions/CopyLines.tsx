import { useState } from "react";
import type { Book } from "../../api";
import type { NewCopy } from "../../acquisitions";
import { catalogTypes, type CatalogType } from "../../domain";
import { translate, type Language, type MessageKey } from "../../i18n";
import { searchMedia } from "../../media-search";

/** One copy of an invoice or donation form: an existing one, or one to be added to the catalog. */
export type LineDraft = { key: string; price: string } & ({ itemId: string; label: string } | { copy: NewCopy });

type Props = {
  books: Book[]; language: Language; lines: LineDraft[]; onChange: (lines: LineDraft[]) => void;
  /** Invoice lines have a price. */
  priced?: boolean;
  /** Copies the saved record already holds, which may be picked again after removing them. */
  held?: string[];
};

/** The copies of a form, with the picker over the existing media. */
export default function CopyLines({ books, language, lines, onChange, priced = false, held = [] }: Props) {
  const t = (key: MessageKey) => translate(language, key);
  const [query, setQuery] = useState("");
  const chosen = new Set(lines.flatMap(line => "itemId" in line ? [line.itemId] : []));
  const eligible = books.filter(book => !chosen.has(book.id) && (held.includes(book.id) || (!book.origin && !book.retirement)));
  const found = query.trim() ? searchMedia(eligible, query).slice(0, 8) : [];
  const change = (changed: LineDraft) => onChange(lines.map(line => line.key === changed.key ? changed : line));
  const price = (line: LineDraft) => priced && <label>{t("price")}<input inputMode="decimal" value={line.price} onChange={event => change({ ...line, price: event.target.value })}/></label>;
  return <fieldset className="copy-lines">
    <legend>{t("copies")}</legend>
    {lines.map((line, index) => <div className="copy-line" role="group" aria-label={`${t("copy")} ${index + 1}`} key={line.key}>
      {"itemId" in line ? <><strong>{line.label}</strong>{price(line)}</> : <div className="parity-grid">
        {(["title", "author", "isbn", "language"] as const).map(field => <label key={field}>{field === "isbn" ? "ISBN" : t(field)}<input value={line.copy[field]} onChange={event => change({ ...line, copy: { ...line.copy, [field]: event.target.value } })}/></label>)}
        <label>{t("type")}<select value={line.copy.type} onChange={event => change({ ...line, copy: { ...line.copy, type: event.target.value as CatalogType } })}>{catalogTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}</select></label>
        {price(line)}
      </div>}
      <button type="button" onClick={() => onChange(lines.filter(other => other.key !== line.key))}>{t("removeCopy")}</button>
    </div>)}
    <label>{t("pickCopy")}<input type="search" value={query} placeholder={t("searchPlaceholder")} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}/></label>
    {found.length > 0 && <ul className="copy-results">{found.map(book => <li key={book.id}>
      <span>{book.catalogId} · {book.title}</span>
      <button type="button" aria-label={`${book.title} ${t("addCopy")}`} onClick={() => { onChange([...lines, { key: book.id, itemId: book.id, label: `${book.catalogId} · ${book.title}`, price: "" }]); setQuery(""); }}>{t("add")}</button>
    </li>)}</ul>}
    {query.trim() && found.length === 0 && <p>{t("noEligibleCopies")}</p>}
    <div className="parity-actions plain"><button type="button" onClick={() => onChange([...lines, { key: crypto.randomUUID(), price: "", copy: { title: "", author: "", type: "book", isbn: "", publisher: "", year: "", language: language === "de" ? "German" : "English" } }])}>{t("newCopy")}</button></div>
  </fieldset>;
}
