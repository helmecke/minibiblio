import assert from "node:assert/strict";
import { test } from "node:test";
import { searchMedia } from "../src/media-search.ts";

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
