import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless stocktaking rules with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-stocktake-"));
const outfile = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile, platform: "node", format: "cjs", bundle: true });
const { openLibrary } = createRequire(import.meta.url)(outfile);

let sequence = 0;
const sql = (path, work) => {
  const db = new DatabaseSync(path);
  try { return work(db); } finally { db.close(); }
};
const item = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const person = { first_name: "Fictional", last_name: "Patron", email: "", phone: "", address: "", birthdate: "", status: "active" };
const code = expected => ({ name: "LibraryError", code: expected });

/** An open library with one patron and the copies given, each by a title of its own. */
function library(...copies) {
  const path = join(directory, `library-${++sequence}.sqlite`);
  const opened = openLibrary(path);
  const { library: rules, stocktakes, acquisitions } = opened;
  rules.savePatron(person);
  const patronId = rules.listPatrons()[0].id;
  const ids = {};
  const add = (title, details = {}) => ids[title] = rules.saveCatalog({ ...item, title, ...details });
  for (const [title, details] of copies) add(title, details);
  const record = title => rules.listCatalog().find(entry => entry.id === ids[title]);
  const running = () => stocktakes.overview().running;
  /** The titles of the three groups, and the counts. */
  const groups = () => {
    const run = running();
    const titles = list => list.map(copy => copy.title).sort();
    return { counts: run.counts, missing: titles(run.notSeen), onLoan: titles(run.onLoan) };
  };
  return {
    ...opened, path, patronId, ids, add, record, running, groups,
    /** Changes details of a copy as the edit form does. */
    change: (title, details) => rules.saveCatalog({ ...record(title), ...details }),
    lend: title => rules.checkout(ids[title], patronId),
    giveBack: title => rules.returnBook(ids[title]),
    retire: title => acquisitions.retire({ itemIds: [ids[title]], date: "2025-01-02", reason: "worn_out", note: "" }),
    start: (kind = "all", value = "") => stocktakes.start({ kind, value })
  };
}
const counts = (expected, seen, onLoan, missing) => ({ expected, seen, onLoan, missing });

test("a stocktake of the whole collection expects every copy that is neither retired nor lost", () => {
  const test = library(["Plain"], ["Lost", { status: "lost" }], ["Damaged", { status: "damaged" }], ["Gone"]);
  try {
    test.retire("Gone");
    test.start();
    assert.deepEqual(test.groups(), { counts: counts(2, 0, 0, 2), missing: ["Damaged", "Plain"], onLoan: [] });
    assert.deepEqual(test.running().scope, { kind: "all", value: "" });
  } finally { test.close(); }
});

test("a stocktake of one location or category matches it as the filters do, ignoring case and spaces", () => {
  for (const [kind, field] of [["location", "location"], ["category", "genre"]]) {
    const test = library(["One", { [field]: "Upper Floor" }], ["Two", { [field]: "  upper floor " }], ["Three", { [field]: "Cellar" }], ["Four"]);
    try {
      const offered = test.stocktakes.overview()[kind === "location" ? "locations" : "categories"];
      assert.equal(offered.length, 2, "each value once, without blanks");
      assert.equal(offered[0], "Cellar");
      assert.match(offered[1], /^upper floor$/i);
      test.start(kind, " UPPER FLOOR ");
      assert.deepEqual(test.groups().missing, ["One", "Two"]);
      assert.equal(test.running().scope.value, "UPPER FLOOR");
    } finally { test.close(); }
  }
});

test("values of retired copies are not offered, and a scope without a value is refused", () => {
  const test = library(["Gone", { location: "Attic" }], ["Here", { location: "Cellar" }]);
  try {
    test.retire("Gone");
    assert.deepEqual(test.stocktakes.overview().locations, ["Cellar"]);
    for (const scope of [{ kind: "location", value: "" }, { kind: "category", value: "  " }, { kind: "shelf", value: "x" }, undefined]) {
      assert.throws(() => test.stocktakes.start(scope), code("ERR_INPUT"), JSON.stringify(scope));
    }
    assert.equal(test.running(), null);
  } finally { test.close(); }
});

