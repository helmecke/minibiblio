import { build } from "esbuild";
import { chmod, link, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless acquisition and retirement rules with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-acquisitions-"));
async function bundle(entry) {
  const outfile = join(directory, `${basename(entry, ".ts")}.cjs`);
  await build({ entryPoints: [entry], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}
const { openLibrary } = await bundle("electron/database.ts");
const { validateLegacy } = await bundle("electron/legacy.ts");
const { amountText, formatAmount, openableExtension, parseAmount } = await bundle("src/acquisitions.ts");
const { clearFolder, readSelection, suggestedName, writeForOpening } = await bundle("electron/files.ts");
const { summaryHtml } = await bundle("electron/summary-html.ts");

let sequence = 0;
const nextPath = () => join(directory, `library-${++sequence}.sqlite`);
const sql = (path, work) => {
  const db = new DatabaseSync(path);
  try { return work(db); } finally { db.close(); }
};
const item = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const person = { first_name: "Fictional", last_name: "Patron", email: "", phone: "", address: "", birthdate: "", status: "active" };

const version3Tables = ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
const acquisitionTables = ["acq_invoices", "acq_invoice_items", "acq_donations", "acq_money", "acq_retirements", "acq_files", "acq_closed_years"];
/** Removes what versions 4 and 5 added, to simulate a version 3 library. */
const shelvingColumns = ["call_number", "min_age", "series", "series_volume"];
/** Removes what versions 4 and later added. */
const dropAll = ["DROP TABLE stocktake_entries", "DROP TABLE stocktake_items", "DROP TABLE stocktakes", ...shelvingColumns.map(column => `ALTER TABLE parity_catalog_items DROP COLUMN ${column}`), ...["item_covers", "acq_files", "acq_invoice_items", "acq_invoices", "acq_donations", "acq_money", "acq_retirements", "acq_closed_years"].map(table => `DROP TABLE ${table}`)].join("; ");
/** An empty column added by a later version counts as absent; a filled one still shows. */
const rows = (path, tables) => sql(path, db => Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()
  .map(row => Object.fromEntries(Object.entries(row).filter(([column, value]) => !(value === null && shelvingColumns.includes(column)))))])));
const version = path => sql(path, db => db.prepare("PRAGMA user_version").get().user_version);
const safetyCopies = async path => (await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-v4`)).sort();

/** A library as the previous application version left it, without the version 4 safety copy. */
async function version3Library() {
  const path = nextPath();
  const opened = openLibrary(path);
  opened.library.saveCatalog(item);
  opened.library.savePatron(person);
  opened.library.checkout(opened.library.listCatalog()[0].id, opened.library.listPatrons()[0].id);
  opened.close();
  sql(path, db => db.exec(`${dropAll}; PRAGMA user_version=3`));
  for (const step of [4, 5, 6, 7]) await rm(`${path}.before-v${step}.bak`);
  return path;
}

test("a version 3 library upgrades with a safety copy and unchanged rows", async () => {
  const path = await version3Library(), before = rows(path, version3Tables);
  openLibrary(path).close();
  assert.equal(version(path), 7);
  assert.deepEqual(rows(path, version3Tables), before);
  for (const table of Object.values(rows(path, acquisitionTables))) assert.deepEqual(table, []);
  assert.deepEqual(await safetyCopies(path), [`${basename(path)}.before-v4.bak`]);
  assert.equal(version(`${path}.before-v4.bak`), 3);
  assert.deepEqual(rows(`${path}.before-v4.bak`, version3Tables), before);
});

test("an interrupted version 4 upgrade leaves version 3 and the retry completes with the same safety copy", async () => {
  const path = await version3Library(), before = rows(path, version3Tables);
  assert.throws(() => openLibrary(path, checkpoint => { if (checkpoint === "schema-v4-before-commit") throw new Error("Injected upgrade failure."); }), /Injected/);
  assert.equal(version(path), 3);
  assert.deepEqual(rows(path, version3Tables), before);
  assert.deepEqual(sql(path, db => db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'acq%'").all()), []);
  const copy = await readFile(`${path}.before-v4.bak`);
  openLibrary(path).close();
  assert.equal(version(path), 7);
  assert.deepEqual(rows(path, version3Tables), before);
  assert.deepEqual(await safetyCopies(path), [`${basename(path)}.before-v4.bak`]);
  assert.deepEqual(await readFile(`${path}.before-v4.bak`), copy);
});

test("upgrading again after a rollback keeps the first safety copy and writes a second one", async () => {
  const path = await version3Library();
  openLibrary(path).close();
  const first = await readFile(`${path}.before-v4.bak`);
  await writeFile(path, first);
  sql(path, db => db.exec("UPDATE parity_catalog_items SET title='Changed after the rollback'"));
  const changed = rows(path, version3Tables);
  openLibrary(path).close();
  assert.equal(version(path), 7);
  assert.deepEqual(await readFile(`${path}.before-v4.bak`), first);
  const copies = await safetyCopies(path);
  assert.equal(copies.length, 2);
  const second = copies.find(name => name !== `${basename(path)}.before-v4.bak`);
  assert.match(second, /\.before-v4-[0-9a-f-]{36}\.bak$/);
  assert.deepEqual(rows(join(directory, second), version3Tables), changed);
});

test("a partly written version 4 safety copy is kept and a new one is taken", async () => {
  const path = await version3Library();
  await writeFile(`${path}.before-v4.bak`, "partly written");
  openLibrary(path).close();
  assert.equal(version(path), 7);
  assert.equal(await readFile(`${path}.before-v4.bak`, "utf8"), "partly written");
  assert.equal((await safetyCopies(path)).length, 2);
});

const code = expected => ({ name: "LibraryError", code: expected });
/** Rows in every acquisitions table, written directly. The file holds bytes that no text encoding would keep. */
function seedAcquisitions(path) {
  sql(path, db => {
    db.exec("PRAGMA foreign_keys=ON");
    const [first, second] = db.prepare("SELECT id FROM parity_catalog_items ORDER BY rowid").all().map(row => row.id);
    const at = "2025-03-01T10:00:00.000Z";
    db.prepare("INSERT INTO acq_invoices VALUES ('inv', 'Fictional Books', '2025-03-01', 395, 'note', ?, ?)").run(at, at);
    db.prepare("INSERT INTO acq_invoice_items VALUES (?, 'inv', 1299)").run(first);
    db.prepare("INSERT INTO acq_donations VALUES (?, '2025-04-01', 'Fictional Donor')").run(second);
    db.prepare("INSERT INTO acq_money VALUES ('money', 'funding', '2025-02-01', 5000, '', '', ?, ?)").run(at, at);
    db.prepare("INSERT INTO acq_retirements VALUES (?, '2025-05-01', 'sold', '', ?)").run(first, at);
    db.prepare("INSERT INTO acq_files VALUES ('file', 'inv', 'invoice.pdf', 256, ?, ?)").run(Uint8Array.from({ length: 256 }, (_, n) => n), at);
    db.prepare("INSERT INTO acq_closed_years VALUES (2024, '{}')").run();
  });
}
/** An open library with two copies and rows in every acquisitions table. */
function seeded() {
  const path = nextPath();
  const opened = openLibrary(path);
  opened.library.saveCatalog(item);
  opened.library.saveCatalog({ ...item, title: "Second fictional item" });
  seedAcquisitions(path);
  return { path, ...opened };
}

test("backup and restore bring back every acquisitions row", () => {
  const { path, backups, close } = seeded();
  try {
    const before = rows(path, [...version3Tables, ...acquisitionTables]);
    for (const table of acquisitionTables) assert.equal(before[table].length, 1, table);
    const backup = join(directory, `backup-${sequence}.sqlite`);
    backups.saveTo(backup);
    sql(path, db => db.exec(`${acquisitionTables.filter(t => t !== "acq_invoices").map(t => `DELETE FROM ${t}`).join("; ")}; DELETE FROM acq_invoices`));
    backups.restoreFrom(backup);
    assert.deepEqual(rows(path, [...version3Tables, ...acquisitionTables]), before);
  } finally { close(); }
});

test("a version 3 backup restores into a library without acquisitions data", () => {
  const { path, library, backups, close } = seeded();
  try {
    const backup = join(directory, `version3-${sequence}.sqlite`);
    backups.saveTo(backup);
    sql(backup, db => db.exec(`${dropAll}; PRAGMA user_version=3`));
    library.saveCatalog({ ...item, title: "Added after the backup" });
    backups.restoreFrom(backup);
    for (const [name, table] of Object.entries(rows(path, acquisitionTables))) assert.deepEqual(table, [], name);
    assert.equal(library.listCatalog().length, 2);
    assert.equal(version(path), 7);
  } finally { close(); }
});

test("damaged and unsupported backups are rejected before anything changes", async () => {
  const { path, backups, close } = seeded();
  try {
    const before = rows(path, [...version3Tables, ...acquisitionTables]);
    const damages = {
      version: "PRAGMA user_version=8",
      "old version": "PRAGMA user_version=2",
      table: "DROP TABLE acq_money",
      column: "ALTER TABLE acq_donations ADD COLUMN extra TEXT",
      reference: "PRAGMA foreign_keys=OFF; DELETE FROM acq_invoices"
    };
    for (const [name, damage] of Object.entries(damages)) {
      const broken = join(directory, `broken-${name}-${sequence}.sqlite`);
      backups.saveTo(broken);
      sql(broken, db => db.exec(damage));
      assert.throws(() => backups.restoreFrom(broken), code("ERR_BACKUP_INVALID"), name);
    }
    assert.deepEqual(rows(path, [...version3Tables, ...acquisitionTables]), before);
    assert.deepEqual((await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-restore-`)), []);
  } finally { close(); }
});

