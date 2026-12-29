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

/** Enters numbers into the running stocktake. */
const scanner = test => {
  const id = test.running().id;
  return entry => test.stocktakes.scan(id, entry);
};
const number = (test, title) => test.record(title).catalog_id;
const titles = result => result.copies.map(copy => copy.title);
/** Gives copies inventory numbers of their own, as an import can. */
const renumber = (test, title, value) => sql(test.path, db => db.prepare("UPDATE parity_catalog_items SET catalog_id=? WHERE id=?").run(value, test.ids[title]));
/** Everything a stocktake must not change. */
const records = test => sql(test.path, db => ["parity_catalog_items", "parity_loans", "acq_retirements"].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()));
const reasons = test => test.running().warnings.map(copy => `${copy.title}: ${copy.reasons.join(",")}`).sort();

test("an entry has the first outcome that applies, is recorded, and changes no copy, loan or retirement", () => {
  const test = library(["Expected", { location: "Cellar" }], ["Lent", { location: "Cellar" }], ["Lost", { location: "Cellar", status: "lost" }], ["Retired", { location: "Cellar" }],
    ["Outside", { location: "Attic", genre: "Crime" }], ["LentOutside", { location: "Attic" }], ["LostRetired", { location: "Attic", status: "lost" }]);
  try {
    test.lend("Lent");
    test.lend("LentOutside");
    test.retire("Retired");
    test.retire("LostRetired");
    test.start("location", "Cellar");
    test.add("Added", { location: "Cellar" });
    const before = records(test), scan = scanner(test);
    const outcome = title => {
      const result = scan(number(test, title));
      assert.deepEqual(titles(result), [title]);
      return result.outcome;
    };
    assert.equal(outcome("Expected"), "seen");
    assert.equal(outcome("Expected"), "alreadySeen");
    assert.equal(outcome("Lent"), "onLoan");
    assert.equal(outcome("Lent"), "onLoan", "a second scan repeats the warning");
    assert.equal(outcome("Lost"), "lost");
    assert.equal(outcome("Retired"), "retired");
    assert.equal(outcome("LostRetired"), "retired", "retired ranks above lost");
    assert.equal(outcome("LentOutside"), "onLoan", "on loan ranks above outside");
    assert.equal(outcome("Added"), "outside");
    const outside = scan(number(test, "Outside"));
    assert.deepEqual([outside.outcome, outside.copies[0].location, outside.copies[0].category], ["outside", "Attic", "Crime"]);
    assert.deepEqual(records(test), before);
    assert.deepEqual(test.groups().counts, counts(2, 2, 0, 0), "seen once, however often entered");
    assert.deepEqual(reasons(test), ["Added: outside", "LentOutside: onLoan,outside", "Lent: onLoan", "Lost: lost,outside", "LostRetired: retired,lost,outside", "Outside: outside", "Retired: retired,outside"].sort());
    assert.deepEqual(scan(number(test, "Outside")).warnings, test.running().warnings);
    assert.equal(test.running().warnings[0].title, "Outside", "the latest entry first");
  } finally { test.close(); }
});

test("a copy returned during the stocktake and then entered reads already seen", () => {
  const test = library(["One"]);
  try {
    test.lend("One");
    test.start();
    test.giveBack("One");
    assert.equal(scanner(test)(number(test, "One")).outcome, "alreadySeen");
  } finally { test.close(); }
});

