import { catalogTypes, LibraryError } from "../src/domain";
import type { CatalogType, CsvDetail, CsvPreview, CsvPreviewRow } from "../src/domain";
import { translate, type Language } from "../src/i18n";

/** A column with this header and empty cells names the format whose rules read the file exactly. */
export const CSV_FORMAT = "MiniBiblio-CSV 1";
export type CsvField = "catalog_id" | CsvDetail | "status" | "retired_on" | "reason";
/**
 * The columns in the order they are written. `names` are the headers a column is read by, in lower case; where a file
 * has several, the first named one counts.
 */
export const csvColumns: readonly { field: CsvField; de: string; en: string; names: readonly string[] }[] = [
  { field: "catalog_id", de: "Inventarnr.", en: "Inventory number", names: ["inventarnr.", "inventarnr", "catalog_id", "inventory_number", "inventory number"] },
  { field: "title", de: "Titel", en: "Title", names: ["titel", "title"] },
  { field: "author", de: "Autor", en: "Author", names: ["autor", "author"] },
  { field: "publisher", de: "Verlag", en: "Publisher", names: ["verlag", "publisher"] },
  { field: "year", de: "Jahr", en: "Year", names: ["jahr", "year"] },
  { field: "isbn", de: "ISBN", en: "ISBN", names: ["isbn"] },
  { field: "genre", de: "Kategorie", en: "Category", names: ["genres", "genre", "kategorie", "category"] },
  { field: "type", de: "Medientyp", en: "Media type", names: ["medientyp", "media type"] },
  { field: "language", de: "Sprache", en: "Language", names: ["sprache", "language"] },
  { field: "location", de: "Standort", en: "Location", names: ["standort", "location"] },
  { field: "call_number", de: "Signatur", en: "Call number", names: ["signatur", "call number"] },
  { field: "min_age", de: "Empfohlen ab (Alter)", en: "Recommended from (age)", names: ["empfohlen ab (alter)", "recommended from (age)"] },
  { field: "series", de: "Reihe", en: "Series", names: ["reihe", "series"] },
  { field: "series_volume", de: "Band", en: "Volume", names: ["band", "volume"] },
  { field: "description", de: "Beschreibung", en: "Description", names: ["beschreibung", "description"] },
  { field: "status", de: "Status", en: "Status", names: ["status"] },
  { field: "retired_on", de: "Ausgesondert am", en: "Retired on", names: ["ausgesondert am", "retired on"] },
  { field: "reason", de: "Aussonderungsgrund", en: "Retirement reason", names: ["aussonderungsgrund", "retirement reason"] }
];
/** German and English month names and their usual abbreviations. */
const months = "january|januar|jan|jänner|jän|february|februar|feber|feb|march|märz|maerz|mär|mrz|mar|april|apr|may|mai|june|juni|jun|july|juli|jul|august|aug|september|sept|sep|october|oktober|oct|okt|november|nov|december|dezember|dec|dez";
/** A digit before the first letter, or the start of a formula. */
const numberOrFormula = /^(?:[^\p{L}]*\p{Nd}|[\s\p{Cc}]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/u;
/** A month followed by a number, which reads as a date, or nothing but a truth value. */
const dateOrTruth = new RegExp(`^[\\s\\p{Cc}]*(?:(?:${months})[\\s\\p{P}]*\\p{Nd}|(?:wahr|falsch|true|false)[\\s\\p{Cc}]*$)`, "iu");
/**
 * Whether the writer puts a tab before a text value, so that a spreadsheet neither runs nor rewrites it. A value this
 * holds for still does with a tab before it, which is what lets the reader take exactly that tab away again.
 */
const isProtected = (value: string) => numberOrFormula.test(value) || dateOrTruth.test(value);
/** Numbers and dates, which a spreadsheet should read as such. */
const unprotected: ReadonlySet<CsvField> = new Set(["year", "min_age", "retired_on"]);
/** A media type by its stored code or its German or English name, all in lower case. */
const mediaTypes = new Map<string, CatalogType>(catalogTypes.flatMap(type => [type, translate("de", type), translate("en", type)].map(name => [name.toLowerCase(), type] as const)));
/** The text fields an import limits, as `electron/records.ts` does. Title and inventory number have messages of their own. */
const limits = { author: 255, publisher: 255, genre: 100, isbn: 20, language: 50, location: 100, call_number: 50, series: 255, series_volume: 20, description: 1000000 } as const;

function parseCsv(content: string): string[][] {
  const firstLine = content.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map(delimiter => {
    let quoted = false, count = 0;
    for (let i = 0; i < firstLine.length; i++) {
      if (firstLine[i] === '"') { if (quoted && firstLine[i + 1] === '"') i++; else quoted = !quoted; }
      else if (!quoted && firstLine[i] === delimiter) count++;
    }
    return count;
  });
  const delimiter = [",", ";", "\t"][counts.indexOf(Math.max(...counts))];
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false, closed = false;
  const badQuoting = () => new LibraryError("ERR_CSV", "Invalid CSV quoting");
  for (let i = 0; i < content.length; i++) {
    const c = content[i];
    if (quoted) {
      if (c === '"') { if (content[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; } }
      else cell += c;
    } else if (c === '"' && cell === "" && !closed) quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ""; closed = false; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && content[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = ""; closed = false;
    } else if (closed || c === '"') throw badQuoting();
    else cell += c;
  }
  if (quoted) throw badQuoting();
  if (row.length || cell || closed) { row.push(cell); rows.push(row); }
  return rows;
}
// Windows-1252 differs from Latin-1 only in 0x80-0x9F. Mapped here so no runtime ICU variant matters.
const windows1252 = "\u20AC\u0081\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u008D\u017D\u008F\u0090\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u009D\u017E\u0178";
function decodeCsv(input: string | Uint8Array): string {
  if (typeof input === "string") return input.replace(/^\uFEFF/, "");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(input).replace(/^\uFEFF/, ""); }
  catch { return Array.from(input, byte => byte >= 0x80 && byte <= 0x9f ? windows1252[byte - 0x80] : String.fromCharCode(byte)).join(""); }
}

/**
 * A catalog CSV in the own format, as German Excel opens it: a byte order mark, semicolons, CRLF and every cell quoted.
 * A row contributes only the fields the columns name.
 */
export function writeCsv(rows: readonly Partial<Record<CsvField, string>>[], language: Language, includeRetired: boolean): string {
  const columns = csvColumns.filter(({ field }) => includeRetired || (field !== "retired_on" && field !== "reason"));
  const line = (cells: string[]) => `${cells.map(cell => `"${cell.replaceAll('"', '""')}"`).join(";")}\r\n`;
  const written = rows.map(row => line([...columns.map(({ field }) => {
    const value = row[field] ?? "";
    return !unprotected.has(field) && isProtected(value) ? `\t${value}` : value;
  }), ""]));
  return `\uFEFF${line([...columns.map(column => column[language]), CSV_FORMAT])}${written.join("")}`;
}

/** Reads a catalog CSV without changing anything. `exists` tells whether a catalog ID is already taken. */
export function previewCsv(input: string | Uint8Array, exists: (catalogId: string) => boolean): CsvPreview {
  const parsed = parseCsv(decodeCsv(input)), headers = parsed.shift() ?? [];
  const exact = headers.includes(CSV_FORMAT);
  const names = headers.map(header => header.trim().toLowerCase());
  const at = new Map(csvColumns.map(column => [column.field, column.names.map(name => names.indexOf(name)).find(i => i >= 0) ?? -1]));
  const details = csvColumns.map(column => column.field).filter((field): field is CsvDetail => !["catalog_id", "status", "retired_on", "reason"].includes(field) && at.get(field)! >= 0);
  const seen = new Set<string>();
  const rows: CsvPreviewRow[] = [];
  parsed.forEach((cells, index) => {
    if (cells.every(c => !c.trim())) return;
    /** The value as the file means it: trimmed, or in the own format as written, without the tab that protects it. */
    const get = (field: CsvField) => {
      const cell = cells[at.get(field)!] ?? "";
      if (!exact) return cell.trim() || null;
      return (cell.startsWith("\t") && isProtected(cell.slice(1)) ? cell.slice(1) : cell) || null;
    };
    const errors: string[] = [], warnings: string[] = [];
    /** A value that only counts when it can be read. */
    const read = <T>(field: CsvField, parse: (value: string) => T | undefined, warning: string): T | null => {
      const value = get(field)?.trim();
      if (!value) return null;
      const result = parse(value);
      if (result === undefined) warnings.push(warning);
      return result ?? null;
    };
    const item = {
      row_number: index + 1, title: get("title"), author: get("author"), publisher: get("publisher"), genre: get("genre"), catalog_id: get("catalog_id"), isbn: get("isbn"),
      year: read("year", value => /^\d{1,4}$/.test(value) ? value : undefined, "Year is invalid"),
      type: read("type", value => mediaTypes.get(value.toLowerCase()), "Media type is unknown"),
      language: get("language")?.trim() ? get("language") : null,
      location: get("location"), call_number: get("call_number"),
      min_age: read("min_age", value => /^\d{1,2}$/.test(value) ? value : undefined, "Age is invalid"),
      series: get("series"), series_volume: get("series_volume"), description: get("description"),
      retired: Boolean(get("retired_on")?.trim())
    };
    if (!exact && item.isbn?.toLowerCase() === "keine") item.isbn = null;
    const hasTitle = Boolean(item.title?.trim()), hasNumber = Boolean(item.catalog_id?.trim());
    if (!hasTitle) errors.push("Title is required"); else if (item.title!.length > 500) errors.push("Title is too long");
    if (!hasNumber) errors.push("Inventory number is required"); else if (item.catalog_id!.length > 20) errors.push("Inventory number is too long");
    if (Object.entries(limits).some(([field, limit]) => (item[field as keyof typeof limits]?.length ?? 0) > limit)) errors.push("Field is too long");
    if (item.isbn) { const digits = item.isbn.replace(/\D/g, "").length; if (digits && digits !== 10 && digits !== 13) warnings.push("ISBN may be invalid"); }
    const duplicate = hasNumber && (seen.has(item.catalog_id!) || exists(item.catalog_id!));
    if (hasNumber) seen.add(item.catalog_id!);
    rows.push({ ...item, status: errors.length ? "error" : warnings.length ? "warning" : "valid", errors, warnings, duplicate });
  });
  return { total_rows: rows.length, valid_rows: rows.filter(r => r.status === "valid").length, warning_rows: rows.filter(r => r.status === "warning").length, error_rows: rows.filter(r => r.status === "error").length, columns_detected: headers, has_author_column: at.get("author")! >= 0, has_publisher_column: at.get("publisher")! >= 0, details, rows };
}