const stamp = "2026-01-02T03:04:05Z";
const legacyExport = status => ({
  format: "minibiblio-legacy", version: 1,
  source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" },
  counts: { catalog_items: 1, patrons: 0, loans: 0, app_settings: 0 },
  data: {
    catalog_items: [{ id: "11111111-1111-4111-8111-111111111111", catalog_id: "L-1", type: "book", title: "Imported fictional item", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "German", location: null, status, created_at: stamp, updated_at: stamp }],
    patrons: [], loans: [], app_settings: []
  }
});

test("legacy replacement removes all acquisitions data, which the safety copy keeps", async () => {
  const { path, library, backups, close } = seeded();
  try {
    const before = rows(path, acquisitionTables);
    backups.beforeImport();
    library.replaceLegacy(validateLegacy(legacyExport("available")).document);
    for (const [name, table] of Object.entries(rows(path, acquisitionTables))) assert.deepEqual(table, [], name);
    assert.deepEqual(library.listCatalog().map(entry => entry.catalog_id), ["L-1"]);
    const copy = (await readdir(directory)).find(name => name.startsWith(`${basename(path)}.before-import-`));
    assert.deepEqual(rows(join(directory, copy), acquisitionTables), before);
  } finally { close(); }
});

test("a legacy export with a retired status is refused", () => {
  const { summary, document } = validateLegacy(legacyExport("retired"));
  assert.deepEqual(summary.errors.map(issue => issue.code), ["unknownTypeStatus"]);
  assert.equal(document, undefined);
});

/** The moment all date rules are checked against: 15 June 2026, local time. */
const today = new Date(2026, 5, 15, 12);
function empty() {
  const path = nextPath();
  return { path, ...openLibrary(path) };
}
const money = (kind, date, amount, extra = {}) => ({ kind, date, amount, donor: "", note: "", ...extra });

test("amounts are read digit by digit with a comma or a point", () => {
  const cases = { "12,99": 1299, "12.99": 1299, "7,5": 750, "0": 0, " 3 ": 300, "0,10": 10, "0.20": 20, "-5,00": -500, "-0": 0, "10000000,00": 1000000000, "-10000000": -1000000000, "1.000,00": null, "1,234": null, "10000000,01": null, "100000000": null, "": null, "abc": null, "1,": null, ",5": null, "1e3": null, "+1": null, "--1": null };
  for (const [input, cents] of Object.entries(cases)) assert.equal(parseAmount(input), cents, JSON.stringify(input));
  assert.equal(amountText(5, "de"), "0,05");
  assert.equal(amountText(-123456, "en"), "-1234.56");
  assert.equal(formatAmount(-500, "de"), "-5,00\u00a0€");
  assert.equal(formatAmount(123456, "en"), "€1,234.56");
});

test("the balance is exact to the cent and only warns by being negative", () => {
  const { acquisitions, close } = empty();
  try {
    assert.equal(acquisitions.overview().balance, 0);
    acquisitions.saveMoney(money("funding", "2026-02-01", parseAmount("0,10")), today);
    acquisitions.saveMoney(money("funding", "2026-02-02", parseAmount("0,20")), today);
    assert.equal(acquisitions.overview().balance, 30);
    assert.equal(acquisitions.overview().totals.funding, 30);
    acquisitions.saveMoney(money("donation", "2026-02-03", 5000, { donor: "Fictional Donor" }), today);
    acquisitions.saveMoney(money("refund", "2026-02-04", 70, { donor: "ignored", note: "Damaged item" }), today);
    acquisitions.saveMoney(money("opening", "2026-01-01", -10000), today);
    const overview = acquisitions.overview();
    assert.equal(overview.balance, -4900);
    assert.deepEqual(overview.totals, { funding: 30, donation: 5000, refund: 70, invoices: 0 });
    assert.deepEqual(overview.money.map(entry => [entry.kind, entry.donor]), [["refund", ""], ["donation", "Fictional Donor"], ["funding", ""], ["funding", ""], ["opening", ""]]);
  } finally { close(); }
});

test("there is one opening balance, and records before its date are not counted", () => {
  const { acquisitions, close } = empty();
  try {
    acquisitions.saveMoney(money("opening", "2026-03-01", 10000), today);
    assert.throws(() => acquisitions.saveMoney(money("opening", "2026-04-01", 1), today), code("ERR_OPENING"));
    for (const date of ["2026-02-28", "2026-03-01", "2026-03-02"]) acquisitions.saveMoney(money("funding", date, 100), today);
    assert.deepEqual(acquisitions.overview().money.map(entry => [entry.date, entry.counted]), [["2026-03-02", true], ["2026-03-01", true], ["2026-03-01", true], ["2026-02-28", false]]);
    assert.equal(acquisitions.overview().balance, 10200);
    const opening = acquisitions.overview().money.find(entry => entry.kind === "opening");
    acquisitions.saveMoney({ ...opening, amount: 0 }, today);
    assert.equal(acquisitions.overview().balance, 200);
    const funding = acquisitions.overview().money.find(entry => entry.date === "2026-03-02");
    assert.throws(() => acquisitions.saveMoney({ ...funding, kind: "opening" }, today), code("ERR_OPENING"));
    acquisitions.saveMoney({ ...funding, amount: 250 }, today);
    assert.equal(acquisitions.overview().balance, 350);
    acquisitions.deleteMoney(funding.id);
    acquisitions.deleteMoney(opening.id);
    assert.equal(acquisitions.overview().balance, 200);
    assert.throws(() => acquisitions.deleteMoney(funding.id), code("ERR_NOT_FOUND"));
    assert.throws(() => acquisitions.saveMoney(funding, today), code("ERR_NOT_FOUND"));
  } finally { close(); }
});

test("money entries need a known kind and a positive amount within the limit", () => {
  const { acquisitions, close } = empty();
  try {
    for (const entry of [money("funding", "2026-01-01", 0), money("refund", "2026-01-01", -1), money("donation", "2026-01-01", 1.5), money("funding", "2026-01-01", 1000000001), money("opening", "2026-01-01", -1000000001), money("sale", "2026-01-01", 1)]) {
      assert.throws(() => acquisitions.saveMoney(entry, today), code("ERR_INPUT"), JSON.stringify(entry));
    }
    assert.deepEqual(acquisitions.overview().money, []);
  } finally { close(); }
});

test("record dates run from 1900-01-01 to today", () => {
  const { acquisitions, close } = empty();
  try {
    for (const date of ["1899-12-31", "2026-06-16", "2026-02-30", "2026-6-1", ""]) assert.throws(() => acquisitions.saveMoney(money("funding", date, 1), today), code("ERR_DATE"), date);
    for (const date of ["1900-01-01", "2026-06-15"]) acquisitions.saveMoney(money("funding", date, 1), today);
    assert.equal(acquisitions.overview().money.length, 2);
  } finally { close(); }
});