test("an exact stored number wins, otherwise case and surrounding spaces do not count, and several matches record nothing", () => {
  const test = library(["Upper"], ["Lower"], ["Spaced"], ["Bare"], ["Ab"], ["aB"], ["Only"]);
  try {
    for (const [title, value] of [["Upper", "A1"], ["Lower", "a1"], ["Spaced", " B7"], ["Bare", "B7"], ["Ab", "Ab1"], ["aB", "aB1"], ["Only", "Xy-2"]]) renumber(test, title, value);
    test.start();
    const scan = scanner(test), seen = () => sql(test.path, db => db.prepare("SELECT catalog_item_id AS id FROM stocktake_items WHERE seen_at IS NOT NULL").all().map(row => row.id));
    for (const [entry, title] of [["a1", "Lower"], ["A1", "Upper"], [" B7", "Spaced"], ["  xy-2 ", "Only"]]) {
      const result = scan(entry);
      assert.deepEqual([result.outcome, titles(result), result.entry], ["seen", [title], entry], entry);
    }
    assert.equal(seen().length, 4, "the barcode of \" B7\" records only that copy");
    for (const entry of ["ab1", "b7 "]) {
      const result = scan(entry);
      assert.equal(result.outcome, "ambiguous", entry);
      assert.equal(result.copies.length, 2);
    }
    assert.deepEqual(titles(scan("AB1")).sort(), ["Ab", "aB"]);
    const unknown = scan("9/99");
    assert.deepEqual([unknown.outcome, unknown.entry, unknown.copies], ["unknown", "9/99", []]);
    assert.equal(scan("x".repeat(5000)).outcome, "unknown");
    for (const blank of ["", "   "]) assert.equal(scan(blank), null);
    assert.equal(seen().length, 4, "nothing recorded");
    assert.deepEqual(test.groups().counts, counts(7, 4, 0, 3));
  } finally { test.close(); }
});

const open = test => test.running().openEntries.map(({ entry, copies }) => [entry, copies.map(copy => copy.title).sort()]);

test("unknown and ambiguous entries are kept once each, as typed, beyond a restart, until the stocktake ends", () => {
  const test = library(["Ab"], ["aB"], ["One"]);
  try {
    renumber(test, "Ab", "Ab1");
    renumber(test, "aB", "aB1");
    test.start();
    const scan = scanner(test), before = records(test);
    scan(" X-1");
    scan("ab1");
    const last = scan("X-1");
    assert.deepEqual(last.openEntries.map(entry => entry.entry), ["X-1", "ab1", " X-1"], "the latest first, spaces kept");
    for (let index = 0; index < 25; index++) scan(number(test, "One"));
    assert.deepEqual(scan(" X-1").openEntries.map(entry => entry.entry), [" X-1", "X-1", "ab1"], "once, moved to the front");
    assert.deepEqual(open(test), [[" X-1", []], ["X-1", []], ["ab1", ["Ab", "aB"]]]);
    assert.deepEqual(records(test), before);
    test.close();
    const again = openLibrary(test.path);
    try {
      assert.equal(again.stocktakes.overview().running.openEntries.length, 3);
      again.stocktakes.finish(again.stocktakes.overview().running.id, []);
      assert.deepEqual(sql(test.path, db => db.prepare("SELECT * FROM stocktake_entries").all()), []);
      assert.doesNotMatch(JSON.stringify(again.stocktakes.overview().finished), /X-1|ab1/, "the result does not keep them");
      again.stocktakes.start({ kind: "all", value: "" });
      const run = again.stocktakes.overview().running;
      again.stocktakes.scan(run.id, "X-2");
      again.stocktakes.cancel(run.id);
      assert.deepEqual(sql(test.path, db => db.prepare("SELECT * FROM stocktake_entries").all()), []);
    } finally { again.close(); }
  } finally { try { test.close(); } catch { /* closed before reopening */ } }
});

test("a kept entry follows the records, never counts a copy by itself, and goes when the copy it means is entered", () => {
  const test = library(["Old"], ["First"], ["Second"], ["Other"]);
  try {
    test.start();
    const scan = scanner(test);
    for (const entry of ["n-1 ", "N-1", "T2", "zz"]) scan(entry);
    renumber(test, "Old", "N-1");
    renumber(test, "First", "t2");
    assert.deepEqual(open(test), [["zz", []], ["T2", ["First"]], ["N-1", ["Old"]], ["n-1 ", ["Old"]]]);
    assert.deepEqual(test.groups().counts, counts(4, 0, 0, 4), "nothing is seen without an entry");
    renumber(test, "Second", "T2");
    renumber(test, "First", "t2");
    assert.deepEqual(open(test)[1], ["T2", ["Second"]], "the exact number wins");
    renumber(test, "Second", " t2");
    assert.deepEqual(open(test)[1], ["T2", ["First", "Second"]]);
    const result = scan("N-1");
    assert.equal(result.outcome, "seen");
    assert.deepEqual(result.openEntries.map(entry => entry.entry), ["zz", "T2"], "both spellings of that copy are dealt with");
    assert.deepEqual(scan("t2").openEntries.map(entry => entry.entry), ["zz", "T2"], "one that still matches several stays");
    assert.deepEqual(test.groups().counts, counts(4, 2, 0, 2));
  } finally { test.close(); }
});

