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