/** Two copies without an origin, and a helper for invoices. */
function shelf() {
  const opened = empty();
  opened.library.saveCatalog({ ...item, title: "First" });
  opened.library.saveCatalog({ ...item, title: "Second" });
  const id = title => opened.library.listCatalog().find(entry => entry.title === title).id;
  return { ...opened, first: id("First"), second: id("Second") };
}
const copy = title => ({ title, author: "", type: "book", isbn: "", publisher: "", year: "", language: "German" });
const invoice = (lines, extra = {}) => ({ supplier: "Fictional Books", date: "2026-03-01", shipping: 0, note: "", lines, ...extra });
const invoiceRows = path => rows(path, ["acq_invoices", "acq_invoice_items", "parity_catalog_items", "parity_settings"]);
const retire = (path, itemId, date = "2026-05-01") => sql(path, db => db.prepare("INSERT INTO acq_retirements VALUES (?, ?, 'outdated', '', ?)").run(itemId, date, "2026-05-01T00:00:00Z"));

test("an invoice creates and links copies, and its total includes shipping", () => {
  const { library, acquisitions, first, close } = shelf();
  try {
    const next = library.previewCatalogId().next_id;
    const id = acquisitions.saveInvoice(invoice([{ copy: copy("New copy"), price: parseAmount("12,99") }, { itemId: first, price: parseAmount("7.50") }], { shipping: parseAmount("3,95") }), today);
    const [saved] = acquisitions.overview().invoices;
    assert.equal(saved.id, id);
    assert.equal(saved.total, 2444);
    assert.deepEqual(saved.lines.map(line => [line.title, line.price]), [["New copy", 1299], ["First", 750]]);
    const added = library.listCatalog().find(entry => entry.title === "New copy");
    assert.deepEqual([added.catalog_id, added.status, library.listCatalog().length], [next, "available", 3]);
    assert.equal(acquisitions.overview().balance, -2444);
  } finally { close(); }
});

test("the balance is exact and counts invoices from the opening date on", () => {
  const { acquisitions, first, second, close } = shelf();
  try {
    acquisitions.saveMoney(money("opening", "2026-03-01", 10000), today);
    acquisitions.saveMoney(money("funding", "2026-03-02", 10), today);
    acquisitions.saveMoney(money("funding", "2026-03-03", 20), today);
    acquisitions.saveInvoice(invoice([{ itemId: first, price: 10000 }], { shipping: 29 }), today);
    acquisitions.saveInvoice(invoice([{ itemId: second, price: 500 }], { date: "2026-02-28" }), today);
    const overview = acquisitions.overview();
    assert.equal(overview.balance, 1);
    assert.equal(overview.totals.invoices, 10029);
    assert.deepEqual(overview.invoices.map(entry => [entry.date, entry.counted, entry.lines.length]), [["2026-03-01", true, 1], ["2026-02-28", false, 1]]);
  } finally { close(); }
});

test("an invalid invoice is rejected completely, without consuming catalog numbers", () => {
  const { path, acquisitions, first, close } = shelf();
  try {
    const before = invoiceRows(path);
    const line = { copy: copy("Not created"), price: 100 };
    const cases = [
      [invoice([line], { supplier: "  " }), "ERR_INPUT"], [invoice([]), "ERR_INPUT"], [invoice([line], { date: "" }), "ERR_DATE"],
      [invoice([line], { date: "1899-12-31" }), "ERR_DATE"], [invoice([line], { date: "2026-06-16" }), "ERR_DATE"],
      [invoice([line], { shipping: -1 }), "ERR_INPUT"], [invoice([{ ...line, price: -1 }]), "ERR_INPUT"], [invoice([{ ...line, price: 1.5 }]), "ERR_INPUT"],
      [invoice([line, { copy: copy(""), price: 1 }]), "ERR_INPUT"], [invoice([line, { itemId: "missing", price: 1 }]), "ERR_NOT_FOUND"],
      [invoice([{ itemId: first, price: 1 }, { itemId: first, price: 2 }]), "ERR_INPUT"], [invoice([line], { id: "missing" }), "ERR_NOT_FOUND"]
    ];
    for (const [input, expected] of cases) assert.throws(() => acquisitions.saveInvoice(input, today), code(expected), JSON.stringify(input));
    assert.deepEqual(invoiceRows(path), before);
    for (const date of ["1900-01-01", "2026-06-15"]) acquisitions.saveInvoice(invoice([{ copy: copy(date), price: 0 }], { date }), today);
  } finally { close(); }
});

test("a copy has one origin and a retired copy cannot be added", () => {
  const { path, acquisitions, first, second, close } = shelf();
  try {
    acquisitions.saveInvoice(invoice([{ itemId: first, price: 1 }]), today);
    assert.throws(() => acquisitions.saveInvoice(invoice([{ itemId: first, price: 1 }]), today), code("ERR_ORIGIN"));
    sql(path, db => db.prepare("INSERT INTO acq_donations VALUES (?, '2026-01-01', '')").run(second));
    assert.throws(() => acquisitions.saveInvoice(invoice([{ itemId: second, price: 1 }]), today), code("ERR_ORIGIN"));
    sql(path, db => db.exec("DELETE FROM acq_donations"));
    retire(path, second);
    assert.throws(() => acquisitions.saveInvoice(invoice([{ itemId: second, price: 1 }]), today), code("ERR_RETIRED"));
    assert.equal(acquisitions.overview().invoices.length, 1);
  } finally { close(); }
});

test("an invoice holding a retired copy can be corrected, lines removed and the invoice deleted", () => {
  const { path, library, acquisitions, first, second, close } = shelf();
  try {
    const id = acquisitions.saveInvoice(invoice([{ itemId: first, price: 100 }, { itemId: second, price: 200 }]), today);
    retire(path, first);
    acquisitions.saveInvoice(invoice([{ itemId: first, price: 100 }, { itemId: second, price: 200 }], { id, shipping: 50 }), today);
    assert.equal(acquisitions.overview().invoices[0].total, 350);
    assert.equal(sql(path, db => db.prepare("SELECT COUNT(*) AS n FROM acq_retirements").get().n), 1);
    acquisitions.saveInvoice(invoice([{ itemId: first, price: 100 }], { id }), today);
    assert.deepEqual(acquisitions.overview().invoices[0].lines.map(line => line.itemId), [first]);
    assert.equal(acquisitions.overview().balance, -100);
    library.deleteCatalog(second);
    assert.throws(() => library.deleteCatalog(first), code("ERR_ACQUIRED"));
    sql(path, db => db.prepare("INSERT INTO acq_files VALUES ('file', ?, 'a.pdf', 1, x'00', '2026-01-01')").run(id));
    sql(path, db => db.exec("DELETE FROM acq_retirements"));
    acquisitions.deleteInvoice(id);
    assert.deepEqual(rows(path, ["acq_invoices", "acq_invoice_items", "acq_files"]), { acq_invoices: [], acq_invoice_items: [], acq_files: [] });
    assert.equal(acquisitions.overview().balance, 0);
    assert.deepEqual(library.listCatalog().map(entry => entry.id), [first]);
    library.deleteCatalog(first);
    assert.throws(() => acquisitions.deleteInvoice(id), code("ERR_NOT_FOUND"));
  } finally { close(); }
});

const donate = (items, extra = {}) => ({ date: "2026-04-01", donor: "", items, ...extra });

test("donated copies need no origin and leave the balance alone", () => {
  const { path, library, acquisitions, first, second, close } = shelf();
  try {
    acquisitions.addDonations(donate([{ itemId: first }, { copy: copy("Donated new") }]), today);
    assert.deepEqual(acquisitions.overview().donations.map(entry => [entry.title, entry.date, entry.donor]), [["Donated new", "2026-04-01", ""], ["First", "2026-04-01", ""]]);
    assert.equal(acquisitions.overview().balance, 0);
    assert.deepEqual(library.listBooks().find(book => book.id === first).origin, { type: "donation", date: "2026-04-01", donor: "" });
    assert.equal(library.listBooks().find(book => book.id === second).origin, undefined);
    const before = invoiceRows(path);
    assert.throws(() => acquisitions.addDonations(donate([{ copy: copy("Not created") }, { itemId: first }]), today), code("ERR_ORIGIN"));
    assert.throws(() => acquisitions.addDonations(donate([{ itemId: second }, { itemId: second }]), today), code("ERR_ORIGIN"));
    assert.throws(() => acquisitions.saveInvoice(invoice([{ itemId: first, price: 1 }]), today), code("ERR_ORIGIN"));
    acquisitions.saveInvoice(invoice([{ itemId: second, price: 1 }]), today);
    assert.throws(() => acquisitions.addDonations(donate([{ itemId: second }]), today), code("ERR_ORIGIN"));
    acquisitions.deleteInvoice(acquisitions.overview().invoices[0].id);
    retire(path, second);
    assert.throws(() => acquisitions.addDonations(donate([{ itemId: second }]), today), code("ERR_RETIRED"));
    for (const date of ["1899-12-31", "2026-06-16"]) assert.throws(() => acquisitions.addDonations(donate([{ copy: copy("Not created") }], { date }), today), code("ERR_DATE"));
    assert.throws(() => acquisitions.addDonations(donate([]), today), code("ERR_INPUT"));
    assert.deepEqual(invoiceRows(path), before);
  } finally { close(); }
});