test("an overlong entry is kept shortened and marked, and can be removed", () => {
  const test = library(["One"]);
  try {
    test.start();
    const scan = scanner(test), long = "x".repeat(199) + "😀".repeat(3000);
    const result = scan(long);
    assert.equal(result.entry, long);
    assert.deepEqual(result.openEntries.map(entry => entry.entry), ["x".repeat(199) + "😀…"]);
    assert.equal(scan(long).openEntries.length, 1);
    assert.equal(scan("y".repeat(200)).openEntries[0].entry, "y".repeat(200), "200 characters are not cut");
    test.stocktakes.remove(test.running().id, "x".repeat(199) + "😀…");
    assert.deepEqual(open(test).map(([entry]) => entry), ["y".repeat(200)]);
  } finally { test.close(); }
});

test("removing an entry changes no copy and is refused for another stocktake", () => {
  const test = library(["One"]);
  try {
    test.start();
    const id = test.running().id, scan = scanner(test), before = records(test);
    scan("U-1");
    scan("U-2");
    test.stocktakes.remove(id, "U-1");
    test.stocktakes.remove(id, "U-1");
    assert.deepEqual(open(test), [["U-2", []]]);
    assert.deepEqual(records(test), before);
    assert.throws(() => test.stocktakes.remove("other", "U-2"), code("ERR_STOCKTAKE"));
    assert.throws(() => test.stocktakes.remove(id, 5), code("ERR_INPUT"));
    test.stocktakes.cancel(id);
    test.start();
    scanner(test)("U-2");
    assert.throws(() => test.stocktakes.remove(id, "U-2"), code("ERR_STOCKTAKE"));
    assert.deepEqual(open(test), [["U-2", []]]);
  } finally { test.close(); }
});

test("an entry for an earlier stocktake is refused and records nothing", () => {
  const test = library(["One"]);
  try {
    test.start();
    const first = test.running().id;
    test.stocktakes.cancel(first);
    assert.throws(() => test.stocktakes.scan(first, number(test, "One")), code("ERR_STOCKTAKE"));
    test.start();
    const second = test.running();
    assert.throws(() => test.stocktakes.scan(first, number(test, "One")), code("ERR_STOCKTAKE"));
    assert.throws(() => test.stocktakes.scan(first, ""), code("ERR_STOCKTAKE"));
    assert.throws(() => test.stocktakes.scan(second.id, 12), code("ERR_INPUT"));
    assert.deepEqual(test.running(), second);
  } finally { test.close(); }
});

test("warnings appear and disappear with their reasons, and one outside the stocktake stays", () => {
  const test = library(["Lent"], ["LostBefore", { status: "lost" }], ["LaterLost"]);
  try {
    test.lend("Lent");
    test.start();
    const scan = scanner(test);
    assert.equal(test.running().warnings.length, 0);
    for (const title of ["Lent", "LostBefore", "LaterLost"]) scan(number(test, title));
    assert.deepEqual(reasons(test), ["Lent: onLoan", "LostBefore: lost,outside"]);
    test.giveBack("Lent");
    assert.deepEqual(reasons(test), ["LostBefore: lost,outside"]);
    test.change("LostBefore", { status: "available" });
    assert.deepEqual(reasons(test), ["LostBefore: outside"]);
    // Changes after the entry are reported too.
    test.change("LaterLost", { status: "lost" });
    assert.deepEqual(reasons(test), ["LaterLost: lost", "LostBefore: outside"]);
    test.change("LaterLost", { status: "available" });
    test.lend("LaterLost");
    assert.deepEqual(reasons(test), ["LaterLost: onLoan", "LostBefore: outside"]);
    test.giveBack("LaterLost");
    test.retire("LaterLost");
    assert.deepEqual(reasons(test), ["LaterLost: retired", "LostBefore: outside"]);
    assert.deepEqual(test.groups().counts, counts(1, 1, 0, 0), "a retired copy leaves the counts");
    test.acquisitions.undoRetirement(test.ids.LaterLost);
    assert.deepEqual(reasons(test), ["LostBefore: outside"]);
    assert.deepEqual(test.groups().counts, counts(2, 2, 0, 0), "and comes back seen");
  } finally { test.close(); }
});

