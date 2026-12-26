import type { Book } from "../api";
import { copiesWithIsbn } from "../cataloguing";
import { translate, type Language } from "../i18n";
import Status from "../Status";

/** The copies the library has with the entered ISBN. It informs and blocks nothing. */
export default function KnownIsbn({ language, books, isbn }: { language: Language; books: Book[]; isbn: string }) {
  const { copies } = copiesWithIsbn(books, isbn);
  // Always there, so that a screen reader is told when the notice appears.
  return <div className="known-isbn" role="status">
    {copies.length > 0 && <>
      <p>{translate(language, "isbnKnown")}</p>
      <ul>{copies.map(book => <li key={book.id}>
        <span>{book.catalogId}</span>
        <span>{book.title}</span>
        <Status book={book} language={language}/>
      </li>)}</ul>
    </>}
  </div>;
}