const picture = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
const found = (title, cover) => ({ ...copy(title), author: "Fictional Author", isbn: "9783551551672", publisher: "Fictional Press", year: "1998", ...(cover && { cover }) });
const details = entry => [entry.author, entry.isbn, entry.publisher, entry.year, entry.language, entry.cover?.source];
const covers = path => sql(path, db => db.prepare("SELECT source, isbn, hex(image) AS image FROM item_covers ORDER BY rowid").all().map(row => ({ ...row })));

test("invoices and donations create complete copies with their covers", () => {
  const { path, library, acquisitions, close } = shelf();
  try {
    acquisitions.saveInvoice(invoice([{ copy: found("Bought", { source: "openlibrary", image: picture.toString("base64") }), price: 100 }]), today);
    acquisitions.addDonations(donate([{ copy: found("Given", { source: "dnb", isbn: "9783551551672" }) }, { copy: found("Given without cover") }]), today);
    const entry = title => library.listCatalog().find(one => one.title === title);
    const expected = ["Fictional Author", "9783551551672", "Fictional Press", "1998", "German"];
    assert.deepEqual(details(entry("Bought")), [...expected, "openlibrary"]);
    assert.deepEqual(details(entry("Given")), [...expected, "dnb"]);
    assert.deepEqual(details(entry("Given without cover")), [...expected, undefined]);
    assert.equal(library.listBooks().find(book => book.title === "Given").origin.type, "donation");
    assert.deepEqual(covers(path), [{ source: "openlibrary", isbn: null, image: picture.toString("hex").toUpperCase() }, { source: "dnb", isbn: "9783551551672", image: "" }]);
  } finally { close(); }
});

test("a rejected invoice or donation stores no copy and no cover", () => {
  const { path, acquisitions, first, close } = shelf();
  try {
    const before = invoiceRows(path);
    const line = { copy: found("Not created", { source: "file", image: picture.toString("base64") }), price: 100 };
    const bad = change => ({ copy: { ...found("Bad"), ...change }, price: 1 });
    for (const [second, expected] of [[bad({ cover: { source: "file", image: "no picture" } }), "ERR_INPUT"], [bad({ year: "19x8" }), "ERR_INPUT"], [{ itemId: "missing", price: 1 }, "ERR_NOT_FOUND"]]) {
      assert.throws(() => acquisitions.saveInvoice(invoice([line, second]), today), code(expected));
    }
    assert.throws(() => acquisitions.addDonations(donate([{ copy: line.copy }, { itemId: "missing" }]), today), code("ERR_NOT_FOUND"));
    assert.deepEqual(invoiceRows(path), before);
    assert.deepEqual(covers(path), []);
    acquisitions.saveInvoice(invoice([{ itemId: first, price: 1 }]), today);
    assert.equal(acquisitions.overview().invoices.length, 1);
  } finally { close(); }
});

test("donation records can be changed and removed, and go with a deleted copy", () => {
  const { library, acquisitions, first, second, close } = shelf();
  try {
    acquisitions.addDonations(donate([{ itemId: first }, { itemId: second }]), today);
    acquisitions.updateDonation({ itemId: first, date: "2025-12-24", donor: " Fictional Donor " }, today);
    assert.deepEqual(library.listBooks().find(book => book.id === first).origin, { type: "donation", date: "2025-12-24", donor: "Fictional Donor" });
    assert.throws(() => acquisitions.updateDonation({ itemId: first, date: "2026-06-16", donor: "" }, today), code("ERR_DATE"));
    acquisitions.removeDonation(first);
    assert.equal(library.listBooks().find(book => book.id === first).origin, undefined);
    assert.equal(library.listCatalog().length, 2);
    assert.throws(() => acquisitions.removeDonation(first), code("ERR_NOT_FOUND"));
    assert.throws(() => acquisitions.updateDonation({ itemId: first, date: "2026-01-01", donor: "" }, today), code("ERR_NOT_FOUND"));
    library.deleteCatalog(second);
    assert.deepEqual(acquisitions.overview().donations, []);
  } finally { close(); }
});

const retirement = (itemIds, extra = {}) => ({ itemIds, date: "2026-05-01", reason: "outdated", note: "", ...extra });
const retirementRows = path => rows(path, ["acq_retirements"]).acq_retirements;

test("several copies are retired at once, within the date range, all or none", () => {
  const { path, library, acquisitions, first, second, close } = shelf();
  try {
    library.savePatron(person);
    library.checkout(second, library.listPatrons()[0].id);
    assert.throws(() => acquisitions.retire(retirement([first, second]), today), code("ERR_RETIRE_ON_LOAN"));
    library.returnBook(second);
    library.saveCatalog({ ...item, title: "Legacy borrowed" });
    const legacy = library.listCatalog().find(entry => entry.title === "Legacy borrowed").id;
    sql(path, db => db.prepare("UPDATE parity_catalog_items SET status='borrowed' WHERE id=?").run(legacy));
    assert.throws(() => acquisitions.retire(retirement([first, legacy]), today), code("ERR_RETIRE_ON_LOAN"));
    assert.throws(() => acquisitions.retire(retirement([first, "missing"]), today), code("ERR_NOT_FOUND"));
    for (const date of ["1899-12-31", "2026-06-16", ""]) assert.throws(() => acquisitions.retire(retirement([first], { date }), today), code("ERR_DATE"));
    for (const extra of [{ reason: "stolen" }, { itemIds: [] }, { itemIds: [first, first] }]) assert.throws(() => acquisitions.retire(retirement([first], extra), today), code("ERR_INPUT"));
    assert.deepEqual(retirementRows(path), []);
    acquisitions.retire(retirement([first, second], { note: "Fictional note" }), today);
    for (const id of [first, second]) assert.deepEqual(library.listBooks().find(book => book.id === id).retirement, { date: "2026-05-01", reason: "outdated", note: "Fictional note", locked: false });
    assert.throws(() => acquisitions.retire(retirement([first]), today), code("ERR_RETIRED"));
    assert.equal(acquisitions.overview().balance, 0);
    for (const date of ["1900-01-01", "2026-06-15"]) {
      acquisitions.undoRetirement(first);
      acquisitions.retire(retirement([first], { date, reason: "sold" }), today);
    }
  } finally { close(); }
});

test("a retired copy cannot circulate, keeps its details editable and returns unchanged", () => {
  const { library, acquisitions, first, close } = shelf();
  try {
    library.savePatron(person);
    const patron = library.listPatrons()[0].id;
    library.checkout(first, patron);
    library.returnBook(first);
    acquisitions.saveInvoice(invoice([{ itemId: first, price: 100 }]), today);
    library.saveCatalog({ ...item, title: "First", id: first, status: "damaged" });
    const before = library.listBooks().find(book => book.id === first);
    acquisitions.retire(retirement([first]), today);
    assert.throws(() => library.checkout(first, patron), code("ERR_RETIRED"));
    for (const status of ["available", "lost"]) assert.throws(() => library.saveCatalog({ ...item, id: first, status }), code("ERR_RETIRED"));
    library.saveCatalog({ ...item, title: "Edited", id: first, status: "damaged" });
    const number = library.listCatalog().find(entry => entry.id === first).catalog_id;
    assert.equal(library.importCsv(Buffer.from(`title,catalog_id\nRenamed by CSV,${number}\n`), "update").updated_count, 1);
    const retired = library.listBooks().find(book => book.id === first);
    assert.deepEqual([retired.title, retired.status, Boolean(retired.retirement)], ["Renamed by CSV", "damaged", true]);
    acquisitions.undoRetirement(first);
    const restored = library.listBooks().find(book => book.id === first);
    assert.equal(restored.retirement, undefined);
    assert.deepEqual([restored.status, restored.origin, restored.history], [before.status, before.origin, before.history]);
    assert.throws(() => acquisitions.undoRetirement(first), code("ERR_NOT_FOUND"));
  } finally { close(); }
});