/** The finished stocktakes, each with its missing copies, which are read apart. */
const finished = test => test.stocktakes.overview().finished.map(entry => ({ ...entry, result: { ...entry.result, copies: test.stocktakes.missing(entry.id) } }));
const statusOf = test => Object.fromEntries(test.library.listCatalog().map(entry => [entry.title, entry.status]));

test("finishing marks exactly the chosen copies as lost and keeps counts and the missing copies", () => {
  const test = library(["Chosen", { location: "Cellar", call_number: "Cal 1", author: "Ann Author" }], ["Also", { status: "damaged" }], ["Kept", { status: "reserved" }], ["Seen"], ["Lent"], ["Untouched"]);
  try {
    test.lend("Lent");
    test.start();
    const scan = scanner(test);
    scan(number(test, "Seen"));
    const { id, startedAt } = test.running();
    const loansBefore = records(test)[1];
    test.stocktakes.finish(id, [test.ids.Chosen, test.ids.Also]);
    assert.deepEqual(statusOf(test), { Chosen: "lost", Also: "lost", Kept: "reserved", Seen: "available", Lent: "borrowed", Untouched: "available" });
    assert.deepEqual(records(test)[1], loansBefore);
    assert.deepEqual(records(test)[2], [], "nothing is retired");
    assert.equal(test.running(), null);
    const [done, ...more] = finished(test);
    assert.deepEqual(more, []);
    assert.equal(done.startedAt, startedAt);
    assert.ok(Date.parse(done.finishedAt) >= Date.parse(startedAt));
    const { copies, ...numbers } = done.result;
    assert.deepEqual(numbers, { expected: 6, seen: 1, onLoan: 1, missing: 4, marked: 2 });
    assert.deepEqual(copies.map(copy => [copy.title, copy.lost]).sort(), [["Also", "marked"], ["Chosen", "marked"], ["Kept", null], ["Untouched", null]]);
    assert.deepEqual(copies.find(copy => copy.title === "Chosen"), { number: number(test, "Chosen"), title: "Chosen", author: "Ann Author", location: "Cellar", callNumber: "Cal 1", lost: "marked" });
    assert.doesNotMatch(sql(test.path, db => db.prepare("SELECT result FROM stocktakes").get().result), /Fictional|Patron|borrower/, "no borrower is kept");
    assert.equal(sql(test.path, db => db.prepare("SELECT COUNT(*) AS n FROM stocktake_items").get().n), 0);
    // The result stays as it was.
    test.change("Chosen", { status: "available", title: "Renamed", location: "Attic" });
    test.library.deleteCatalog(test.ids.Also);
    assert.deepEqual(finished(test)[0], done);
  } finally { test.close(); }
});

test("the overview carries no missing copies; they are read for one finished stocktake", () => {
  const test = library(["One"], ["Two"]);
  try {
    test.start();
    const id = test.running().id;
    assert.throws(() => test.stocktakes.missing(id), code("ERR_STOCKTAKE"), "a running one has none");
    test.stocktakes.finish(id, []);
    assert.deepEqual(Object.keys(test.stocktakes.overview().finished[0].result).sort(), ["expected", "marked", "missing", "onLoan", "seen"]);
    assert.deepEqual(test.stocktakes.missing(id).map(copy => copy.title).sort(), ["One", "Two"]);
    assert.throws(() => test.stocktakes.missing("other"), code("ERR_STOCKTAKE"));
  } finally { test.close(); }
});

test("finishing without a choice marks nothing", () => {
  const test = library(["One"], ["Two"]);
  try {
    test.start();
    const before = records(test);
    test.stocktakes.finish(test.running().id, []);
    assert.deepEqual(records(test), before);
    assert.deepEqual([finished(test)[0].result.missing, finished(test)[0].result.marked], [2, 0]);
  } finally { test.close(); }
});

