import { build } from "esbuild";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless lookup tests. The real services are never contacted and Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-lookup-"));
async function bundle(entry) {
  const outfile = join(directory, `${basename(entry, ".ts")}.cjs`);
  await build({ entryPoints: [entry], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}
const { mergeDetails, normalizeIsbn, toIsbn13 } = await bundle("src/isbn-lookup.ts");

test("ISBN-10 and ISBN-13 are accepted with spaces and hyphens", () => {
  const valid = { "9783551551672": "9783551551672", "978-3-551-55167-2": "9783551551672", " 978 3 551 55167 2 ": "9783551551672", "3551551677": "3551551677", "3-551-55167-7": "3551551677", "342328238X": "342328238X", "342328238x": "342328238X" };
  for (const [input, expected] of Object.entries(valid)) assert.equal(normalizeIsbn(input), expected, input);
  assert.equal(toIsbn13("3551551677"), "9783551551672");
  assert.equal(toIsbn13("342328238X"), "9783423282383");
  assert.equal(toIsbn13("9783551551672"), "9783551551672");
});

test("a wrong length or check digit is not an ISBN", () => {
  for (const input of ["", "978355155167", "97835515516720", "9783551551673", "3551551678", "355155167", "35515X1677", "978355155167X", "97835515516a2", "ISBN 9783551551672"]) {
    assert.equal(normalizeIsbn(input), undefined, input);
  }
});

const blank = { title: "", author: "", isbn: "9783551551672", publisher: "", year: "", language: "English", genre: "", description: "", location: "" };
const found = { title: "Found title", author: "J. K. Rowling", publisher: "Carlsen", year: "1998", language: "German" };

test("empty fields are filled and genre, description and location stay", () => {
  const { draft, offers } = mergeDetails(blank, found, true);
  assert.deepEqual(draft, { ...blank, ...found });
  assert.deepEqual(offers, {});
  assert.equal(blank.title, "", "the given draft is not changed");
});

test("equal values offer nothing and different values are offered without replacing", () => {
  const entered = { ...blank, title: " Found title ", author: "Rowling", publisher: "Carlsen", year: "1999", language: "German" };
  const { draft, offers } = mergeDetails(entered, found);
  assert.deepEqual(draft, entered);
  assert.deepEqual(offers, { author: "J. K. Rowling", year: "1998" });
  assert.deepEqual(mergeDetails({ ...blank, title: "Bru\u0308cke" }, { title: "Brücke" }).offers, {}, "the same letters composed differently");
});

test("the preset language counts as empty until it is changed", () => {
  assert.equal(mergeDetails(blank, found, true).draft.language, "German");
  const changed = mergeDetails(blank, found, false);
  assert.equal(changed.draft.language, "English");
  assert.equal(changed.offers.language, "German");
  assert.deepEqual(mergeDetails(blank, {}, true), { draft: blank, offers: {} });
});

const { addresses, allowedAddress, createLookup } = await bundle("electron/lookup.ts");
const { lookupSource, recordedAnswers } = await bundle("electron/recorded-lookup.ts");

test("a test profile uses the network only by choice, and only a test profile takes recorded answers", () => {
  for (const ignored of [undefined, "", "network", "tests/fixtures/lookup"])
    assert.deepEqual(lookupSource(undefined, ignored), { recordings: undefined, refuseAll: false }, "a normal profile ignores the variable");
  assert.deepEqual(lookupSource("minibiblio-test-x", "network"), { recordings: undefined, refuseAll: false });
  assert.deepEqual(lookupSource("minibiblio-test-x", "answers"), { recordings: "answers", refuseAll: false });
  for (const none of [undefined, ""]) assert.deepEqual(lookupSource("minibiblio-test-x", none), { recordings: undefined, refuseAll: true });
});

const fixtures = resolve("tests/fixtures/lookup");
const fixture = name => readFile(join(fixtures, name), "utf8");
const recorded = recordedAnswers(fixtures);
/**
 * A lookup over the recorded answers that remembers what it asked. `change` replaces single answers. Redirects are
 * followed only to permitted addresses, as the application's network session does.
 */
function lookup(change = () => undefined, deadline) {
  const asked = [];
  const { find } = createLookup(async function fetch(url, init, first = url) {
    if (!allowedAddress(url, first)) return Response.error();
    asked.push(url);
    const response = await (change(url) ?? recorded(url, init));
    const location = response.headers.get("location");
    return location ? fetch(location, init, first) : response;
  }, deadline);
  return { find, asked };
}
const never = () => new Promise(() => {});
const picture = async () => new Uint8Array(await readFile(join(fixtures, "cover.jpg")));
const sources = { national: url => url.startsWith("https://services.dnb.de/"), openLibrary: url => url.startsWith("https://openlibrary.org/") };
/** One made-up record of the German National Library with the given fields. */
const marc = (isbn, data, control = "ger") => `<searchRetrieveResponse><numberOfRecords>1</numberOfRecords><records><record><recordData><record xmlns="http://www.loc.gov/MARC21/slim">
<controlfield tag="008">200101s2020    gw ||||| |||| 00||||${control}  </controlfield><datafield tag="020" ind1=" " ind2=" "><subfield code="a">${isbn} (Broschur)</subfield></datafield>${data}
</record></recordData></record></records></searchRetrieveResponse>`;
const field = (tag, subfields, second = " ") => `<datafield tag="${tag}" ind1=" " ind2="${second}">${Object.entries(subfields).map(([code, value]) => `<subfield code="${code}">${value}</subfield>`).join("")}</datafield>`;

test("details come from the German National Library first and the cover from Open Library", async () => {
  const { find, asked } = lookup();
  assert.deepEqual(await find("978-3-551-55167-2"), {
    details: { title: "Harry Potter und der Stein der Weisen", author: "J. K. Rowling", publisher: "Carlsen", year: "1998", language: "German" },
    cover: { source: "openlibrary", image: Buffer.from(await picture()) }, several: false, incomplete: false, unreachable: false
  });
  assert.ok(!asked.includes(addresses.dnbCover("9783551551672")), "Open Library has a cover");
  for (const url of asked) assert.ok(url.includes("9783551551672") || url.includes("0012630802"), `${url}: the ISBN or an address the source gave`);
});

test("an ISBN-10 is asked as entered, and the cover of the National Library by its 13-digit form", async () => {
  const { find, asked } = lookup();
  const result = await find("3-423-28238-X");
  assert.deepEqual(asked.slice().sort(), [addresses.dnb("342328238X"), addresses.openLibrary("342328238X", "data"), addresses.openLibrary("342328238X", "details"), addresses.openLibraryCover("342328238X"), addresses.dnbCover("9783423282383")].sort());
  assert.deepEqual(result.cover, { source: "dnb", isbn: "9783423282383" });
});

test("non-sorting marks are removed, a bracketed year is read, and only the reference of the National Library cover leaves", async () => {
  const { find } = lookup();
  const result = await find("9783423282383");
  assert.deepEqual(result.details, { title: "Die Erfindung des Countdowns", author: "Daniel Mellem", publisher: "dtv", year: "2020", language: "German" });
  assert.deepEqual(result.cover, { source: "dnb", isbn: "9783423282383" });
  assert.deepEqual([result.several, result.incomplete, result.unreachable], [false, false, false]);
});

test("a volume is titled with its number and name, and several titles are flagged", async () => {
  const result = await lookup().find("9783150000014");
  assert.deepEqual(result.details, { title: "Faust. Teil 1. Der Tragödie erster Teil", author: "Johann Wolfgang von Goethe", publisher: "Reclam", year: "2012", language: "German" });
  assert.equal(result.several, true);
  assert.equal(result.cover, undefined, "a 404 page is no cover");
  assert.equal(result.incomplete, false);
});

test("a statement of responsibility inside a volume part is left out, and a slash in the title stays", async () => {
  const result = await lookup().find("9783833936340");
  assert.equal(result.details.title, "Gregs Tagebuch. 3. Jetzt reicht's!");
  for (const title of ["AC / DC", "Er / Sie"]) {
    const answer = marc("9783000002007", field("245", { a: title }));
    assert.equal((await lookup(url => sources.national(url) ? new Response(answer) : undefined).find("9783000002007")).details.title, title);
  }
});

test("a record of the National Library with another ISBN is ignored", async () => {
  const other = marc("9783551551672", field("245", { a: "Ein anderes Buch" }) + field("100", { a: "Fremd, Frieda" }));
  const result = await lookup(url => sources.national(url) ? new Response(other) : undefined).find("9783000002007");
  assert.deepEqual([result.details, result.several, result.incomplete], [{}, false, false]);
  // Beside a matching record it neither gives details nor counts as a second title.
  const records = xml => xml.slice(xml.indexOf("<records>") + 9, xml.indexOf("</records>"));
  const both = other.replace("<records>", `<records>${records(other)}`).replace(records(other) + "</records>", records(marc("9783000002007", field("245", { a: "Das gesuchte Buch" }))) + "</records>");
  const mixed = await lookup(url => sources.national(url) ? new Response(both) : undefined).find("9783000002007");
  assert.deepEqual([mixed.details.title, mixed.details.author, mixed.several], ["Das gesuchte Buch", undefined, false]);
});

test("catalogues that fail beside a cover that is found are not called unreachable", async () => {
  const result = await lookup(url => sources.national(url) || sources.openLibrary(url) ? Response.error() : undefined).find("9783551551672");
  assert.deepEqual([result.details, result.cover.source, result.incomplete, result.unreachable], [{}, "openlibrary", true, false]);
});

test("hostile answers at the size limit are read in well under a second", async () => {
  const limit = 512 * 1024;
  const start = '<searchRetrieveResponse><numberOfRecords>1</numberOfRecords><records><record><recordData><record xmlns="http://www.loc.gov/MARC21/slim">' + field("020", { a: "9783000002007" });
  const end = "</record></recordData></record></records></searchRetrieveResponse>";
  const room = limit - Buffer.byteLength(start + end) - 200;
  const fill = (unit, space = room) => unit.repeat(Math.floor(space / Buffer.byteLength(unit)));
  const title = content => `<datafield tag="245" ind1=" " ind2=" ">${content}</datafield>`;
  const part = content => `<subfield code="a">${content}</subfield>`;
  const shapes = {
    "slashes in a title": title(part(`${fill("/")}x`)),
    "many title parts of slashes": title(fill(part(`${"/".repeat(4000)}x`))),
    "combining marks": title(part(`a${fill("\u0316\u0301")}`)),
    "record openings without an end": fill("<record "),
    "unclosed datafields": fill("<datafield>"),
    "unclosed subfields": title(fill("<subfield ")),
    "unclosed controlfields": fill("<controlfield "),
    "ampersands": title(part(fill("&a")))
  };
  for (const [name, content] of Object.entries(shapes)) {
    const answer = start + content + end;
    assert.ok(Buffer.byteLength(answer) <= limit && Buffer.byteLength(answer) > limit - 9000, `${name}: ${Buffer.byteLength(answer)} bytes`);
    const { find } = lookup(url => sources.national(url) ? new Response(answer) : undefined);
    const begin = performance.now();
    await find("9783000002007");
    const took = performance.now() - begin;
    assert.ok(took < 500, `${name}: ${Math.round(took)} ms`);
  }
});

test("an edition only Open Library knows is taken from it, without description or subjects", async () => {
  const result = await lookup().find("9780141439518");
  assert.deepEqual(result.details, { title: "Pride and Prejudice", author: "Jane Austen", publisher: "Penguin Books", year: "2003", language: "English" });
  assert.deepEqual([result.cover.source, result.incomplete], ["openlibrary", false]);
});

test("an unknown ISBN finds nothing and is not a failure", async () => {
  assert.deepEqual(await lookup().find("9783000002007"), { details: {}, cover: undefined, several: false, incomplete: false, unreachable: false });
});

test("an invalid ISBN is refused without a request", async () => {
  const { find, asked } = lookup();
  for (const input of ["9783551551673", "12345", "", undefined]) await assert.rejects(find(input), { code: "ERR_INPUT" }, String(input));
  assert.deepEqual(asked, []);
});

test("one failing source leaves the other, and two failing ones are named unreachable", async () => {
  for (const [name, matches] of Object.entries(sources)) {
    const result = await lookup(url => matches(url) ? Response.error() : undefined).find("9783551551672");
    assert.equal(result.details.title, "Harry Potter und der Stein der Weisen", name);
    assert.deepEqual([result.incomplete, result.unreachable], [true, false], name);
    assert.equal(result.details.year, name === "national" ? "2000" : "1998", name);
  }
  assert.deepEqual(await lookup().find("9783000002014"), { details: {}, cover: undefined, several: false, incomplete: true, unreachable: true });
  const offline = await createLookup(async () => { throw new TypeError("fetch failed"); }).find("9783551551672");
  assert.equal(offline.unreachable, true);
});

test("malformed, refused and oversized answers count as a failed source", async () => {
  const good = await fixture("dnb-harry-potter.xml");
  const bad = {
    "a page": () => new Response("<!doctype html><title>Maintenance</title>"),
    "cut off": () => new Response(good.slice(0, good.length / 2)),
    "no records despite a count": () => new Response("<searchRetrieveResponse><numberOfRecords>3</numberOfRecords></searchRetrieveResponse>"),
    "server error": () => new Response("", { status: 500 }),
    "not found": () => new Response("", { status: 404 }),
    "too large": () => new Response(good.replace("<records>", `<records>${" ".repeat(512 * 1024)}`))
  };
  for (const [name, answer] of Object.entries(bad)) {
    const result = await lookup(url => sources.national(url) ? answer() : undefined).find("9783551551672");
    assert.equal(result.incomplete, true, name);
    assert.equal(result.details.year, "2000", `${name}: Open Library is used`);
  }
  for (const body of ["<html>", "[]", "null"]) {
    const result = await lookup(url => sources.openLibrary(url) ? new Response(body) : undefined).find("9783551551672");
    assert.deepEqual([result.incomplete, result.details.year], [true, "1998"], body);
  }
});

test("a cover that is no picture, too large or unreachable is left out and reported, without asking the National Library", async () => {
  const answers = {
    "a page": () => new Response("<html>"),
    "too large": () => new Response(new Uint8Array(5 * 1024 * 1024 + 1).fill(0xff)),
    refused: () => Response.error()
  };
  for (const [name, answer] of Object.entries(answers)) {
    const { find, asked } = lookup(url => url.startsWith("https://covers.openlibrary.org/") ? answer() : undefined);
    const result = await find("9783551551672");
    assert.equal(result.cover, undefined, name);
    assert.equal(result.incomplete, true, name);
    assert.ok(!asked.includes(addresses.dnbCover("9783551551672")), name);
  }
  const noCover = await lookup(url => url.startsWith("https://covers.openlibrary.org/") ? new Response(null, { status: 404 }) : undefined).find("9783551551672");
  assert.deepEqual([noCover.cover, noCover.incomplete], [{ source: "dnb", isbn: "9783551551672" }, false], "Open Library has none");
  const redirected = await lookup().find("9783000002021");
  assert.deepEqual([redirected.cover, redirected.incomplete, redirected.unreachable], [undefined, true, false]);
});

test("an Open Library cover cannot be answered by the National Library", async () => {
  const { find, asked } = lookup();
  const result = await find("9783000002038");
  assert.deepEqual([result.cover, result.incomplete], [undefined, true]);
  assert.ok(!asked.includes(addresses.dnbCover("9783000002038")));
});

test("a redirect stays with the service that was asked", () => {
  const cover = addresses.openLibraryCover("x"), archived = "https://ia800100.us.archive.org/a.jpg";
  assert.ok(allowedAddress("https://archive.org/download/a.jpg", cover) && allowedAddress(archived, cover));
  assert.ok(allowedAddress(addresses.dnbCover("x"), addresses.dnb("x")));
  for (const [to, from] of [[addresses.dnbCover("x"), cover], [addresses.dnb("x"), addresses.openLibrary("x", "data")], [cover, addresses.dnbCover("x")], [archived, addresses.dnb("x")]]) assert.ok(!allowedAddress(to, from), `${from} to ${to}`);
});

test("a slow source ends at the deadline and counts as failed", async () => {
  for (const [name, answer] of [["no answer", never], ["a stalled body", async () => new Response(new ReadableStream({ start() {} }))]]) {
    const started = Date.now();
    const result = await lookup(url => sources.national(url) ? answer() : undefined, 200).find("9783551551672");
    assert.ok(Date.now() - started < 5000, name);
    assert.deepEqual([result.incomplete, result.unreachable, result.details.year, result.cover.source], [true, false, "2000", "openlibrary"], name);
  }
});

test("record fields are read as the catalog stores them", async () => {
  const find = async data => (await lookup(url => sources.national(url) ? new Response(marc("9783000002007", data)) : undefined).find("9783000002007")).details;
  assert.deepEqual(await find(field("245", { a: "Ma\u0308rchen &amp; Sagen", b: "Roman" }) + field("700", { a: "Ubersetzer, Uwe", "4": "trl" }) + field("700", { a: "Autorin, Anna", "4": "aut" }) + field("260", { b: "Alt &#x26; Neu", c: "c 1987" })),
    { title: "Märchen & Sagen", author: "Anna Autorin", publisher: "Alt & Neu", year: "1987", language: "German" });
  assert.deepEqual(await find(field("245", { a: "Reihe", p: "Ein Band" }) + field("264", { b: "Vertrieb", c: "2001" }, "2") + field("264", { b: "Verlag", c: "[2002]" }, "1") + field("041", { a: "fre" })),
    { title: "Reihe. Ein Band", publisher: "Verlag", year: "2002", language: "French" });
  const long = await find(field("245", { a: "t".repeat(600) }) + field("100", { a: "a".repeat(300) }) + field("264", { b: "p".repeat(300) }, "1"));
  assert.deepEqual([long.title.length, long.author.length, long.publisher.length], [500, 255, 255]);
});

const { createDnbPictures } = await bundle("electron/covers.ts");

test("pictures of the National Library are kept in memory, up to a fixed number", async () => {
  const asked = [];
  const load = createDnbPictures(async url => { asked.push(url); return url.endsWith("=none") ? new Response(null, { status: 404 }) : new Response(await picture()); });
  assert.deepEqual(await Promise.all([load("1"), load("1")]), [Buffer.from(await picture()), Buffer.from(await picture())]);
  assert.equal(await load("none"), null);
  await load("1"); await load("none");
  assert.equal(asked.length, 2, "one request per ISBN, also without a picture");
  for (let number = 2; number <= 200; number++) await load(String(number));
  await load("1");
  assert.equal(asked.length, 202, "the oldest has left and is asked for again");
});

test("at most four pictures of the National Library are loaded at once", async () => {
  let open = 0, most = 0;
  const load = createDnbPictures(async () => {
    most = Math.max(most, ++open);
    await new Promise(done => setTimeout(done, 10));
    open--;
    return new Response(null, { status: 404 });
  });
  await Promise.all(Array.from({ length: 11 }, (_, number) => load(String(number))));
  assert.equal(most, 4);
});

test("after a refusal or a failure no picture of the National Library is asked for during five minutes", async () => {
  for (const [name, answer] of [["refused", () => new Response("", { status: 429 })], ["a page", () => new Response("<html>")], ["no connection", () => Response.error()]]) {
    let time = 0, asked = 0, failing = false;
    const load = createDnbPictures(async () => { asked++; return failing ? answer() : new Response(await picture()); }, { now: () => time });
    assert.ok(await load("kept"));
    failing = true;
    assert.equal(await load("1"), null, name);
    failing = false;
    time = 5 * 60 * 1000 - 1;
    assert.equal(await load("2"), null, name);
    assert.ok(await load("kept"), `${name}: a picture already held is still shown`);
    assert.equal(asked, 2, name);
    time++;
    assert.ok(await load("2"), name);
    assert.ok(await load("1"), `${name}: the failure is not remembered beyond the pause`);
  }
});

test("only the permitted services are allowed, over HTTPS", () => {
  for (const url of [addresses.dnb("x"), addresses.dnbCover("x"), addresses.openLibrary("x", "data"), addresses.openLibraryCover("x"), "https://archive.org/download/a.jpg", "https://ia800100.us.archive.org/a.jpg"]) assert.ok(allowedAddress(url), url);
  for (const url of ["http://openlibrary.org/a", "https://example.invalid/a", "https://evilarchive.org/a", "https://archive.org.example.invalid/a", "https://www.openlibrary.org/a", "https://dnb.de/a", "https://user@openlibrary.org/a", "https://openlibrary.org:8443/a", "file:///etc/passwd", "no address"]) assert.ok(!allowedAddress(url), url);
});
