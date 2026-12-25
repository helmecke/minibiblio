import { LibraryError } from "../src/domain";
import type { CsvPreview, CsvPreviewRow } from "../src/domain";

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

/** Reads a catalog CSV without changing anything. `exists` tells whether a catalog ID is already taken. */
export function previewCsv(input: string | Uint8Array, exists: (catalogId: string) => boolean): CsvPreview {
  const parsed = parseCsv(decodeCsv(input)), headers = parsed.shift() ?? [];
  const find = (names: string[]) => names.map(name => headers.findIndex(h => h.trim().toLowerCase() === name)).find(i => i >= 0) ?? -1;
  const title = find(["titel", "title"]), author = find(["autor", "author"]), publisher = find(["verlag", "publisher"]), genre = find(["genres", "genre"]), catalog = find(["inventarnr.", "inventarnr", "catalog_id", "inventory_number"]), isbn = find(["isbn"]);
  const seen = new Set<string>();
  const rows: CsvPreviewRow[] = [];
  parsed.forEach((cells, index) => {
    if (cells.every(c => !c.trim())) return;
    const get = (i: number) => i < 0 ? null : cells[i]?.trim() || null;
    const item = { row_number: index + 1, title: get(title), author: get(author), publisher: get(publisher), genre: get(genre), catalog_id: get(catalog), isbn: get(isbn) };
    if (item.isbn?.toLowerCase() === "keine") item.isbn = null;
    const errors: string[] = [], warnings: string[] = [];
    if (!item.title) errors.push("Title is required"); else if (item.title.length > 500) errors.push("Title is too long");
    if (!item.catalog_id) errors.push("Inventory number is required"); else if (item.catalog_id.length > 20) errors.push("Inventory number is too long");
    if ((item.author?.length ?? 0) > 255 || (item.publisher?.length ?? 0) > 255 || (item.genre?.length ?? 0) > 100 || (item.isbn?.length ?? 0) > 20) errors.push("Field is too long");
    if (item.isbn) { const digits = item.isbn.replace(/\D/g, "").length; if (digits && digits !== 10 && digits !== 13) warnings.push("ISBN may be invalid"); }
    const duplicate = !!item.catalog_id && (seen.has(item.catalog_id) || exists(item.catalog_id));
    if (item.catalog_id) seen.add(item.catalog_id);
    rows.push({ ...item, status: errors.length ? "error" : warnings.length ? "warning" : "valid", errors, warnings, duplicate });
  });
  return { total_rows: rows.length, valid_rows: rows.filter(r => r.status === "valid").length, warning_rows: rows.filter(r => r.status === "warning").length, error_rows: rows.filter(r => r.status === "error").length, columns_detected: headers, has_author_column: author >= 0, has_publisher_column: publisher >= 0, rows };
}