test("a lost copy stays current until retired, and deleting a copy removes its retirement", () => {
  const { path, library, acquisitions, first, second, close } = shelf();
  try {
    library.saveCatalog({ ...item, title: "First", id: first, status: "lost" });
    assert.equal(library.listBooks().find(book => book.id === first).retirement, undefined);
    acquisitions.addDonations(donate([{ itemId: second }]), today);
    acquisitions.retire(retirement([first, second], { reason: "lost" }), today);
    library.deleteCatalog(first);
    library.deleteCatalog(second);
    assert.deepEqual(retirementRows(path), []);
    assert.deepEqual(acquisitions.overview().donations, []);
  } finally { close(); }
});

const MB20 = 20 * 1024 * 1024;
const fileRows = path => sql(path, db => db.prepare("SELECT name, size, content FROM acq_files ORDER BY rowid").all());
function invoiced() {
  const opened = shelf();
  const invoiceId = opened.acquisitions.saveInvoice(invoice([{ itemId: opened.first, price: 100 }]), today);
  return { ...opened, invoiceId };
}

test("files up to 20 MB are attached all together or not at all, and listed without contents", () => {
  const { path, acquisitions, invoiceId, close } = invoiced();
  try {
    const largest = new Uint8Array(MB20);
    largest[MB20 - 1] = 7;
    assert.throws(() => acquisitions.addFiles(invoiceId, [{ name: "small.txt", content: Uint8Array.of(1) }, { name: "large.bin", content: new Uint8Array(MB20 + 1) }]), code("ERR_FILE_SIZE"));
    assert.throws(() => acquisitions.addFiles("missing", [{ name: "a.pdf", content: Uint8Array.of(1) }]), code("ERR_NOT_FOUND"));
    assert.throws(() => acquisitions.addFiles(invoiceId, [{ name: "", content: Uint8Array.of(1) }]), code("ERR_INPUT"));
    assert.deepEqual(fileRows(path), []);
    acquisitions.addFiles(invoiceId, [{ name: "exactly.bin", content: largest }, { name: "empty.txt", content: new Uint8Array() }]);
    const [listed] = acquisitions.overview().invoices;
    assert.deepEqual(listed.files.map(file => [file.name, file.size, Object.keys(file)]), [["exactly.bin", MB20, ["id", "name", "size"]], ["empty.txt", 0, ["id", "name", "size"]]]);
    assert.deepEqual(Buffer.from(acquisitions.file(listed.files[0].id).content), Buffer.from(largest));
    acquisitions.deleteFile(listed.files[0].id);
    assert.throws(() => acquisitions.deleteFile(listed.files[0].id), code("ERR_NOT_FOUND"));
    assert.throws(() => acquisitions.file(listed.files[0].id), code("ERR_NOT_FOUND"));
    assert.deepEqual(fileRows(path).map(file => file.name), ["empty.txt"]);
    acquisitions.deleteInvoice(invoiceId);
    assert.deepEqual(fileRows(path), []);
  } finally { close(); }
});

test("only PDF and image files are written for opening, under a generated name", async () => {
  const folder = join(directory, `opened-${++sequence}`);
  for (const name of ["a.pdf", "A.PDF", "scan.Jpeg", "b.png", "c.jpg", "d.gif", "e.webp", "f.bmp", "g.tif", "h.tiff", "evil.exe.pdf", "CON.pdf", "..\\..\\up.pdf", "../../up.pdf", ".pdf"]) {
    const path = writeForOpening(folder, name, Uint8Array.of(1, 2, 3));
    assert.equal(path, join(dirname(path), `attachment.${openableExtension(name)}`), name);
    assert.equal(dirname(dirname(path)), folder, name);
    assert.deepEqual([...await readFile(path)], [1, 2, 3]);
  }
  for (const name of ["a.exe", "a.pdf.exe", "a.svg", "a.html", "a.docx", "a.pdf.", "a.pdf ", "a.pdf:evil.exe", "a.pdf::$DATA", "pdf", "a.lnk", "", "a."]) {
    assert.throws(() => writeForOpening(folder, name, Uint8Array.of(1)), code("ERR_FILE_TYPE"), name);
  }
  const marker = join(directory, `marker-${sequence}`);
  await writeFile(marker, "kept");
  clearFolder(folder);
  assert.deepEqual(await readdir(folder), []);
  assert.equal(await readFile(marker, "utf8"), "kept");
  clearFolder(join(directory, "never-created"));
});

test("the suggested name for saving holds no path or device name", () => {
  const cases = { "Rechnung März.pdf": "Rechnung März.pdf", "a/b\\c:d.pdf": "a_b_c_d.pdf", "trail. . ": "trail", "": "attachment", "...": "attachment", "CON": "_CON", "nul.txt": "_nul.txt", "a<b>|?*\".pdf": "a_b_____.pdf" };
  for (const [name, expected] of Object.entries(cases)) assert.equal(suggestedName(name), expected, JSON.stringify(name));
});

test("saving an attachment or a summary never replaces the library, by any path or a hard link", async () => {
  const { path, backups, close } = empty();
  try {
    const before = await readFile(path);
    const hard = join(directory, `hard-${sequence}.pdf`);
    await link(path, hard);
    for (const target of [path, hard, join(directory, ".", basename(path))]) assert.throws(() => backups.writeOutside(target, Uint8Array.of(1)), code("ERR_SAVE_TARGET"), target);
    assert.deepEqual(await readFile(path), before);
    const free = join(directory, `saved-${sequence}.pdf`);
    backups.writeOutside(free, Uint8Array.of(1, 2));
    assert.deepEqual([...await readFile(free)], [1, 2]);
  } finally { close(); }
});

test("saving an export or a backup never touches the library's journal, write-ahead log or shared memory", async () => {
  const folder = await mkdtemp(join(directory, "companions-"));
  const path = join(folder, "library.sqlite");
  const { backups, close } = openLibrary(path);
  const writer = new DatabaseSync(path);
  try {
    // An open write transaction: the journal on disk is what a crash would be recovered from.
    writer.exec("BEGIN IMMEDIATE; INSERT INTO parity_settings VALUES ('fiction', 'x', 'x')");
    const journal = `${path}-journal`, live = await readFile(journal);
    assert.ok(live.length > 0);
    const hard = join(folder, "hard.csv");
    await link(journal, hard);
    const junction = `${folder}-junction`;
    await symlink(folder, junction, "junction");
    const targets = [hard];
    for (const suffix of ["-journal", "-wal", "-shm"]) {
      // The log and the shared memory do not exist at this moment.
      targets.push(path + suffix, join(folder, ".", basename(path) + suffix), join(junction, basename(path) + suffix));
      if (process.platform === "win32") targets.push((path + suffix).toUpperCase());
    }
    try {
      const dangling = join(folder, "dangling.csv");
      await symlink(`${path}-wal`, dangling, "file");
      targets.push(dangling);
    } catch (error) { if (error.code !== "EPERM") throw error; }
    for (const target of targets) {
      assert.throws(() => backups.writeOutside(target, Uint8Array.of(1)), code("ERR_SAVE_TARGET"), target);
      assert.throws(() => backups.saveTo(target), code("ERR_BACKUP_TARGET"), target);
    }
    assert.deepEqual(await readFile(journal), live);
    for (const suffix of ["-wal", "-shm"]) await assert.rejects(readFile(path + suffix), { code: "ENOENT" });
    writer.exec("COMMIT");
    // A file that only resembles one of them is an ordinary destination.
    backups.writeOutside(`${path}-journal.csv`, Uint8Array.of(1));
  } finally { writer.close(); close(); }
});

