import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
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
