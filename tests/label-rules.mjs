import { build } from "esbuild";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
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

const rules = await load("src/labels.ts", "labels");
const { sheets, sheetById, planLabels, moduleWidth, placement, pageCount, positionsOn, rowAndColumn, isStart, spineLines, emWidth, symbolModules, defaultSheets, POINT, SPINE_LINE_HEIGHT } = rules;
const copy = (catalogId, callNumber = "") => ({ id: `record ${catalogId}`, catalogId, title: `Title ${catalogId}`, callNumber });
const sheet = id => sheetById(id);
const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ""} ${actual} is not ${expected}`);

test("the four sheets have the measurements of the die templates and fit A4", () => {
  assert.deepEqual(sheets.map(s => [s.id, s.columns, s.rows, s.width, s.height, s.left, s.top, s.columnGap, s.rowGap, s.insetSide, s.insetTop]), [
    ["4270", 5, 13, 38.1, 21.2, 9.75, 10.7, 0, 0, 2, 1.5],
    ["4272", 4, 11, 48.26, 25.4, 8.48, 8.8, 0, 0, 2, 1.5],
    ["4677", 3, 7, 63.5, 38.1, 7.21, 15.15, 2.54, 0, 3, 2],
    ["4464", 3, 8, 70, 37.125, 0, 0, 0, 0, 5, 4]
  ]);
  assert.deepEqual(sheets.map(positionsOn), [65, 44, 21, 24]);
  for (const s of sheets) {
    const last = placement(s, 1, positionsOn(s) - 1);
    assert.ok(last.x + s.width <= 210 && last.y + s.height <= 297, s.id);
  }
  assert.deepEqual(defaultSheets, { spine: "4270", barcode: "4677" });
});

test("labels follow the inventory numbers, number/year by year first", () => {
  const plan = planLabels(["2/2026", "A-7", "10/2025", "1/2026"].map(number => copy(number)), "barcode", sheet("4677"));
  assert.deepEqual(plan.labels.map(c => c.catalogId), ["10/2025", "1/2026", "2/2026", "A-7"]);
  assert.deepEqual(plan.skipped, []);
  assert.equal(planLabels([{ id: "B2", title: "" }], "barcode", sheet("4677")).labels[0].id, "B2", "without a number the record id");
});

test("a copy gets no label for the stated reason", () => {
  const reasons = (copies, kind, id) => planLabels(copies, kind, sheet(id)).skipped.map(({ copy, reason }) => [copy.catalogId, reason]);
  assert.deepEqual(reasons([copy("1", "Kri"), copy("2"), copy("3", "  ")], "spine", "4270"), [["2", "noCallNumber"], ["3", "noCallNumber"]]);
  assert.deepEqual(reasons([copy("Ä-1"), copy("1\t")], "barcode", "4464"), [["1\t", "characters"], ["Ä-1", "characters"]]);
  assert.deepEqual(reasons([copy("A".repeat(12))], "barcode", "4270"), [["A".repeat(12), "tooLong"]]);
  assert.deepEqual(reasons([copy("A".repeat(19))], "barcode", "4270"), [["A".repeat(19), "tooLongEverywhere"]]);
  assert.deepEqual(reasons([copy("A".repeat(19))], "barcode", "4464"), [["A".repeat(19), "tooLongEverywhere"]]);
});

test("bars stay between 0.25 and 0.5 mm, which limits the number on each sheet", () => {
  for (const [id, limit] of [["4270", 8], ["4272", 11], ["4677", 17], ["4464", 18]]) {
    assert.ok(moduleWidth(sheet(id), limit) >= 0.25, `${id} holds ${limit}`);
    assert.equal(moduleWidth(sheet(id), limit + 1), undefined, `${id} refuses ${limit + 1}`);
  }
  assert.equal(moduleWidth(sheet("4464"), 1), 0.5);
  close(moduleWidth(sheet("4677"), 8), 61.5 / 143);
  assert.equal(symbolModules(8), 11 * 8 + 35 + 2 * 10, "with a quiet zone of 10 modules on each side");
});

test("positions, rows, columns and sheets", () => {
  const s = sheet("4270");
  assert.deepEqual(rowAndColumn(s, 7), { row: 2, column: 2 });
  assert.deepEqual(placement(s, 7, 0), { page: 0, x: 9.75 + 38.1, y: 10.7 + 21.2 });
  assert.deepEqual(placement(s, 7, 59), { page: 1, x: 9.75, y: 10.7 }, "the second page starts at the first position");
  assert.deepEqual(placement(s, 1, 65), { page: 1, x: 9.75, y: 10.7 });
  close(placement(sheet("4677"), 3, 0).x, 7.21 + 2 * (63.5 + 2.54));
  assert.deepEqual([pageCount(s, 1, 0), pageCount(s, 1, 65), pageCount(s, 1, 66), pageCount(s, 1, 70), pageCount(s, 7, 59), pageCount(s, 7, 60)], [0, 1, 2, 2, 1, 2]);
  assert.deepEqual([0, 1, 65, 66, 1.5, NaN].map(start => isStart(s, start)), [false, true, true, false, false, false]);
});

/** Every line lies within the inset area and nothing but spaces is gone. */
function spine(callNumber, id) {
  const s = sheet(id), { lines, size } = spineLines(callNumber, s);
  assert.ok(size >= 7 && size <= 14);
  for (const line of lines) assert.ok(emWidth(line) * size * POINT <= s.width - 2 * s.insetSide + 1e-9, `${line} is too wide`);
  assert.ok(lines.length * size * POINT * SPINE_LINE_HEIGHT <= s.height - 2 * s.insetTop + 1e-9, "too high");
  assert.equal(lines.join("").replace(/\s/g, ""), callNumber.replace(/\s/g, ""), "no character lost");
  return { lines, size };
}

test("a spine label puts each part on a line, as large as fits", () => {
  assert.deepEqual(spine("Kri Lin", "4270"), { lines: ["Kri", "Lin"], size: 14 });
  assert.deepEqual(spine("  Kri\n Lin ", "4270").lines, ["Kri", "Lin"]);
  const long = spine("Sachbuch", "4270");
  assert.equal(long.lines.length, 1);
  assert.ok(long.size < 14 || emWidth("Sachbuch") * 14 * POINT <= 34.1);
});

test("a call number too long for that shares and breaks lines without losing a character", () => {
  for (const s of sheets) {
    for (const callNumber of ["x".repeat(50), "a ".repeat(25).trim(), "漢".repeat(50), "📚".repeat(25), "漢字 ".repeat(16).trim(), `${"Ww".repeat(10)} ${"図".repeat(29)}`, "Ärz Öhm Üb Ωμέγα Ящик"]) spine(callNumber, s.id);
  }
  assert.equal(spine("x".repeat(50), "4270").size, 7);
  assert.deepEqual(spine("a ".repeat(25).trim(), "4270").lines.join(" "), "a ".repeat(25).trim(), "parts share lines");
  assert.ok(spine("漢".repeat(50), "4270").lines.length <= 6);
});

const { writeForOpening } = await load("electron/files.ts", "files");

test("the PDF is written as labels.pdf, anew each time, and a failed write leaves nothing", async () => {
  const folder = join(directory, "opened");
  const first = writeForOpening(folder, "labels.pdf", Buffer.from("one"), "labels"), second = writeForOpening(folder, "labels.pdf", Buffer.from("two"), "labels");
  assert.deepEqual([basename(first), basename(second)], ["labels.pdf", "labels.pdf"]);
  assert.notEqual(first, second);
  assert.equal(await readFile(first, "utf8"), "one", "a viewer keeps its file");
  assert.throws(() => writeForOpening(folder, "labels.pdf", {}, "labels"), { code: "ERR_FILE_OPEN" }, "staff chose no place, so none can be chosen anew");
  assert.equal((await readdir(folder)).length, 2);
});
