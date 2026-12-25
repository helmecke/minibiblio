import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless regression tests with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-review-"));
async function load(entry) {
  const outfile = join(directory, `${entry.replace(/\W/g, "-")}.cjs`);
  await build({ entryPoints: [entry], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}

test("zoom shortcuts work without the application menu, including the numpad", async () => {
  const { zoomLevel } = await load("electron/zoom.ts");
  const press = (key, code, extra = {}) => zoomLevel({ type: "keyDown", key, code, control: true, meta: false, alt: false, ...extra }, 1);
  assert.equal(press("+", "BracketRight"), 1.5);
  assert.equal(press("=", "Equal"), 1.5);
  assert.equal(press("+", "NumpadAdd"), 1.5);
  assert.equal(press("-", "Slash"), 0.5);
  assert.equal(press("-", "NumpadSubtract"), 0.5);
  assert.equal(press("0", "Digit0"), 0);
  assert.equal(press("0", "Numpad0"), 0);
  assert.equal(press("Insert", "Numpad0"), 0);
  assert.equal(press("+", "NumpadAdd", { control: false }), undefined);
  assert.equal(press("}", "Digit0", { alt: true }), undefined);
  assert.equal(press("+", "NumpadAdd", { type: "keyUp" }), undefined);
  assert.equal(press("a", "KeyA"), undefined);
});

const { LibraryDatabase } = await load("electron/database.ts");
let sequence = 0;
function open(seed = false, checkpoint) {
  const path = join(directory, `library-${++sequence}.sqlite`);
  return { path, library: new LibraryDatabase(path, checkpoint, seed) };
}
const year = new Date().getFullYear();
const short = year % 100;
const draft = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const periods = { default_period: 14, available_periods: [7, 14], extension_period: 7 };

test("catalog numbering skips used IDs and preview agrees with reservation", () => {
  const { library } = open();
  try {
    for (const number of [1, 2, 4]) library.parity.createCatalogItem({ catalog_id: `${number}/${short}`, title: "Imported" });
    for (const expected of [3, 5]) {
      const preview = library.parity.previewCatalogId();
      assert.equal(preview.next_id, `${expected}/${short}`);
      library.saveCatalog(draft);
      assert.ok(library.listCatalog().some(item => item.catalog_id === preview.next_id));
    }
    assert.equal(library.getSettings().last_number, 5);
  } finally { library.close(); }
});

test("numbering restarts only for a year format and accepts a four-digit last year", () => {
  const { library } = open();
  try {
    const preview = (format, last_year) => library.parity.previewCatalogId(year, { format, last_number: 41, last_year }).current_number;
    assert.equal(preview("B-{number}", (year - 1) % 100), 42);
    assert.equal(preview("{number}/{year}", (year - 1) % 100), 1);
    assert.equal(preview("{number}/{year}", year), 42);
    library.saveSettings({ ...periods, format: "{number}/{year}", last_number: 41, last_year: year });
    assert.equal(library.parity.reserveCatalogId(), `42/${short}`);
  } finally { library.close(); }
});

test("deleting a medium removes its display row but keeps loan history protected", async () => {
  const { path, library } = open(true);
  const count = (table, id) => {
    const db = new DatabaseSync(path, { readOnly: true });
    try { return db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === "parity_display" ? "catalog_item_id" : "id"}=?`).get(id).n; }
    finally { db.close(); }
  };
  try {
    const free = (await library.listBooks()).find(book => !book.history.length);
    assert.equal(count("parity_display", free.id), 1);
    library.parity.deleteCatalogItem(free.id);
    assert.equal(count("parity_display", free.id), 0);
    assert.equal(count("parity_catalog_items", free.id), 0);
    assert.throws(() => library.parity.deleteCatalogItem("MB-00127"), /loan history/);
    assert.equal(count("parity_display", "MB-00127"), 1);
  } finally { library.close(); }
});

test("CSV fallback decodes real Windows-1252 bytes", () => {
  const { library } = open();
  try {
    const bytes = Buffer.concat([Buffer.from("Titel;Inventarnr.\n"), Buffer.from([0x93, 0x41, 0x94, 0x20, 0x96, 0x20, 0x80, 0x35, 0x20, 0x92, 0xe4]), Buffer.from(";W-1\n")]);
    assert.equal(library.parity.previewCsv(bytes).rows[0].title, "\u201CA\u201D \u2013 \u20AC5 \u2019\u00E4");
  } finally { library.close(); }
});

test("patron history counts overdue loans as open", () => {
  const { library } = open(true);
  try {
    const open = library.parity.listLoans({ patron_id: "p1" }).find(loan => loan.status === "active");
    library.parity.updateLoan(open.id, { status: "overdue" });
    assert.equal(library.parity.patronLoanHistory("p1").active_loans, 1);
  } finally { library.close(); }
});
