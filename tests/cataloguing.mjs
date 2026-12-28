import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless rules of the help while adding media, with fictional data.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-cataloguing-"));
const outfile = join(directory, "cataloguing.cjs");
await build({ entryPoints: ["src/cataloguing.ts"], outfile, platform: "node", format: "cjs", bundle: true });
const { copiesWithIsbn, copyDraft, isbnKey, valuesInUse } = createRequire(import.meta.url)(outfile);

const isbn13 = "9783551551672", isbn10 = "3551551677";

test("spaces, hyphens and the two forms of an ISBN do not matter", () => {
  for (const written of [isbn13, "978-3-551-55167-2", " 978 3551 551672 ", isbn10, "3-551-55167-7"]) assert.equal(isbnKey(written), isbn13, written);
  // A check digit X, in either case.
  assert.equal(isbnKey("3-423-28238-x"), isbnKey("9783423282383"));
});

test("a wrong check digit matches only itself", () => {
  assert.equal(isbnKey("978-3-551-55167-3"), "9783551551673");
  assert.equal(isbnKey("3551551678"), "3551551678");
  const books = [{ isbn: "978-3-551-55167-3" }, { isbn: isbn13 }, { isbn: isbn10 }, { isbn: "3551551678" }];
  assert.deepEqual(copiesWithIsbn(books, "9783551551673").copies, [books[0]]);
  assert.deepEqual(copiesWithIsbn(books, "3 551 55167 8").copies, [books[3]]);
  assert.deepEqual(copiesWithIsbn(books, isbn13).copies, [books[1], books[2]]);
});

test("partial input and other text match nothing", () => {
  for (const text of ["", "978", "978-3-551-55167", "355155167", "97835515516720", "ISBN 9783551551672", "978355155167X", "no number"]) {
    assert.equal(isbnKey(text), undefined, text);
    assert.deepEqual(copiesWithIsbn([{ isbn: text }, { isbn: "" }], text), { copies: [], source: undefined }, text);
  }
});

const copy = (catalogId, retired, isbn = isbn13) => ({ isbn, catalogId, ...(retired && { retirement: {} }) });
const numbers = found => found.copies.map(book => book.catalogId);

test("copies not retired come first, each group by inventory number", () => {
  const books = [copy("10/2026", false, isbn10), copy("1/2025", true), copy("2/2026"), copy("3/2026", false, "9783423282383"), copy("7/2024", true), copy("9/2025")];
  const found = copiesWithIsbn(books, "978-3-551-55167-2");
  assert.deepEqual(numbers(found), ["9/2025", "2/2026", "10/2026", "7/2024", "1/2025"]);
  assert.equal(books.length, 6, "the list itself stays");
  assert.deepEqual(books.map(book => book.catalogId).slice(0, 2), ["10/2026", "1/2025"]);
});

test("another copy is filled from the last added copy that is not retired, else from the last added one", () => {
  // Neither the highest number nor the first in the notice: the last one in the order of adding.
  const books = [copy("9/26"), copy("2/26"), copy("12/26", true), copy("1/26", false, "9783423282383")];
  assert.equal(copiesWithIsbn(books, isbn13).source, books[1]);
  const retired = [copy("9/26", true), copy("2/26", true)];
  assert.equal(copiesWithIsbn(retired, isbn13).source, retired[1]);
  assert.equal(copiesWithIsbn([copy("1/26")], "9783423282383").source, undefined);
});

test("a copy draft holds every detail but no identity, number or cover, and is available", () => {
  const record = { id: "record", catalog_id: "3/26", title: "Fiction", author: "A", isbn: isbn13, publisher: "P", year: "2024", description: "D", genre: "G", language: "French", location: "L", type: "dvd", status: "borrowed", cover: { source: "file", version: "v" },
    call_number: "Kri Lin", min_age: "0", series: "S", series_volume: "3a" };
  // The four shelving details are taken over with everything else.
  const details = { title: "Fiction", author: "A", isbn: isbn13, publisher: "P", year: "2024", description: "D", genre: "G", language: "French", location: "L", type: "dvd", call_number: "Kri Lin", min_age: "0", series: "S", series_volume: "3a", status: "available" };
  assert.deepEqual(copyDraft(record), { ...details, coverFrom: "record" });
  const { cover, ...plain } = record;
  assert.deepEqual(copyDraft(plain), details);
  for (const status of ["reserved", "damaged", "lost"]) assert.equal(copyDraft({ ...record, status }).status, "available");
});

test("suggestions hold each value once, as written, in the order of the language", () => {
  assert.deepEqual(valuesInUse(["krimi", "", "Zoo", "Krimi", "Äpfel", "Krimi", "krimi ", "Regal 2", "Regal 1"], "de"),
    ["Äpfel", "krimi", "Krimi", "krimi ", "Regal 1", "Regal 2", "Zoo"]);
  assert.deepEqual(valuesInUse([], "en"), []);
});