test("a copy marked as lost after the start is missing, cannot be chosen and is not counted as marked", () => {
  const test = library(["Later"], ["Other"]);
  try {
    test.start();
    test.change("Later", { status: "lost" });
    const id = test.running().id, before = records(test);
    assert.deepEqual(test.running().notSeen.map(copy => [copy.title, copy.status]).sort(), [["Later", "lost"], ["Other", "available"]]);
    assert.throws(() => test.stocktakes.finish(id, [test.ids.Later, test.ids.Other]), code("ERR_STOCKTAKE"));
    assert.deepEqual(records(test), before);
    test.stocktakes.finish(id, [test.ids.Other]);
    assert.deepEqual([finished(test)[0].result.missing, finished(test)[0].result.marked], [2, 1]);
    assert.deepEqual(finished(test)[0].result.copies.map(copy => [copy.title, copy.lost]).sort(), [["Later", "before"], ["Other", "marked"]]);
  } finally { test.close(); }
});

test("a repeated, outdated or foreign choice changes nothing", () => {
  const test = library(["Good"], ["Lent"], ["Seen"], ["Retired"], ["Lost", { status: "lost" }], ["Attic", { location: "Attic" }]);
  try {
    test.start();
    const id = test.running().id;
    test.lend("Lent");
    scanner(test)(number(test, "Seen"));
    test.retire("Retired");
    const before = records(test), running = test.running();
    const refused = (ids, expected, run = id) => {
      assert.throws(() => test.stocktakes.finish(run, ids), code(expected));
      assert.deepEqual(records(test), before);
      assert.deepEqual(test.running(), running);
      assert.deepEqual(finished(test), []);
    };
    refused([test.ids.Good, test.ids.Good], "ERR_INPUT");
    refused("all", "ERR_INPUT");
    // A repeated id is refused before anything is counted, whatever else is wrong.
    refused([test.ids.Good, test.ids.Good], "ERR_INPUT", "another");
    for (const title of ["Lent", "Seen", "Retired", "Lost"]) refused([test.ids.Good, test.ids[title]], "ERR_STOCKTAKE");
    refused([test.ids.Good, "missing"], "ERR_STOCKTAKE");
    refused([test.ids.Good], "ERR_STOCKTAKE", "another");
    test.stocktakes.cancel(id);
    test.start();
    const second = test.running();
    assert.throws(() => test.stocktakes.finish(id, [test.ids.Good]), code("ERR_STOCKTAKE"));
    assert.deepEqual(test.running(), second);
    assert.deepEqual(records(test), before);
  } finally { test.close(); }
});

test("a failure while marking changes no copy and keeps the stocktake", () => {
  const test = library(["First"], ["Second"]);
  try {
    test.start();
    const id = test.running().id, before = records(test);
    sql(test.path, db => db.exec(`CREATE TRIGGER fail_second BEFORE UPDATE ON parity_catalog_items WHEN old.title='Second' BEGIN SELECT RAISE(ABORT, 'injected'); END`));
    assert.throws(() => test.stocktakes.finish(id, [test.ids.First, test.ids.Second]), /injected/);
    assert.deepEqual(records(test), before);
    assert.equal(test.running().id, id);
    assert.deepEqual(finished(test), []);
  } finally { test.close(); }
});

test("more copies than the retiring limit can be marked at once, and the latest result is listed first", () => {
  const test = library();
  try {
    sql(test.path, db => {
      db.exec("BEGIN");
      const insert = db.prepare("INSERT INTO parity_catalog_items(id, catalog_id, type, title, language, status, created_at, updated_at) VALUES (?, ?, 'book', 'Many', 'German', 'available', '2025-01-01T00:00:00.000Z', '2025-01-01T00:00:00.000Z')");
      for (let n = 0; n < 1200; n++) insert.run(`copy-${n}`, `M-${n}`);
      db.exec("COMMIT");
    });
    test.start();
    test.stocktakes.finish(test.running().id, test.running().notSeen.map(copy => copy.id));
    assert.equal(finished(test)[0].result.marked, 1200);
    sql(test.path, db => db.prepare("UPDATE stocktakes SET finished_at='2025-01-01T00:00:00.000Z'").run());
    test.start();
    test.stocktakes.finish(test.running().id, []);
    assert.deepEqual(finished(test).map(entry => entry.result.expected), [0, 1200]);
  } finally { test.close(); }
});