test("a save that fails leaves the previous file whole and no temporary file", async () => {
  const folder = await mkdtemp(join(directory, "replace-"));
  const target = join(folder, "catalog.csv");
  await writeFile(target, "previous export");
  let fail = true;
  const { backups, close } = openLibrary(nextPath(), checkpoint => {
    if (checkpoint === "export-before-replace" && fail) throw new Error("Injected interruption.");
  });
  try {
    assert.throws(() => backups.writeOutside(target, Buffer.from("new export")), code("ERR_FILE_WRITE"));
    assert.equal(await readFile(target, "utf8"), "previous export");
    assert.deepEqual(await readdir(folder), ["catalog.csv"]);
    fail = false;
    backups.writeOutside(target, Buffer.from("new export"));
    assert.equal(await readFile(target, "utf8"), "new export");
    assert.deepEqual(await readdir(folder), ["catalog.csv"]);
  } finally { close(); }
});

test("a destination that another program holds open or that is read-only is reported and stays whole", { skip: process.platform !== "win32" }, async () => {
  const folder = await mkdtemp(join(directory, "held-"));
  const held = join(folder, "held.csv"), readOnly = join(folder, "read-only.csv");
  await writeFile(held, "previous export");
  await writeFile(readOnly, "previous export");
  await chmod(readOnly, 0o444);
  // Opened as many programs open a file: others may read and write it, but not delete or replace it.
  const holder = spawn("powershell", ["-NoProfile", "-Command", `$file = [IO.File]::Open('${held}', 'Open', 'Read', 'ReadWrite'); 'held'; $null = [Console]::In.ReadLine(); $file.Close()`]);
  const { backups, close } = empty();
  try {
    await once(holder.stdout, "data");
    for (const target of [held, readOnly]) {
      assert.throws(() => backups.writeOutside(target, Buffer.from("new export")), code("ERR_FILE_WRITE"), target);
      assert.equal(await readFile(target, "utf8"), "previous export", target);
    }
    assert.deepEqual((await readdir(folder)).sort(), ["held.csv", "read-only.csv"]);
  } finally {
    holder.stdin.end("\n");
    await once(holder, "exit");
    await chmod(readOnly, 0o644);
    close();
  }
});

