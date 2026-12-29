import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless rules of the media list, with fictional data.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-catalog-list-"));
const load = async name => {
  const outfile = join(directory, `${name}.cjs`);
  await build({ entryPoints: [`src/${name}.ts`], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
};
const { openLoans } = await load("loans");
const { compareBy, filterMedia, filterValues, noFilters } = await load("catalog-list");
const { searchMedia } = await load("media-search");
const { unusedMedia } = await load("collection-review");

/** The year the short years of inventory numbers are read against, so that no result depends on today. */
const today = new Date(2026, 5, 15, 12);
const medium = (id, rest = {}) => ({ id, title: `Fiktion ${id}`, author: "", isbn: "", category: "", location: "", language: "German", type: "book", minAge: "", callNumber: "", series: "", seriesVolume: "", year: "", history: [], ...rest });
const ids = books => books.map(book => book.id);
const filtered = (books, filters) => ids(filterMedia(books, { ...noFilters, ...filters }).matching);
const sorted = (books, key) => ids(searchMedia(books, "", compareBy(key, today)));

test("the filters combine: category, suitable age and availability find a book for a child", () => {
  const books = [medium("young", { category: "Krimi", minAge: "10" }), medium("old", { category: "Krimi", minAge: "14" }),
    medium("lent", { category: "Krimi", minAge: "10", status: "borrowed" }), medium("other", { category: "Roman", minAge: "8" })];
  // As the list does it: availability first, then these filters.
  assert.deepEqual(filtered(books.filter(book => book.status !== "borrowed"), { category: "Krimi", age: "12" }), ["young"]);
});

test("location, media type and language each narrow the list, without regard to case and surrounding spaces", () => {
  const books = [medium("1", { location: "Regal 1", type: "dvd" }), medium("2", { location: "Regal 1" }), medium("3", { location: "Regal 2", type: "dvd" }), medium("4", { location: " regal 1 ", type: "dvd", language: "French" })];
  assert.deepEqual(filtered(books, { location: "Regal 1", type: "dvd" }), ["1", "4"]);
  assert.deepEqual(filtered(books, { language: "french" }), ["4"]);
  assert.deepEqual(filtered(books, {}), ["1", "2", "3", "4"]);
});

test("different spellings of a value are offered once and list both", () => {
  const books = [medium("1", { category: "Krimi", location: "b", language: "German" }), medium("2", { category: "krimi ", location: "Ä" }), medium("3", { category: "", location: "a" }), medium("4", { category: "Atlas" })];
  assert.deepEqual(filterValues(books, "category", ""), ["Atlas", "Krimi"]);
  assert.deepEqual(filtered(books, { category: "Krimi" }), ["1", "2"]);
  assert.deepEqual(filterValues(books, "location", ""), ["a", "Ä", "b"]);
  assert.deepEqual(filterValues(books, "language", ""), ["German"]);
  // A chosen value stays listed even if no medium has it, and keeps its spelling.
  assert.deepEqual(filterValues([], "category", "Comic"), ["Comic"]);
  assert.deepEqual(filterValues(books, "category", "KRIMI"), ["Atlas", "KRIMI"]);
});

test("the age filter lists media recommended from at most that age and names those without one", () => {
  const books = [medium("10", { minAge: "10" }), medium("12", { minAge: "12" }), medium("14", { minAge: "14" }), medium("0", { minAge: "0" }), medium("none")];
  assert.deepEqual(filtered(books, { age: "12" }), ["10", "12", "0"]);
  assert.deepEqual(filtered(books, { age: "0" }), ["0"]);
  const two = [medium("a"), medium("b"), medium("six", { minAge: "6" })];
  assert.deepEqual(filtered(two, { age: "12" }), ["six"]);
  assert.deepEqual(ids(filterMedia(two, { ...noFilters, age: "12" }).lackingAge), ["a", "b"]);
  assert.deepEqual(filtered(two, {}), ["a", "b", "six"]);
  assert.deepEqual(filterMedia(two, noFilters).lackingAge, []);
});

test("only media that match everything else count as hidden by the age filter", () => {
  const books = [medium("match", { category: "Krimi", title: "Spur" }), medium("search", { category: "Krimi", title: "Other" }), medium("category", { category: "Roman", title: "Spur" })];
  const { lackingAge } = filterMedia(books, { ...noFilters, category: "Krimi", age: "12" });
  assert.deepEqual(ids(searchMedia(lackingAge, "spur")), ["match"]);
});

test("series sort by series, then volume as a number; a volume without a series counts as neither", () => {
  const books = [medium("10", { series: "S", seriesVolume: "10" }), medium("lone", { seriesVolume: "1" }), medium("2", { series: "S", seriesVolume: "2" }),
    medium("none", { series: "S" }), medium("1", { series: "S", seriesVolume: "1" }), medium("a", { series: "a first", seriesVolume: "7" })];
  assert.deepEqual(sorted(books, "series"), ["a", "1", "2", "10", "none", "lone"]);
});

test("authors sort by last name, or as written with a comma", () => {
  const books = [medium("lindgren", { author: "Astrid Lindgren" }), medium("ende", { author: "Michael Ende" }), medium("comma", { author: "Funke, Cornelia" }), medium("nobody"), medium("one", { author: "Janosch" })];
  assert.deepEqual(sorted(books, "author"), ["ende", "comma", "one", "lindgren", "nobody"]);
});

test("missing values come last and equal ones by title, then inventory number", () => {
  const books = [medium("none", { title: "A" }), medium("c2", { title: "C", callNumber: "Kri", year: "2001", catalogId: "2/26" }),
    medium("c1", { title: "C", callNumber: "kri", year: "2001", catalogId: "1/26" }), medium("b", { title: "B", callNumber: "Kri", year: "999" })];
  assert.deepEqual(sorted(books, "callNumber"), ["b", "c1", "c2", "none"]);
  assert.deepEqual(sorted(books, "year"), ["b", "c1", "c2", "none"]);
  assert.deepEqual(sorted(books, "title"), ["none", "b", "c1", "c2"]);
});

test("inventory numbers of the form number/year sort by year, then number, before all others in natural order", () => {
  const numbered = values => values.map(value => medium(value, { catalogId: value }));
  assert.deepEqual(sorted(numbered(["100/25", "10/26", "9/26"]), "number"), ["100/25", "9/26", "10/26"]);
  assert.deepEqual(sorted(numbered(["MB-10", "MB-9", "3/26"]), "number"), ["3/26", "MB-9", "MB-10"]);
});

test("in the standard order media stay as added; a chosen order replaces the longest unused first", () => {
  const books = [medium("z", { title: "Z", addedAt: "2015-01-01", location: "Keller" }), medium("y", { title: "A Keller", addedAt: "2018-01-01" })];
  assert.deepEqual(ids(searchMedia(books, "")), ["z", "y"]);
  const unused = unusedMedia([...books].reverse(), 3, today);
  assert.deepEqual(ids(unused), ["z", "y"]);
  // With the filter on and no sort order, the search keeps the longest unused first, also for a match by location.
  assert.deepEqual(ids(searchMedia(unused, "keller", "input")), ["z", "y"]);
  assert.deepEqual(sorted(unused, "title"), ["y", "z"]);
});

test("while sorted by title an exact inventory number stays first", () => {
  const books = [medium("a", { title: "A 7/26" }), medium("c", { title: "C", catalogId: "7/26" }), medium("b", { title: "B 7/26" })];
  assert.deepEqual(ids(searchMedia(books, "7/26", compareBy("title", today))), ["c", "a", "b"]);
});

test("a title match comes before media of a category of that name, also within the first matches of a short picker", () => {
  const books = [...Array.from({ length: 10 }, (_, index) => medium(`${index}`, { category: "Roman" })), medium("rose", { title: "Der Roman der Rose" })];
  assert.equal(ids(searchMedia(books, "Roman"))[0], "rose");
  // Lending from a person page shows the first 6 matches, the copy picker of acquisitions the first 8.
  for (const shown of [6, 8]) assert.ok(ids(searchMedia(books, "Roman").slice(0, shown)).includes("rose"));
});


test("Loans lists a match by category that is due first before one by title, and keeps the input order within one day and title", () => {
  const loan = (id, title, category, dueDate) => ({ id, title, author: "", isbn: "", category, history: [{ patron: "P", checkoutAt: "2026-01-01T10:00:00.000Z", dueDate, returnedAt: null, status: "active" }] });
  const books = [loan("1", "Der Roman der Rose", "", "2026-02-02T12:00:00.000Z"), loan("2", "Fiktion", "Roman", "2026-02-01T12:00:00.000Z"),
    loan("3", "Gleich", "Roman", "2026-02-03T12:00:00.000Z"), loan("4", "Gleich", "Roman", "2026-02-03T12:00:00.000Z"),
    { ...loan("5", "Gleich Roman", "", "2026-02-03T12:00:00.000Z"), title: "Gleich", author: "Roman" }];
  assert.deepEqual(openLoans(books, "roman").map(book => book.id), ["2", "1", "3", "4", "5"]);
});
