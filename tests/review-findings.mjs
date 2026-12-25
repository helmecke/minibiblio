import { build } from "esbuild";
import { linkSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, sep } from "node:path";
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

const { openLibrary } = await load("electron/database.ts");
const { Records } = await load("electron/records.ts");
let sequence = 0;
/** The library plus a second connection for preparing records that no staff action produces. */
function open(seed = false, checkpoint) {
  const path = join(directory, `library-${++sequence}.sqlite`);
  const opened = openLibrary(path, checkpoint, seed);
  const db = new DatabaseSync(path);
  return { path, ...opened, records: new Records(db), close() { db.close(); opened.close(); } };
}
const year = new Date().getFullYear();
const short = year % 100;
const draft = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const periodsOf = library => {
  const { default_period, available_periods, extension_period } = library.getSettings();
  return { default_period, available_periods, extension_period };
};
const periods = { default_period: 14, available_periods: [7, 14], extension_period: 7 };

test("catalog numbering skips used IDs and preview agrees with reservation", () => {
  const opened = open();
  const { library, records, backups } = opened;
  try {
    for (const number of [1, 2, 4]) records.addCatalogItem({ catalog_id: `${number}/${short}`, title: "Imported" });
    for (const expected of [3, 5]) {
      const preview = library.previewCatalogId();
      assert.equal(preview.next_id, `${expected}/${short}`);
      library.saveCatalog(draft);
      assert.ok(library.listCatalog().some(item => item.catalog_id === preview.next_id));
    }
    assert.equal(library.getSettings().last_number, 5);
  } finally { opened.close(); }
});

test("numbering restarts only for a year format and accepts a four-digit last year", () => {
  const opened = open();
  const { library, records, backups } = opened;
  try {
    const preview = (format, last_year) => library.previewCatalogId(year, { format, last_number: 41, last_year }).current_number;
    assert.equal(preview("B-{number}", (year - 1) % 100), 42);
    assert.equal(preview("{number}/{year}", (year - 1) % 100), 1);
    assert.equal(preview("{number}/{year}", year), 42);
    library.saveSettings({ ...periods, format: "{number}/{year}", last_number: 41, last_year: year });
    library.saveCatalog(draft);
    assert.equal(library.listCatalog()[0].catalog_id, `42/${short}`);
  } finally { opened.close(); }
});