test("what the legacy migration stores, the export writes and the import takes back unchanged", () => {
  const row = (number, changes) => ({ id: `${number}1111111-1111-4111-8111-111111111111`, catalog_id: `L-${number}`, type: "book", title: "Legacy", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "English", location: null, status: "available", created_at: "2026-01-02T03:04:05Z", updated_at: "2026-01-02T03:04:05Z", ...changes });
  const items = [
    row(1, { title: "t".repeat(500), author: "a".repeat(255), isbn: "9".repeat(20), publisher: "p".repeat(255), genre: "g".repeat(100), language: "l".repeat(50), location: "o".repeat(100), year: 9999, description: "=".repeat(1000000) }),
    row(2, { year: 0, language: " x ", title: " padded ", author: "   " })
  ];
  const document = list => ({ format: "minibiblio-legacy", version: 1, source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" }, counts: { catalog_items: list.length, patrons: 0, loans: 0, app_settings: 0 }, data: { catalog_items: list, patrons: [], loans: [], app_settings: [] } });
  const source = empty(), target = empty();
  try {
    // Beyond the limits of an import, the migration stores nothing at all.
    for (const changes of [{ year: -1 }, { year: 10000 }, { author: "a".repeat(256) }, { language: " " }]) assert.ok(validateLegacy(document([row(3, changes)])).summary.errors.length, JSON.stringify(changes));
    const tooLong = validateLegacy(document([row(3, { description: "d".repeat(1000001) })]));
    assert.throws(() => source.library.replaceLegacy(tooLong.document), code("ERR_INPUT"));
    source.library.replaceLegacy(validateLegacy(document(items)).document);
    const file = source.library.exportCsv(false, "en");
    assert.deepEqual(target.library.importCsv(file), { success_count: 2, skipped_count: 0, updated_count: 0, error_count: 0, errors: [] });
    const values = library => library.listCatalog().map(({ id, ...entry }) => entry).sort((a, b) => a.catalog_id.localeCompare(b.catalog_id));
    assert.deepEqual(values(target.library), values(source.library));
  } finally { source.close(); target.close(); }
});

test("attached files keep identical contents through backup and restore", () => {
  const { acquisitions, backups, invoiceId, close } = invoiced();
  try {
    const content = Uint8Array.from({ length: 300000 }, (_, n) => (n * 31) % 256);
    acquisitions.addFiles(invoiceId, [{ name: "invoice.pdf", content }]);
    const id = acquisitions.overview().invoices[0].files[0].id;
    const backup = join(directory, `files-${sequence}.sqlite`);
    backups.saveTo(backup);
    acquisitions.deleteFile(id);
    backups.restoreFrom(backup);
    assert.deepEqual(Buffer.from(acquisitions.file(id).content), Buffer.from(content));
  } finally { close(); }
});

const text = html => html.replace(/<style>.*<\/style>/s, "").replace(/<[^>]+>/g, "\n").replaceAll("\u00a0", " ");
/** Two years of records with donor names and notes that must never be printed. */
function twoYears() {
  const opened = shelf();
  const { acquisitions, library, first, second } = opened;
  acquisitions.saveMoney(money("opening", "2025-03-01", 10000, { note: "SECRET-opening" }), today);
  acquisitions.saveMoney(money("funding", "2025-02-01", 700, { note: "SECRET-early" }), today);
  acquisitions.saveMoney(money("donation", "2025-04-01", 5000, { donor: "SECRET-money-donor", note: "SECRET-money" }), today);
  acquisitions.saveMoney(money("refund", "2026-02-01", 300, { note: "SECRET-refund" }), today);
  acquisitions.saveMoney(money("funding", "2026-02-02", 2000), today);
  acquisitions.saveInvoice(invoice([{ itemId: first, price: 1299 }, { copy: copy("<b>Markup</b> & 'quotes'"), price: 750 }], { date: "2025-05-01", shipping: 395, note: "SECRET-invoice", supplier: "Supplier <script>" }), today);
  acquisitions.addDonations(donate([{ itemId: second }, { copy: copy("Donated next year") }], { date: "2026-01-05", donor: "SECRET-media-donor" }), today);
  acquisitions.retire(retirement([first], { date: "2026-03-01", reason: "sold", note: "SECRET-retirement" }), today);
  return { ...opened, numbers: Object.fromEntries(library.listCatalog().map(entry => [entry.title, entry.catalog_id])) };
}

test("a yearly summary holds only that year's records and reconciles", () => {
  const { acquisitions, numbers, close } = twoYears();
  try {
    const opening = acquisitions.summary(2025);
    assert.deepEqual(opening.balance, { opening: 10000, openingDate: "2025-03-01", totals: { funding: 0, donation: 5000, refund: 0, invoices: 2444 }, closing: 12556 });
    assert.deepEqual(opening.money, [{ date: "2025-02-01", kind: "funding", amount: 700, counted: false }, { date: "2025-04-01", kind: "donation", amount: 5000, counted: true }]);
    assert.deepEqual(opening.invoices, [{ date: "2025-05-01", supplier: "Supplier <script>", shipping: 395, total: 2444, counted: true, items: [{ catalogId: numbers.First, title: "First", price: 1299 }, { catalogId: numbers["<b>Markup</b> & 'quotes'"], title: "<b>Markup</b> & 'quotes'", price: 750 }] }]);
    assert.deepEqual([opening.donated, opening.retired], [[], []]);
    const next = acquisitions.summary(2026);
    assert.deepEqual(next.balance, { opening: 12556, openingDate: null, totals: { funding: 2000, donation: 0, refund: 300, invoices: 0 }, closing: 14856 });
    assert.equal(next.balance.closing, acquisitions.overview().balance);
    assert.deepEqual(next.invoices, []);
    assert.deepEqual(next.donated.map(entry => [entry.date, entry.catalogId, entry.title]), [["2026-01-05", numbers.Second, "Second"], ["2026-01-05", numbers["Donated next year"], "Donated next year"]]);
    assert.deepEqual(next.retired, [{ date: "2026-03-01", catalogId: numbers.First, title: "First", reason: "sold" }]);
    for (const year of [1899, 10000, 2026.5]) assert.throws(() => acquisitions.summary(year), code("ERR_INPUT"));
  } finally { close(); }
});

test("a year before the opening balance has no balance and no totals but lists its records", () => {
  const { acquisitions, close } = twoYears();
  try {
    acquisitions.saveMoney(money("funding", "2024-06-01", 4200), today);
    const earlier = acquisitions.summary(2024);
    assert.equal(earlier.balance, null);
    assert.deepEqual(earlier.money, [{ date: "2024-06-01", kind: "funding", amount: 4200, counted: false }]);
    const printed = text(summaryHtml(earlier, "en"));
    assert.ok(printed.includes("There is no balance for this year") && printed.includes("€42.00"));
    for (const label of ["Opening balance", "Closing balance", "Fixed funding\n\n€"]) assert.ok(!printed.includes(label), label);
  } finally { close(); }
});

test("without an opening balance every earlier record counts", () => {
  const { acquisitions, close } = empty();
  try {
    acquisitions.saveMoney(money("funding", "2024-06-01", 100), today);
    acquisitions.saveMoney(money("funding", "2026-06-01", 5), today);
    assert.deepEqual(acquisitions.summary(2025).balance, { opening: 100, openingDate: null, totals: { funding: 0, donation: 0, refund: 0, invoices: 0 }, closing: 100 });
    assert.equal(acquisitions.summary(2026).balance.closing, 105);
  } finally { close(); }
});

test("the printed summary has every list field, escapes markup and names no donor or note", () => {
  const { acquisitions, numbers, close } = twoYears();
  try {
    const expected = {
      de: { 2025: ["Erwerbungsübersicht 2025", "Anfangsbestand (01.03.2025)", "100,00 €", "Geldspende", "50,00 €", "Endbestand", "125,56 €", "01.05.2025 · Supplier &lt;script&gt;", numbers.First, "First", "12,99 €", "7,50 €", "Versandkosten", "3,95 €", "Gesamtbetrag", "24,44 €", "01.02.2025", "7,00 €", "Nicht im Kontostand", "&lt;b&gt;Markup&lt;/b&gt; &amp; &#39;quotes&#39;"],
        2026: ["148,56 €", "Erstattung vom Lieferanten", "Feste Mittel", "05.01.2026", numbers.Second, "Second", "Donated next year", "01.03.2026", "Verkauft"] },
      en: { 2025: ["Acquisitions summary 2025", "Opening balance (2025-03-01)", "2025-05-01 · Supplier &lt;script&gt;", "2025-02-01", "€100.00", "Money donation", "Closing balance", "€125.56", "€24.44", "Not counted"],
        2026: ["€148.56", "Supplier refund", "2026-01-05", "2026-03-01", "Sold", "Donated media", "Retired media"] }
    };
    for (const [language, years] of Object.entries(expected)) {
      for (const [year, values] of Object.entries(years)) {
        const html = summaryHtml(acquisitions.summary(Number(year)), language), printed = text(html);
        for (const value of values) assert.ok(printed.includes(value), `${language} ${year}: ${value}`);
        assert.ok(!html.includes("SECRET"), `${language} ${year}`);
        assert.ok(!html.includes("<script") && !html.includes("<b>"));
        assert.ok(!JSON.stringify(acquisitions.summary(Number(year))).includes("SECRET"));
      }
    }
    assert.ok(!text(summaryHtml(acquisitions.summary(2026), "de")).includes("Supplier"));
    for (const year of [2025, 2026]) assert.doesNotMatch(text(summaryHtml(acquisitions.summary(year), "de")), /\d{4}-\d{2}-\d{2}/);
  } finally { close(); }
});

const later = new Date("2028-06-01T12:00:00");
/** Records in 2024 and 2025 and in the open year 2026, with one of every kind in 2025. */
function closing() {
  const opened = shelf();
  const { acquisitions, library, first, second } = opened;
  const third = library.addItem({ title: "Third" }), fourth = library.addItem({ title: "Fourth" });
  acquisitions.saveMoney(money("opening", "2024-01-01", 10000, { note: "SECRET-opening" }), today);
  acquisitions.saveMoney(money("donation", "2025-04-01", 5000, { donor: "SECRET-money-donor", note: "SECRET-money" }), today);
  acquisitions.saveMoney(money("funding", "2026-02-02", 2000), today);
  const invoiceId = acquisitions.saveInvoice(invoice([{ itemId: first, price: 1299 }], { date: "2025-05-01", note: "SECRET-invoice" }), today);
  acquisitions.addFiles(invoiceId, [{ name: "a.pdf", content: Uint8Array.of(1) }]);
  const openInvoiceId = acquisitions.saveInvoice(invoice([{ copy: copy("Open invoice copy"), price: 100 }], { date: "2026-03-01" }), today);
  acquisitions.addDonations(donate([{ itemId: second }], { date: "2025-06-01", donor: "SECRET-donor" }), today);
  acquisitions.addDonations(donate([{ itemId: third }], { date: "2026-01-05" }), today);
  acquisitions.retire(retirement([fourth], { date: "2025-07-01", note: "SECRET-retirement" }), today);
  const overview = acquisitions.overview(today);
  const ids = {
    invoiceId, openInvoiceId, first, second, third, fourth, fifth: library.addItem({ title: "Fifth" }),
    file: overview.invoices.find(entry => entry.id === invoiceId).files[0].id,
    opening: overview.money.find(entry => entry.kind === "opening").id,
    closedMoney: overview.money.find(entry => entry.date === "2025-04-01").id,
    openMoney: overview.money.find(entry => entry.date === "2026-02-02").id
  };
  return { ...opened, ...ids };
}
const stored = path => rows(path, acquisitionTables.filter(table => table !== "acq_closed_years"));

test("years close in order from the earliest record, never the current one, and reopen latest first", () => {
  const { acquisitions, close } = closing();
  try {
    const state = now => { const { closableYear, reopenableYear } = acquisitions.overview(now); return [closableYear, reopenableYear]; };
    assert.deepEqual(state(today), [2024, null]);
    assert.deepEqual(state(new Date("2024-12-31T23:00:00")), [null, null]);
    for (const year of [2023, 2025, 2026]) assert.throws(() => acquisitions.closeYear(year, today), code("ERR_YEAR_ORDER"));
    assert.throws(() => acquisitions.reopenYear(2024), code("ERR_YEAR_ORDER"));
    acquisitions.closeYear(2024, today);
    acquisitions.closeYear(2025, today);
    assert.deepEqual(state(today), [null, 2025]);
    assert.throws(() => acquisitions.closeYear(2026, today), code("ERR_YEAR_ORDER"));
    assert.deepEqual(state(later), [2026, 2025]);
    assert.throws(() => acquisitions.reopenYear(2024), code("ERR_YEAR_ORDER"));
    acquisitions.reopenYear(2025);
    assert.deepEqual(state(today), [2025, 2024]);
  } finally { close(); }
  const nothing = empty();
  try {
    assert.equal(nothing.acquisitions.overview(today).closableYear, null);
    assert.throws(() => nothing.acquisitions.closeYear(2025, today), code("ERR_YEAR_ORDER"));
  } finally { nothing.close(); }
});

test("every writer refuses a closed year, also as the old or new date, until it is reopened", () => {
  const ids = closing();
  const { acquisitions, library, path, close } = ids;
  try {
    acquisitions.closeYear(2024, today);
    acquisitions.closeYear(2025, today);
    const overview = acquisitions.overview(today);
    const flags = list => Object.fromEntries(list.map(entry => [entry.date, entry.locked]));
    assert.deepEqual(flags(overview.invoices), { "2025-05-01": true, "2026-03-01": false });
    assert.deepEqual(flags(overview.donations), { "2025-06-01": true, "2026-01-05": false });
    assert.deepEqual(flags(overview.money), { "2024-01-01": true, "2025-04-01": true, "2026-02-02": false });
    assert.equal(library.listBooks(today).find(book => book.id === ids.fourth).retirement.locked, true);

    const line = [{ itemId: ids.first, price: 1299 }];
    const openLine = stored(path).acq_invoice_items.filter(row => row.invoice_id === ids.openInvoiceId).map(row => ({ itemId: row.catalog_item_id, price: 100 }));
    const writers = {
      "new invoice": () => acquisitions.saveInvoice(invoice([{ copy: copy("Late"), price: 1 }], { date: "2025-12-31" }), today),
      "edit invoice": () => acquisitions.saveInvoice({ ...invoice(line, { date: "2025-05-01" }), id: ids.invoiceId }, today),
      "move invoice out": () => acquisitions.saveInvoice({ ...invoice(line, { date: "2026-01-01" }), id: ids.invoiceId }, today),
      "move invoice in": () => acquisitions.saveInvoice({ ...invoice(openLine, { date: "2025-12-31" }), id: ids.openInvoiceId }, today),
      "delete invoice": () => acquisitions.deleteInvoice(ids.invoiceId),
      "add file": () => acquisitions.addFiles(ids.invoiceId, [{ name: "b.pdf", content: Uint8Array.of(2) }]),
      "remove file": () => acquisitions.deleteFile(ids.file),
      "add donation": () => acquisitions.addDonations(donate([{ itemId: ids.fifth }], { date: "2025-12-31" }), today),
      "edit donation": () => acquisitions.updateDonation({ itemId: ids.second, date: "2025-06-01", donor: "x" }, today),
      "move donation out": () => acquisitions.updateDonation({ itemId: ids.second, date: "2026-01-01", donor: "" }, today),
      "move donation in": () => acquisitions.updateDonation({ itemId: ids.third, date: "2025-12-31", donor: "" }, today),
      "remove donation": () => acquisitions.removeDonation(ids.second),
      "add money": () => acquisitions.saveMoney(money("funding", "2025-12-31", 1), today),
      "edit money": () => acquisitions.saveMoney(money("donation", "2025-04-01", 1, { id: ids.closedMoney }), today),
      "move money out": () => acquisitions.saveMoney(money("donation", "2026-01-01", 1, { id: ids.closedMoney }), today),
      "move money in": () => acquisitions.saveMoney(money("funding", "2025-12-31", 1, { id: ids.openMoney }), today),
      "delete money": () => acquisitions.deleteMoney(ids.closedMoney),
      "retire": () => acquisitions.retire(retirement([ids.fifth], { date: "2025-12-31" }), today),
      "undo retirement": () => acquisitions.undoRetirement(ids.fourth),
      "delete donated copy": () => library.deleteCatalog(ids.second),
      "delete retired copy": () => library.deleteCatalog(ids.fourth)
    };
    const before = stored(path), catalog = library.listCatalog();
    // Deleting is refused with the message that says to retire the copy.
    for (const [name, write] of Object.entries(writers)) assert.throws(write, code(name.startsWith("delete ") && name.endsWith(" copy") ? "ERR_ACQUIRED" : "ERR_YEAR_CLOSED"), name);
    library.savePatron(person);
    library.checkout(ids.second, library.listPatrons()[0].id);
    library.returnBook(ids.second);
    assert.throws(() => library.deleteCatalog(ids.second), code("ERR_ACQUIRED"), "donated in a closed year and borrowed before");
    assert.throws(() => library.deleteCatalog(ids.first), code("ERR_ACQUIRED"));
    assert.deepEqual(stored(path), before);
    assert.deepEqual(library.listCatalog(), catalog, "refused writes consume no catalog numbers and keep copies");

    acquisitions.reopenYear(2025);
    for (const name of ["edit invoice", "add file", "edit donation", "edit money", "new invoice", "add donation", "add money", "remove file", "undo retirement", "move invoice out", "move invoice in", "move donation out", "move donation in", "move money out", "move money in", "retire", "delete invoice", "remove donation", "delete money"]) {
      assert.doesNotThrow(writers[name], name);
    }
    assert.throws(writers["delete donated copy"], code("ERR_HISTORY"), "only the loan history protects it now");
    assert.doesNotThrow(() => library.deleteCatalog(ids.fourth), "delete retired copy");
  } finally { close(); }
});

test("the opening balance is fixed while any year is closed", () => {
  const { acquisitions, opening, openMoney, close } = closing();
  try {
    acquisitions.closeYear(2024, today);
    for (const write of [
      () => acquisitions.saveMoney(money("opening", "2024-01-01", 1, { id: opening }), today),
      () => acquisitions.saveMoney(money("funding", "2026-01-01", 1, { id: opening }), today),
      () => acquisitions.saveMoney(money("opening", "2026-01-01", 1, { id: openMoney }), today),
      () => acquisitions.deleteMoney(opening)
    ]) assert.throws(write, code("ERR_OPENING_LOCKED"));
    acquisitions.reopenYear(2024);
    acquisitions.deleteMoney(opening);
    acquisitions.closeYear(2024 + 1, today);
    assert.throws(() => acquisitions.saveMoney(money("opening", "2027-01-01", 1), later), code("ERR_OPENING_LOCKED"));
  } finally { close(); }
});

test("a closed year's summary keeps its content, without donors or notes, through later writes, backup and restore", () => {
  const ids = closing();
  const { acquisitions, library, backups, path, close } = ids;
  try {
    acquisitions.closeYear(2024, today);
    const open = acquisitions.summary(2025);
    acquisitions.closeYear(2025, today);
    const kept = acquisitions.summary(2025);
    assert.deepEqual(kept, open);
    assert.ok(!rows(path, ["acq_closed_years"]).acq_closed_years.some(row => row.summary.includes("SECRET")));
    const unchanged = step => assert.deepEqual(acquisitions.summary(2025), kept, step);

    const rename = (id, title) => library.saveCatalog({ ...library.listCatalog().find(entry => entry.id === id), title });
    rename(ids.first, "Renamed");
    unchanged("title edit");
    const number = library.listCatalog().find(entry => entry.id === ids.second).catalog_id;
    library.importCsv(`title,catalog_id\nImported title,${number}\n`, "update");
    assert.ok(library.listCatalog().some(entry => entry.title === "Imported title"));
    unchanged("CSV update");
    acquisitions.saveMoney(money("funding", "2026-04-01", 1), today);
    const added = acquisitions.saveInvoice(invoice([{ copy: copy("New in 2026"), price: 5 }], { date: "2026-04-02" }), today);
    acquisitions.addFiles(added, [{ name: "c.pdf", content: Uint8Array.of(3) }]);
    acquisitions.addDonations(donate([{ itemId: ids.fifth }], { date: "2026-04-03" }), today);
    acquisitions.retire(retirement([ids.first, ids.second], { date: "2026-04-04" }), today);
    acquisitions.undoRetirement(ids.second);
    acquisitions.deleteInvoice(added);
    acquisitions.removeDonation(ids.fifth);
    acquisitions.deleteMoney(ids.openMoney);
    unchanged("writes in an open year");

    const backup = join(directory, `closed-${++sequence}.sqlite`);
    backups.saveTo(backup);
    acquisitions.reopenYear(2025);
    assert.equal(acquisitions.summary(2025).invoices[0].items[0].title, "Renamed", "reopening discards the kept content");
    backups.restoreFrom(backup);
    unchanged("restore");
    assert.equal(acquisitions.overview(today).reopenableYear, 2025);
    acquisitions.reopenYear(2025);
    acquisitions.closeYear(2025, today);
    assert.equal(acquisitions.summary(2025).invoices[0].items[0].title, "Renamed");
  } finally { close(); }
});

test("an unreadable selection or destination is named, and too many files are refused unread", () => {
  const failing = code => () => { throw Object.assign(new Error("fictional"), { code }); };
  assert.deepEqual(readSelection(["a/b.pdf"], () => Uint8Array.of(1)), [{ name: "b.pdf", content: Uint8Array.of(1) }]);
  for (const cause of ["ENOENT", "EACCES", "EBUSY", "ERR_INPUT"]) assert.throws(() => readSelection(["a.pdf"], failing(cause)), code("ERR_FILE_READ"), cause);
  assert.throws(() => readSelection(["a.pdf"], failing("ERR_FILE_SIZE")), { code: "ERR_FILE_SIZE" }, "the size limit keeps its own message");
  let reads = 0;
  const count = () => { reads++; return new Uint8Array(); };
  assert.throws(() => readSelection(Array(501).fill("a.pdf"), count), code("ERR_INPUT"));
  assert.equal(reads, 0);
  assert.equal(readSelection(Array(500).fill("a.pdf"), count).length, 500);
  const { backups, close } = empty();
  try {
    for (const target of [directory, join(directory, "no-such-folder", "a.pdf")]) assert.throws(() => backups.writeOutside(target, Uint8Array.of(1)), code("ERR_FILE_WRITE"), target);
  } finally { close(); }
});
