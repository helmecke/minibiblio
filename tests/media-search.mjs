import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-search-"));
async function load(entry) {
  const outfile = join(directory, `${entry}.cjs`);
  await build({ entryPoints: [`src/${entry}.ts`], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}
const { searchMedia } = await load("media-search");
const { matchInventoryNumber } = await load("inventory-match");
const { openLoans } = await load("loans");

test("matches every word across the searchable fields in any order", () => {
  const item = { id: "internal-id", catalogId: "MB-22", title: "Pippi Longstocking", author: "Astrid Lindgren", isbn: "978-1-2345", patron: "Anna Beispiel" };
  const partial = { id: "MB-23", title: "Pippi in the South Seas", author: "Astrid Lindgren", isbn: "" };
  const books = [partial, item];
  assert.deepEqual(searchMedia(books, "  BEISPIEL\tlindg pippi  "), [item]);
  assert.deepEqual(searchMedia(books, "2345 MB-22 internal"), [item]);
  assert.deepEqual(searchMedia(books, "Astrid missing Pippi"), []);
  assert.deepEqual(searchMedia(books, " \t "), books);
});

test("ranks only complete exact inventory and normalized ISBN matches, in source order", () => {
  const titleMatch = { id: "MB-2", title: "Fictional 978 1 2345 MB-22", author: "", isbn: "" };
  const inventoryMatch = { id: "internal-id", catalogId: "MB-22", title: "Fictional inventory match", author: "", isbn: "" };
  const isbnMatch = { id: "MB-3", title: "Fictional ISBN match", author: "", isbn: "978-1-2345" };
  const anotherMatch = { id: "MB-4", title: "Fictional MB-22 978 1 2345", author: "", isbn: "" };
  const books = [titleMatch, inventoryMatch, isbnMatch, anotherMatch];
  assert.deepEqual(searchMedia(books, "mb-22"), [inventoryMatch, titleMatch, anotherMatch]);
  assert.deepEqual(searchMedia(books, "978 1 2345"), [isbnMatch, titleMatch, anotherMatch]);
  assert.deepEqual(searchMedia(books, "97812345"), [isbnMatch]);
  assert.deepEqual(searchMedia(books, "fictional mb-22"), [titleMatch, inventoryMatch, anotherMatch]);
  assert.deepEqual(searchMedia(books, "9781"), []);
  assert.deepEqual(searchMedia(books, "--"), []);
});

const plain = (id, title, rest = {}) => ({ id, title, author: "", isbn: "", category: "", ...rest });

test("finds a medium by call number, series, category, location and publisher, together with other words", () => {
  const item = plain("1", "Fiktion", { callNumber: "Kri Lin", series: "Kalle Blomquist", category: "Krimi", location: "Jugendregal", publisher: "Oetinger" });
  const books = [plain("2", "Other"), item];
  for (const query of ["kri lin", "blomquist", "krimi", "jugendregal", "oetinger", "jugendregal kri", "LIN fiktion"]) assert.deepEqual(searchMedia(books, query), [item], query);
  for (const query of ["oetinger astrid", "undefined"]) assert.deepEqual(searchMedia(books, query), [], query);
});

test("matches in today's fields come before those needing a detail, unless an order is given", () => {
  const byCategory = plain("1", "Fiktion A", { category: "Roman" });
  const byTitle = plain("2", "Der Roman der Rose");
  const exact = plain("3", "Z", { catalogId: "Roman" });
  // All words in today's fields put a book into the first group, although its category holds one too.
  const both = plain("4", "Roman", { category: "Roman" });
  const split = plain("5", "Rose", { category: "Roman" });
  const books = [byCategory, byTitle, exact, both, split];
  assert.deepEqual(searchMedia(books, "roman"), [exact, byTitle, both, byCategory, split]);
  assert.deepEqual(searchMedia(books, "rose roman"), [byTitle, split]);
  assert.deepEqual(searchMedia(books, "roman", "input"), [exact, byCategory, byTitle, both, split]);
});

test("a comparator sorts the other matches together and everything without a query, exact matches staying first", () => {
  const books = [plain("1", "C", { category: "Roman" }), plain("2", "B Roman"), plain("3", "A", { isbn: "978-1-2345" }), plain("4", "D 9781 2345", {})];
  const byTitle = (a, b) => a.title.localeCompare(b.title);
  assert.deepEqual(searchMedia(books, "roman", byTitle).map(book => book.id), ["2", "1"]);
  assert.deepEqual(searchMedia(books, "", byTitle).map(book => book.id), ["3", "2", "1", "4"]);
  // The other one holds the digits in its title and sorts first.
  assert.deepEqual(searchMedia([...books, plain("5", "0 97812345")], "97812345", byTitle).map(book => book.id), ["3", "5"]);
  assert.deepEqual(searchMedia([plain("1", "A mb-1"), plain("2", "B", { catalogId: "MB-1" })], "mb-1", byTitle).map(book => book.id), ["2", "1"]);
  assert.deepEqual(books.map(book => book.id), ["1", "2", "3", "4"], "the input keeps its order");
});

const numbered = (catalogId, rest = {}) => plain(`record ${catalogId}`, `Title ${catalogId}`, { catalogId, ...rest });
const numbers = books => books.map(book => book.catalogId);

test("matchInventoryNumber finds none, one or several", () => {
  const [upper, lower, spaced, other] = ["A1", "a1", " A1", "B2"].map(number => numbered(number));
  const books = [upper, lower, spaced, other];
  assert.deepEqual(matchInventoryNumber("B2", books), { kind: "one", copy: other });
  assert.deepEqual(matchInventoryNumber(" b2 ", books), { kind: "one", copy: other });
  for (const entry of ["", "   ", "B", "Title B2"]) assert.deepEqual(matchInventoryNumber(entry, books), { kind: "none" }, entry);
  for (const exact of [upper, lower, spaced]) assert.deepEqual(matchInventoryNumber(exact.catalogId, books), { kind: "one", copy: exact }, exact.catalogId);
  assert.deepEqual(matchInventoryNumber("a1 ", [spaced, upper, lower]), { kind: "several", copies: [spaced, upper, lower] }, "in input order");
  // A number padded with spaces and its unpadded twin: the scan of each finds only itself.
  const padded = numbered("  7/2026"), unpadded = numbered("7/2026");
  assert.deepEqual(matchInventoryNumber("  7/2026", [unpadded, padded]), { kind: "one", copy: padded });
  assert.deepEqual(matchInventoryNumber("7/2026", [padded, unpadded]), { kind: "one", copy: unpadded });
  assert.deepEqual(matchInventoryNumber(" 7/2026", [padded, unpadded]), { kind: "several", copies: [padded, unpadded] });
  assert.deepEqual(matchInventoryNumber("MB-9", [{ id: "mb-9" }]), { kind: "one", copy: { id: "mb-9" } }, "the record id stands in");
});

test("the entered inventory number comes before ISBN matches, and both before the others", () => {
  const inTitle = plain("t", "About 12345");
  const inDetail = plain("d", "Z", { category: "12345" });
  const byIsbn = plain("i", "B", { isbn: "1-2345" });
  const byNumber = numbered("12345");
  assert.deepEqual(searchMedia([inDetail, inTitle, byIsbn, byNumber], "12345"), [byNumber, byIsbn, inTitle, inDetail]);
});

test("a search lists the exact number first, and the scan of a padded or spaced number finds that copy", () => {
  const slash = [numbered("11/2026"), numbered("1/2026")];
  assert.deepEqual(numbers(searchMedia(slash, "1/2026")), ["1/2026", "11/2026"]);
  const books = ["A1", "a1", " A1"].map(number => numbered(number));
  assert.deepEqual(numbers(searchMedia(books, " A1")), [" A1", "A1", "a1"]);
  assert.deepEqual(numbers(searchMedia(books, "a1")), ["a1", "A1", " A1"]);
  assert.deepEqual(numbers(searchMedia([numbered("a1"), numbered("A1")], "A1")), ["A1", "a1"]);
});

test("matches of one kind keep the active order", () => {
  const books = [plain("x", "Mentions ab1"), numbered("Ab1", { title: "B" }), numbered("aB1", { title: "A" }), plain("y", "D", { isbn: "ab1" }), plain("z", "C", { isbn: "AB1" })];
  const byTitle = (a, b) => a.title.localeCompare(b.title);
  assert.deepEqual(searchMedia(books, "ab1").map(book => book.title), ["B", "A", "D", "C", "Mentions ab1"]);
  assert.deepEqual(searchMedia(books, "ab1", "input").map(book => book.title), ["B", "A", "D", "C", "Mentions ab1"]);
  assert.deepEqual(searchMedia(books, "ab1", byTitle).map(book => book.title), ["A", "B", "C", "D", "Mentions ab1"]);
});

test("an exact number that a filter hides leaves the listed variant first", () => {
  const books = [numbered("A1", { category: "Roman" }), numbered("a1", { category: "Krimi" }), plain("m", "About A1", { category: "Krimi" })];
  assert.deepEqual(searchMedia(books.filter(book => book.category === "Krimi"), "A1").map(book => book.title), ["Title a1", "About A1"]);
});

test("loans stay ordered by due date, whatever number was entered", () => {
  const lent = (catalogId, dueDate) => numbered(catalogId, { history: [{ patron: "P", status: "active", checkoutAt: "2020-01-01T10:00:00", dueDate }] });
  const later = lent("1/2026", "2020-03-01"), earlier = lent("11/2026", "2020-02-01");
  assert.deepEqual(numbers(openLoans([later, earlier], "1/2026")), ["11/2026", "1/2026"]);
});