test("deleting a medium removes its display row but keeps loan history protected", async () => {
  const opened = open(true);
  const { path, library, records, backups } = opened;
  const count = (table, id) => {
    const db = new DatabaseSync(path, { readOnly: true });
    try { return db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === "parity_display" ? "catalog_item_id" : "id"}=?`).get(id).n; }
    finally { db.close(); }
  };
  try {
    const free = (await library.listBooks()).find(book => !book.history.length);
    assert.equal(count("parity_display", free.id), 1);
    library.deleteCatalog(free.id);
    assert.equal(count("parity_display", free.id), 0);
    assert.equal(count("parity_catalog_items", free.id), 0);
    assert.throws(() => library.deleteCatalog("MB-00127"), /loan history/);
    assert.equal(count("parity_display", "MB-00127"), 1);
  } finally { opened.close(); }
});

test("CSV fallback decodes real Windows-1252 bytes", () => {
  const opened = open();
  const { library, records, backups } = opened;
  try {
    const bytes = Buffer.concat([Buffer.from("Titel;Inventarnr.\n"), Buffer.from([0x93, 0x41, 0x94, 0x20, 0x96, 0x20, 0x80, 0x35, 0x20, 0x92, 0xe4]), Buffer.from(";W-1\n")]);
    assert.equal(library.previewCsv(bytes).rows[0].title, "\u201CA\u201D \u2013 \u20AC5 \u2019\u00E4");
  } finally { opened.close(); }
});

test("patron history counts overdue loans as open", () => {
  const opened = open(true);
  const { library, records, backups } = opened;
  try {
    const [loan] = records.openLoans("MB-00138");
    records.updateLoan(loan.id, { status: "overdue" });
    assert.equal(library.getReport({ type: "patron", patronId: "p1" }).active_loans, 1);
  } finally { opened.close(); }
});

const contents = path => {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return db.prepare("SELECT title FROM parity_catalog_items ORDER BY title").all().map(row => row.title); }
  finally { db.close(); }
};

test("backup replaces a confirmed file atomically and leaves it intact on failure", () => {
  const folder = mkdtempSync(join(directory, "backups-"));
  const target = join(folder, "backup.sqlite");
  writeFileSync(target, "previous backup");
  let fail = true;
  const opened = open(false, checkpoint => { if (fail && checkpoint === "backup-before-replace") throw new Error("Injected interruption."); });
  const { library, records, backups } = opened;
  try {
    library.saveCatalog({ ...draft, title: "Fictional backup item" });
    assert.throws(() => backups.saveTo(target), /Injected interruption/);
    assert.equal(readFileSync(target, "utf8"), "previous backup");
    assert.deepEqual(readdirSync(folder), ["backup.sqlite"]);
    fail = false;
    backups.saveTo(target);
    assert.deepEqual(contents(target), ["Fictional backup item"]);
    assert.deepEqual(readdirSync(folder), ["backup.sqlite"]);
  } finally { opened.close(); }
});

test("backup never overwrites the live library through another spelling or link", () => {
  const opened = open();
  const { path, library, records, backups } = opened;
  try {
    library.saveCatalog({ ...draft, title: "Fictional live item" });
    const hard = join(directory, `hard-${sequence}.sqlite`);
    linkSync(path, hard);
    const junction = join(directory, `junction-${sequence}`);
    symlinkSync(directory, junction, "junction");
    const spellings = [path, hard, join(junction, basename(path)), `${directory}${sep}.${sep}${basename(path)}`];
    if (process.platform === "win32") spellings.push(path.toUpperCase());
    for (const spelling of spellings) assert.throws(() => backups.saveTo(spelling), /differ from the library/, spelling);
    assert.deepEqual(contents(path), ["Fictional live item"]);
  } finally { opened.close(); }
});

test("automatic migration safety copies still refuse to overwrite", () => {
  const path = join(directory, "unmigrated.sqlite");
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE sentinel (value TEXT)");
  db.close();
  writeFileSync(`${path}.before-v1.bak`, "earlier safety copy");
  assert.throws(() => openLibrary(path), /already exists/);
  assert.equal(readFileSync(`${path}.before-v1.bak`, "utf8"), "earlier safety copy");
});

test("checkout offers only active patrons", async () => {
  const opened = open();
  const { library, records, backups } = opened;
  try {
    for (const status of ["active", "inactive", "suspended"]) records.addPatron({ first_name: "Fictional", last_name: status, status });
    assert.deepEqual(library.listBorrowers().map(patron => patron.name), ["Fictional active"]);
    assert.equal(library.listPatrons().length, 3);
  } finally { opened.close(); }
});

test("loan periods above 365 days are rejected on save but tolerated when stored", async () => {
  const opened = open();
  const { library, records, backups } = opened;
  try {
    const settings = library.getSettings();
    for (const change of [{ available_periods: [14, 366] }, { default_period: 400, available_periods: [400] }, { extension_period: 366 }]) {
      assert.throws(() => library.saveSettings({ ...settings, ...change }), /Invalid loan periods/);
    }
    library.saveSettings({ ...settings, default_period: 365, available_periods: [14, 365], extension_period: 365 });
    records.setSetting("loan_periods", JSON.stringify({ default_period: 500, available_periods: [7, 14, 500], extension_period: 900 }));
    assert.deepEqual(periodsOf(library), { default_period: 14, available_periods: [7, 14], extension_period: 365 });
    records.setSetting("loan_periods", JSON.stringify({ default_period: 500, available_periods: [500], extension_period: 7 }));
    assert.deepEqual(periodsOf(library), { default_period: 14, available_periods: [7, 14, 21, 28], extension_period: 7 });
    library.saveSettings(library.getSettings());
  } finally { opened.close(); }
});

test("staff cannot newly mark a medium borrowed without a loan", () => {
  const opened = open();
  const { library, records, backups } = opened;
  try {
    assert.throws(() => library.saveCatalog({ ...draft, status: "borrowed" }), { code: "ERR_BORROWED" });
    library.saveCatalog(draft);
    const [item] = library.listCatalog();
    assert.throws(() => library.saveCatalog({ ...item, status: "borrowed" }), { code: "ERR_BORROWED" });
    assert.equal(library.listCatalog()[0].status, "available");
    // Legacy import can carry "borrowed" without a loan.
    records.updateCatalogItem(item.id, { status: "borrowed" });
    library.saveCatalog({ ...item, title: "Renamed", status: "borrowed" });
    assert.equal(library.listCatalog()[0].title, "Renamed");
    library.saveCatalog({ ...item, status: "available" });
    assert.equal(library.listCatalog()[0].status, "available");
  } finally { opened.close(); }
});

test("an unknown stored status is shown raw instead of throwing", async () => {
  const { translate } = await load("src/i18n.ts");
  assert.equal(translate("de", "available"), "Verfügbar");
  for (const value of ["archived", "constructor"]) assert.equal(translate("en", value), value);
});
