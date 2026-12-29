import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless rules of the labels, with made-up data. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-labels-"));
async function load(entry, name) {
  const outfile = join(directory, `${name}.cjs`);
  await build({ entryPoints: [entry], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}
const { patterns, symbols, barWidths } = await load("electron/code128.ts", "code128");

/** Reads bar widths back with nothing but the patterns, checking start, checksum and stop. */
function decode(widths) {
  const text = widths.join("");
  assert.ok(text.endsWith(patterns[106]), "stop pattern");
  const values = text.slice(0, -7).match(/.{6}/g).map(pattern => patterns.indexOf(pattern));
  assert.ok(values.every(value => value >= 0), "only known patterns");
  assert.equal(values[0], 104, "start B");
  const data = values.slice(1, -1);
  assert.equal(values.at(-1), data.reduce((sum, value, index) => sum + value * (index + 1), 104) % 103, "checksum");
  return data.map(value => String.fromCharCode(value + 32)).join("");
}

test("the patterns have the structure of the standard", () => {
  assert.equal(patterns.length, 107);
  assert.equal(new Set(patterns).size, 107);
  for (const [value, pattern] of patterns.entries()) {
    const widths = [...pattern].map(Number);
    assert.equal(widths.length, value === 106 ? 7 : 6, `${value}`);
    assert.ok(widths.every(width => width >= 1 && width <= 4), `${value}`);
    assert.equal(widths.reduce((a, b) => a + b), value === 106 ? 13 : 11, `${value}`);
    assert.equal(widths.filter((_, index) => index % 2 === 0).reduce((a, b) => a + b) % 2, 0, `${value}: even bar modules`);
  }
});

test("known symbols of the standard, and the published example of a checksum", () => {
  assert.equal(patterns[0], "212222", "space");
  assert.equal(patterns[16], "123122", "0");
  assert.equal(patterns[33], "111323", "A");
  assert.equal(patterns[48], "313121", "P");
  assert.equal(patterns[104], "211214", "start B");
  assert.equal(patterns[106], "2331112", "stop");
  // "PJJ123C" with start B: 104 + 1·48 + 2·42 + 3·42 + 4·17 + 5·18 + 6·19 + 7·35 = 879, and 879 mod 103 = 55.
  assert.deepEqual(symbols("PJJ123C"), [104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
});

test("the bars read back as the text", () => {
  const printable = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)).join("");
  for (const text of ["123/2026", " A1", "a1", printable]) {
    const widths = barWidths(text);
    assert.equal(decode(widths), text);
    assert.equal(widths.reduce((a, b) => a + b), 11 * text.length + 35, "modules");
    assert.equal(widths.length % 2, 1, "starts and ends with a bar");
  }
});

test("other characters are refused", () => {
  for (const text of ["", "Ä1", "1\t2", "1\n", "€5", "𝟙", "a\x7f"]) assert.equal(barWidths(text), undefined, JSON.stringify(text));
});
