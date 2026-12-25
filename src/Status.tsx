import type { Book } from "./api";
import type { CatalogStatus } from "./domain";
import { translate, type Language } from "./i18n";

export function mediaStatus(book: Book): CatalogStatus {
  return book.status ?? (book.patron ? "borrowed" : "available");
}

/** The state of a copy; an overdue loan outweighs the stored status. */
export default function Status({book, language}: {book: Book; language: Language}) {
  if (book.retirement) return <span className="status retired"><span/> {translate(language, "retired")}</span>;
  const status = mediaStatus(book);
  // A borrowed item reads "On loan" here, while forms call the status value "Borrowed".
  if (book.history.some(loan => loan.status === "overdue")) return <span className="status overdue"><span/> {translate(language, "overdue")}</span>;
  return <span className={`status ${status !== "available" ? "on-loan" : ""}`}><span/> {translate(language, status === "borrowed" ? "onLoan" : status)}</span>;
}