test("only one stocktake runs, and it is the same after closing and reopening the library", () => {
  const test = library(["One", { location: "Cellar" }], ["Two"]);
  let closed = false;
  try {
    test.start("location", "Cellar");
    const before = test.running();
    assert.throws(() => test.start(), code("ERR_STOCKTAKE"));
    assert.deepEqual(test.running(), before);
    test.close(); closed = true;
    const again = openLibrary(test.path);
    try { assert.deepEqual(again.stocktakes.overview().running, before); }
    finally { again.close(); }
  } finally { if (!closed) test.close(); }
});

test("cancelling leaves nothing and changes no copy, and a stale cancel changes nothing", () => {
  const test = library(["One"], ["Two"]);
  try {
    const records = () => sql(test.path, db => db.prepare("SELECT * FROM parity_catalog_items ORDER BY rowid").all());
    const before = records();
    test.start();
    const first = test.running().id;
    test.stocktakes.cancel(first);
    assert.equal(test.running(), null);
    assert.deepEqual(sql(test.path, db => [db.prepare("SELECT COUNT(*) AS n FROM stocktakes").get().n, db.prepare("SELECT COUNT(*) AS n FROM stocktake_items").get().n]), [0, 0]);
    assert.deepEqual(records(), before);
    assert.throws(() => test.stocktakes.cancel(first), code("ERR_STOCKTAKE"));
    test.start();
    const second = test.running();
    assert.throws(() => test.stocktakes.cancel(first), code("ERR_STOCKTAKE"));
    assert.deepEqual(test.running(), second);
  } finally { test.close(); }
});

test("copies added, retired, un-retired, deleted, renamed or bulk edited during the stocktake keep the counts right", () => {
  const test = library(["Retire", { location: "Cellar" }], ["Delete", { location: "Cellar" }], ["Rename", { location: "Cellar" }], ["Bulk", { location: "Cellar" }], ["Elsewhere"]);
  try {
    test.start("location", "Cellar");
    test.add("Added", { location: "Cellar" });
    assert.deepEqual(test.groups(), { counts: counts(4, 0, 0, 4), missing: ["Bulk", "Delete", "Rename", "Retire"], onLoan: [] });
    test.retire("Retire");
    assert.deepEqual(test.groups(), { counts: counts(3, 0, 0, 3), missing: ["Bulk", "Delete", "Rename"], onLoan: [] });
    test.acquisitions.undoRetirement(test.ids.Retire);
    assert.deepEqual(test.groups().counts, counts(4, 0, 0, 4));
    test.library.deleteCatalog(test.ids.Delete);
    assert.deepEqual(test.groups().counts, counts(3, 0, 0, 3));
    test.change("Rename", { location: "Attic" });
    test.library.editMany([{ id: test.ids.Bulk, before: { location: "Cellar", category: null } }], { location: "Loft", category: "Crime" });
    assert.deepEqual(test.groups().missing, ["Bulk", "Rename", "Retire"]);
    assert.deepEqual(test.running().notSeen.map(copy => copy.location).sort(), ["Attic", "Cellar", "Loft"]);
    // A CSV import moves a copy and adds one.
    const csv = Buffer.from(`catalog_id,title,location\n${test.record("Rename").catalog_id},Rename,Barn\nCSV-1,From file,Cellar\n`);
    assert.deepEqual(test.library.importCsv(csv, "update"), { success_count: 1, skipped_count: 0, updated_count: 1, error_count: 0, errors: [] });
    assert.deepEqual(test.groups().counts, counts(3, 0, 0, 3));
    assert.ok(test.running().notSeen.some(copy => copy.location === "Barn"));
  } finally { test.close(); }
});

