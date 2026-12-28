import type { Book } from "../api";
import { copiesWithIsbn } from "../cataloguing";
import { translate, type Language } from "../i18n";
import Status from "../Status";

type Props = {
  language: Language;
  books: Book[];
  isbn: string;
  /** Where the form can be filled from a record without losing anything else. */
  onCopy?: (source: Book) => void;
};
/** The copies the library has with the entered ISBN. It informs and blocks nothing. */
export default function KnownIsbn({ language, books, isbn, onCopy }: Props) {
  const { copies, source } = copiesWithIsbn(books, isbn);
  // Always there, so that a screen reader is told when the notice appears.
  return <div className="known-isbn" role="status">
    {copies.length > 0 && <>
      <p>{translate(language, "isbnKnown")}</p>
      <ul>{copies.map(book => <li key={book.id}>
        <span>{book.catalogId}</span>
        <span>{book.title}</span>
        <Status book={book} language={language}/>
      </li>)}</ul>
      {onCopy && source && <button type="button" onClick={() => onCopy(source)}>{translate(language, "addAnotherCopyOf", { number: source.catalogId ?? "" })}</button>}
    </>}
  </div>;
}