test("a copy lent or returned since the start counts as seen, one lent throughout is on loan", () => {
  const test = library(["Lend"], ["Return"], ["Throughout"], ["Untouched"]);
  try {
    test.lend("Return");
    test.lend("Throughout");
    test.start();
    assert.deepEqual(test.groups(), { counts: counts(4, 0, 2, 2), missing: ["Lend", "Untouched"], onLoan: ["Return", "Throughout"] });
    const listed = test.running().onLoan.find(copy => copy.title === "Throughout");
    assert.equal(listed.borrower, "Fictional Patron");
    assert.equal(listed.dueDate, test.library.listBooks().find(book => book.id === test.ids.Throughout).history[0].dueDate);
    test.library.extendLoan(test.ids.Throughout);
    assert.deepEqual(test.groups().counts, counts(4, 0, 2, 2), "an extension does not count");
    assert.notEqual(test.running().onLoan.find(copy => copy.title === "Throughout").dueDate, listed.dueDate);
    test.lend("Lend");
    const returned = test.giveBack("Return");
    assert.deepEqual(test.groups(), { counts: counts(4, 2, 1, 1), missing: ["Untouched"], onLoan: ["Throughout"] });
    test.library.undoReturn(returned);
    assert.deepEqual(test.groups(), { counts: counts(4, 1, 2, 1), missing: ["Untouched"], onLoan: ["Return", "Throughout"] });
    // Lent since the start and given back again: still seen.
    test.giveBack("Lend");
    assert.deepEqual(test.groups().counts, counts(4, 1, 2, 1));
  } finally { test.close(); }
});

test("a copy recorded as borrowed without a loan is on loan", () => {
  const test = library(["Legacy"], ["Other"]);
  try {
    sql(test.path, db => db.prepare("UPDATE parity_catalog_items SET status='borrowed' WHERE id=?").run(test.ids.Legacy));
    test.start();
    assert.deepEqual(test.groups(), { counts: counts(2, 0, 1, 1), missing: ["Other"], onLoan: ["Legacy"] });
    assert.deepEqual(test.running().onLoan.map(copy => [copy.borrower, copy.dueDate]), [["", ""]]);
  } finally { test.close(); }
});

test("loan moments are compared as moments, whatever offset they are written with, across year and clock changes", () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["America/New_York", "Europe/Berlin", "Pacific/Auckland"]) {
      process.env.TZ = zone;
      // The stocktake starts just before the new year and, for the second, just before clocks change.
      for (const start of ["2030-12-31T23:30:00.000Z", "2030-03-31T00:30:00.000Z"]) {
        const test = library(["Before"], ["After"], ["AtStart"]);
        try {
          test.start();
          sql(test.path, db => db.prepare("UPDATE stocktakes SET started_at=?").run(start));
          const moment = Date.parse(start);
          /** The same moment written with an offset, as imported data can hold it. */
          const written = (ms, hours) => `${new Date(ms + hours * 3600000).toISOString().slice(0, 19)}${hours < 0 ? "-" : "+"}${String(Math.abs(hours)).padStart(2, "0")}:00`;
          const loan = (title, lent, returned) => sql(test.path, db => db.prepare("INSERT INTO parity_loans VALUES (?, ?, ?, ?, ?, ?, ?, 'returned', NULL, ?, ?)")
            .run(`l-${title}`, `L-${title}`, test.ids[title], test.patronId, lent, lent, returned, lent, returned));
          // Text order says the opposite of time order for both of these.
          loan("Before", written(moment - 7200000, 13), written(moment - 60000, 13));
          loan("After", written(moment - 7200000, -11), written(moment + 60000, -11));
          loan("AtStart", written(moment - 7200000, 0), written(moment, 2));
          assert.deepEqual(test.groups(), { counts: counts(3, 2, 0, 1), missing: ["Before"], onLoan: [] }, `${zone} ${start}`);
        } finally { test.close(); }
      }
    }
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
});
