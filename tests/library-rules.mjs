import { build } from "esbuild";
import { copyFileSync, readdirSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless rule tests with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-rules-"));
const outfile = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile, platform: "node", format: "cjs", bundle: true });
const { openLibrary } = createRequire(import.meta.url)(outfile);
const domainFile = join(directory, "domain.cjs");
await build({ entryPoints: ["src/domain.ts"], outfile: domainFile, platform: "node", format: "cjs", bundle: true });
const { extendedDueDate, loanStatusAt, localDate } = createRequire(import.meta.url)(domainFile);
const cataloguingFile = join(directory, "cataloguing.cjs");
await build({ entryPoints: ["src/cataloguing.ts"], outfile: cataloguingFile, platform: "node", format: "cjs", bundle: true });
const { compareInventoryNumbers } = createRequire(import.meta.url)(cataloguingFile);
const reviewFile = join(directory, "collection-review.cjs");
await build({ entryPoints: ["src/collection-review.ts"], outfile: reviewFile, platform: "node", format: "cjs", bundle: true });
const { calendarDay, lastLoanDate, reviewBoundary, unusedMedia } = createRequire(import.meta.url)(reviewFile);

let sequence = 0;
const nextPath = () => join(directory, `library-${++sequence}.sqlite`);
const sql = (path, work) => {
  const db = new DatabaseSync(path);
  try { return work(db); } finally { db.close(); }
};
const shelvingColumns = ["call_number", "min_age", "series", "series_volume"];
/** Removes what version 7 added, to simulate an earlier library. */
const dropStocktakes = "DROP TABLE stocktake_entries; DROP TABLE stocktake_items; DROP TABLE stocktakes";
/** Removes what versions 6 and later added. */
const dropShelving = [dropStocktakes, ...shelvingColumns.map(column => `ALTER TABLE parity_catalog_items DROP COLUMN ${column}`)].join("; ");
/** Removes what versions 4 and later added. */
const dropAcquisitions = [dropShelving, ...["item_covers", "acq_files", "acq_invoice_items", "acq_invoices", "acq_donations", "acq_money", "acq_retirements", "acq_closed_years"].map(table => `DROP TABLE ${table}`)].join("; ");
const loans = path => sql(path, db => db.prepare("SELECT * FROM parity_loans ORDER BY rowid").all());
/** Calendar days between the local dates of two moments. */
const days = (from, to) => {
  const utc = value => { const date = new Date(value); return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()); };
  return (utc(to) - utc(from)) / 86400000;
};
const item = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const person = { first_name: "Fictional", last_name: "Patron", email: "", phone: "", address: "", birthdate: "", status: "active" };
const code = expected => ({ name: "LibraryError", code: expected });

/** One open library holding one item and one active patron. */
function library() {
  const path = nextPath();
  const opened = openLibrary(path);
  opened.library.saveCatalog(item);
  opened.library.savePatron(person);
  return { path, ...opened, bookId: opened.library.listCatalog()[0].id, patronId: opened.library.listPatrons()[0].id };
}

/** Runs date checks west and east of UTC, whatever the machine is set to. */
function inTimeZones(work, zones = ["America/New_York", "Europe/Berlin", "Pacific/Auckland"]) {
  const original = process.env.TZ;
  try {
    for (const zone of zones) {
      process.env.TZ = zone;
      assert.notEqual(new Date(2026, 0, 1).getTimezoneOffset(), 0, `${zone} is in effect`);
      work(zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
}
/** A moment given in local time. */
const local = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute);
// Ordinary days, a year change and the days around each daylight saving change of the tested zones.
const dueDates = [[2026, 6, 15], [2026, 12, 31], [2026, 3, 7], [2026, 3, 8], [2026, 3, 28], [2026, 3, 29], [2026, 4, 4], [2026, 4, 5], [2026, 9, 26], [2026, 9, 27], [2026, 10, 24], [2026, 10, 25], [2026, 10, 31], [2026, 11, 1]];

test("an open loan is overdue from local midnight after its due date", () => inTimeZones(zone => {
  for (const [year, month, day] of dueDates) {
    for (const hour of [0, 12, 23]) {
      const due = local(year, month, day, hour, 30).toISOString();
      const at = (offset, h, m, status = "active") => loanStatusAt(status, due, local(year, month, day + offset, h, m));
      const label = `${zone} ${year}-${month}-${day} ${hour}:30`;
      assert.equal(at(-1, 23, 59), "active", `${label}: due tomorrow`);
      assert.equal(at(0, 0, 0), "active", `${label}: due today`);
      assert.equal(at(0, 23, 59), "active", `${label}: just before midnight`);
      assert.equal(at(1, 0, 0), "overdue", `${label}: just after midnight`);
      assert.equal(at(1, 12, 0), "overdue", `${label}: due yesterday`);
      assert.equal(at(1, 12, 0, "overdue"), "overdue", label);
      assert.equal(at(0, 12, 0, "overdue"), "active", `${label}: stored overdue but not yet due`);
      for (const status of ["returned", "lost"]) assert.equal(at(30, 12, 0, status), status, label);
    }
  }
  assert.equal(loanStatusAt("active", undefined, new Date()), "active", "no due date");
  assert.equal(loanStatusAt("overdue", undefined, new Date()), "active", "no due date");
}));

test("due dates are formatted as local calendar dates", () => inTimeZones(zone => {
  for (const hour of [0, 23]) assert.equal(localDate(local(2026, 3, 29, hour, 30).toISOString()), "2026-03-29", zone);
}));

test("extension counts from today for late loans and from the due date otherwise", () => inTimeZones(zone => {
  for (const [year, month, day] of dueDates) {
    for (const period of [3, 7, 28]) {
      const now = local(year, month, day, 23, 30);
      const label = `${zone} ${year}-${month}-${day} +${period}`;
      // Late by less and by more than the period.
      for (const late of [1, period + 10]) {
        const next = extendedDueDate(local(year, month, day - late).toISOString(), period, now);
        assert.equal(localDate(next), localDate(local(year, month, day + period)), `${label}: ${late} days late`);
        assert.equal(loanStatusAt("active", next, now), "active", label);
      }
      // Due today (even earlier in the day) and not yet due.
      for (const ahead of [0, 5]) {
        const due = local(year, month, day + ahead, 0, 15).toISOString();
        assert.equal(localDate(extendedDueDate(due, period, now)), localDate(local(year, month, day + ahead + period)), `${label}: due in ${ahead}`);
      }
    }
  }
}));

// Start times within an hour of local midnight, across the spring and autumn changes: [start, days, expected date].
const clockChanges = {
  "Europe/Berlin": [[[2026, 3, 27, 23, 30], 7, "2026-04-03"], [[2026, 10, 24, 0, 30], 7, "2026-10-31"], [[2026, 10, 25, 0, 30], 1, "2026-10-26"]],
  "America/New_York": [[[2026, 3, 6, 23, 30], 7, "2026-03-13"], [[2026, 10, 31, 0, 30], 7, "2026-11-07"], [[2026, 11, 1, 0, 30], 1, "2026-11-02"]]
};
/** Compares all cases of both zones at once, so a failure lists every wrong date. */
function assertDueDates(dueDateFor) {
  const actual = [], expected = [];
  for (const [zone, cases] of Object.entries(clockChanges)) {
    inTimeZones(() => {
      for (const [start, period, date] of cases) {
        const label = `${zone} ${start.join("-")} +${period}`;
        actual.push(`${label}: ${localDate(dueDateFor(local(...start), period))}`);
        expected.push(`${label}: ${date}`);
      }
    }, [zone]);
  }
  assert.deepEqual(actual, expected);
}

test("extension adds local calendar days across daylight saving changes", () => {
  assertDueDates((due, period) => extendedDueDate(due.toISOString(), period, new Date(due.getTime() - 86400000 * 3)));
});

test("checkout adds local calendar days across daylight saving changes", t => {
  t.mock.timers.enable({ apis: ["Date"] });
  assertDueDates((start, period) => {
    t.mock.timers.setTime(start.getTime());
    const { path, library: rules, close, bookId, patronId } = library();
    try {
      rules.checkout(bookId, patronId, { dueDays: period, notes: "" });
      return loans(path)[0].due_date;
    } finally { close(); }
  });
});

test("a year before 1000 is formatted with four digits and counts as past", () => {
  assert.equal(localDate("0206-06-15T12:00:00.000Z"), "0206-06-15");
  assert.equal(loanStatusAt("active", "0206-06-15T12:00:00.000Z", new Date()), "overdue");
});

test("extending a loan applies the configured period to the desktop library", () => {
  for (const period of [3, 21]) {
    const { path, library: rules, close, bookId, patronId } = library();
    try {
      rules.saveSettings({ ...rules.getSettings(), extension_period: period });
      rules.checkout(bookId, patronId, { dueDays: 7, notes: "" });
      const due = () => loans(path)[0].due_date;
      const original = new Date(due());
      const dayAfter = offset => new Date(original.getFullYear(), original.getMonth(), original.getDate() + offset, 12);
      // Due today: added to the due date.
      rules.extendLoan(bookId, dayAfter(0));
      assert.equal(days(original.toISOString(), due()), period);
      // Late by more than the period: counted from today, and no longer overdue.
      const late = dayAfter(period * 3);
      assert.equal(rules.listBooks(late)[0].history[0].status, "overdue");
      rules.extendLoan(bookId, late);
      assert.equal(localDate(due()), localDate(dayAfter(period * 4)));
      assert.equal(rules.listBooks(late)[0].history[0].status, "active");
      assert.equal(loans(path)[0].status, "active");
    } finally { close(); }
  }
});

test("item history and patron report derive overdue for imported loans without changing them", () => inTimeZones(zone => {
  const { path, library: rules, close } = library();
  try {
    const now = local(2026, 6, 15), past = local(2026, 6, 14, 23, 30).toISOString(), today = local(2026, 6, 15, 0, 30).toISOString();
    const stamp = "2026-01-02T03:04:05.000Z", id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const imported = [["active", past, "overdue"], ["active", today, "active"], ["overdue", past, "overdue"], ["overdue", today, "active"], ["returned", past, "returned"], ["lost", past, "lost"]];
    const patronId = id(100);
    rules.replaceLegacy({ data: {
      catalog_items: imported.map(([status], n) => ({ id: id(n), catalog_id: `I-${n}`, type: "book", title: `Item ${n}`, author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "English", location: null, status: status === "active" || status === "overdue" ? "borrowed" : "available", created_at: stamp, updated_at: stamp })),
      patrons: [{ id: patronId, membership_id: "M-1", first_name: "Fictional", last_name: "Patron", email: null, phone: null, address: null, birthdate: null, status: "active", created_at: stamp, updated_at: stamp }],
      loans: imported.map(([status, due_date], n) => ({ id: id(200 + n), loan_id: `LN-${n}`, catalog_item_id: id(n), patron_id: patronId, checkout_date: stamp, due_date, return_date: status === "returned" ? stamp : null, status, notes: null, created_at: stamp, updated_at: stamp })),
      app_settings: []
    } });
    const stored = loans(path);
    const books = rules.listBooks(now);
    const report = rules.getReport({ type: "patron", patronId }, now);
    imported.forEach(([, , expected], n) => {
      assert.equal(books.find(book => book.id === id(n)).history[0].status, expected, `${zone} history ${n}`);
      assert.equal(report.loans.find(loan => loan.loan_id === `LN-${n}`).status, expected, `${zone} report ${n}`);
    });
    assert.equal(books.find(book => book.id === id(2)).patron, "Fictional Patron");
    assert.equal(report.active_loans, 4);
    assert.deepEqual(loans(path), stored);
  } finally { close(); }
}));

test("checkout lends an available item to an active patron only", () => {
  const { path, library: rules, close, bookId, patronId } = library();
  try {
    assert.throws(() => rules.checkout("missing", patronId), code("ERR_UNAVAILABLE"));
    assert.throws(() => rules.checkout(bookId, "missing"), code("ERR_PATRON"));
    for (const dueDays of [0, 1.5, 366]) assert.throws(() => rules.checkout(bookId, patronId, { dueDays, notes: "" }), code("ERR_PERIOD"));
    assert.throws(() => rules.checkout(bookId, patronId, { dueDays: 14, notes: "x".repeat(10001) }), code("ERR_INPUT"));
    rules.savePatron({ ...person, id: patronId, status: "suspended" });
    assert.throws(() => rules.checkout(bookId, patronId), code("ERR_PATRON"));
    assert.deepEqual(loans(path), []);
    rules.savePatron({ ...person, id: patronId });
    rules.checkout(bookId, patronId);
    const [loan] = loans(path);
    assert.equal(loan.status, "active");
    assert.equal(days(loan.checkout_date, loan.due_date), 14);
    assert.equal(rules.listBooks()[0].status, "borrowed");
    assert.equal(rules.listBooks()[0].patron, "Fictional Patron");
    assert.throws(() => rules.checkout(bookId, patronId), code("ERR_UNAVAILABLE"));
    assert.throws(() => rules.saveCatalog({ ...item, id: bookId }), code("ERR_ON_LOAN"));
    assert.throws(() => rules.deleteCatalog(bookId), code("ERR_HISTORY"));
    assert.throws(() => rules.deletePatron(patronId), code("ERR_HISTORY"));
  } finally { close(); }
});

test("return and extension need an open loan and keep notes and history", () => {
  const { path, library: rules, close, bookId, patronId } = library();
  try {
    assert.throws(() => rules.returnBook(bookId), code("ERR_NO_LOAN"));
    assert.throws(() => rules.extendLoan(bookId), code("ERR_NO_LOAN"));
    rules.checkout(bookId, patronId, { dueDays: 7, notes: "Out" });
    rules.extendLoan(bookId);
    assert.equal(days(loans(path)[0].checkout_date, loans(path)[0].due_date), 14);
    rules.returnBook(bookId, "Back");
    const [loan] = loans(path);
    assert.equal(loan.status, "returned");
    assert.ok(loan.return_date);
    assert.equal(loan.notes, "Out\nReturn note: Back");
    assert.equal(rules.listBooks()[0].status, "available");
    assert.equal(rules.getReport({ type: "patron", patronId }).total_loans, 1);
    assert.equal(rules.getReport({ type: "yearly", year: new Date().getFullYear() }).total_loans, 1);
    assert.throws(() => rules.getReport({ type: "yearly", year: 0 }), code("ERR_INPUT"));
  } finally { close(); }
});

test("CSV import skips or updates duplicates and reports bad rows without partial writes", () => {
  const { library: rules, close } = library();
  try {
    const csv = Buffer.from("Titel;Inventarnr.;Autor\nFirst;C-1;Ann\nAgain;C-1;Ben\n;C-2;\n");
    const preview = rules.previewCsv(csv);
    assert.deepEqual([preview.valid_rows, preview.error_rows, preview.rows[1].duplicate], [2, 1, true]);
    assert.equal(rules.listCatalog().length, 1);
    assert.deepEqual(rules.importCsv(csv), { success_count: 1, skipped_count: 1, updated_count: 0, error_count: 1, errors: [{ row_number: 3, error: "Title is required" }] });
    assert.equal(rules.importCsv(Buffer.from("title,catalog_id\nRenamed,C-1\n"), "update").updated_count, 1);
    const stored = rules.listCatalog().find(entry => entry.catalog_id === "C-1");
    assert.deepEqual([stored.title, stored.author, stored.language], ["Renamed", "Ann", "German"]);
    assert.throws(() => rules.previewCsv(Buffer.from('title\n"open')), code("ERR_CSV"));
    assert.throws(() => rules.importCsv(csv, "create"), code("ERR_INPUT"));
  } finally { close(); }
});

test("settings are validated as a whole before anything is stored", () => {
  const { library: rules, close } = library();
  try {
    const settings = rules.getSettings();
    assert.throws(() => rules.saveSettings({ ...settings, format: "none" }), code("ERR_FORMAT"));
    assert.throws(() => rules.saveSettings({ ...settings, last_number: -1 }), code("ERR_INPUT"));
    for (const change of [{ default_period: 8 }, { available_periods: [] }, { extension_period: 0 }]) {
      assert.throws(() => rules.saveSettings({ ...settings, format: "X-{number}", ...change }), code("ERR_PERIOD"));
    }
    assert.deepEqual(rules.getSettings(), settings);
    const next = { format: "X-{number:03d}", last_number: 4, last_year: 0, default_period: 21, available_periods: [21, 42], extension_period: 3 };
    rules.saveSettings(next);
    assert.deepEqual(rules.getSettings(), next);
    assert.equal(rules.previewCatalogId().next_id, "X-005");
  } finally { close(); }
});

test("duplicate identifiers and missing records have their own codes", () => {
  const { library: rules, close } = library();
  try {
    assert.throws(() => rules.saveCatalog({ ...item, id: "missing" }), code("ERR_NOT_FOUND"));
    assert.throws(() => rules.deletePatron("missing"), code("ERR_NOT_FOUND"));
    const row = { id: "11111111-1111-4111-8111-111111111111", catalog_id: "D-1", type: "book", title: "Fictional", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "English", location: null, status: "available", created_at: "2026-01-02T03:04:05Z", updated_at: "2026-01-02T03:04:05Z" };
    const data = { catalog_items: [row, { ...row, id: "22222222-2222-4222-8222-222222222222" }], patrons: [], loans: [], app_settings: [] };
    assert.throws(() => rules.replaceLegacy({ data }), code("ERR_DUPLICATE"));
    assert.equal(rules.listCatalog()[0].title, "Fictional item", "a failed replacement keeps the library");
  } finally { close(); }
});

test("a v0 database migrates to version 7 and keeps a safety copy per step", () => {
  const path = nextPath();
  sql(path, db => db.exec("CREATE TABLE sentinel (value TEXT); INSERT INTO sentinel VALUES ('fictional v0')"));
  openLibrary(path).close();
  assert.equal(sql(path, db => db.prepare("PRAGMA user_version").get().user_version), 7);
  for (const step of [1, 2, 3, 4, 5, 6, 7]) {
    assert.equal(sql(`${path}.before-v${step}.bak`, db => db.prepare("SELECT value FROM sentinel").get().value), "fictional v0");
  }
  sql(path, db => db.exec("PRAGMA user_version=8"));
  assert.throws(() => openLibrary(path), /newer version/);
});

test("a v1 library with books and loans upgrades to version 7, and so does a new seeded one", () => {
  const path = nextPath();
  sql(path, db => db.exec(`CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, category TEXT NOT NULL, year TEXT NOT NULL, isbn TEXT NOT NULL, color TEXT NOT NULL, description TEXT NOT NULL);
    CREATE TABLE patrons (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE loans (id INTEGER PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id), patron_id TEXT NOT NULL REFERENCES patrons(id), checkout_at TEXT NOT NULL, returned_at TEXT);
    INSERT INTO books VALUES ('OLD-1', 'Fictional old book', 'Somebody', 'Roman', '2001', '', 'blue', '');
    INSERT INTO patrons VALUES ('p1', 'Fictional Patron');
    INSERT INTO loans VALUES (1, 'OLD-1', 'p1', '2026-01-01T10:00:00.000Z', NULL);
    PRAGMA user_version=1`));
  const opened = openLibrary(path);
  try {
    assert.equal(userVersion(path), 7);
    const [book] = opened.library.listBooks();
    assert.deepEqual([book.title, book.category, book.patron, book.callNumber, book.minAge, book.series, book.seriesVolume], ["Fictional old book", "Roman", "Fictional Patron", "", "", "", ""]);
  } finally { opened.close(); }
  const seeded = nextPath();
  const fresh = openLibrary(seeded, undefined, true);
  try { assert.equal(fresh.library.listBooks().length, 6); }
  finally { fresh.close(); }
  assert.equal(userVersion(seeded), 7);
});

test("an upgrade from format 1 interrupted after its safety copy completes on the next start", async () => {
  const path = nextPath();
  sql(path, db => db.exec(`CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, category TEXT NOT NULL, year TEXT NOT NULL, isbn TEXT NOT NULL, color TEXT NOT NULL, description TEXT NOT NULL);
    CREATE TABLE patrons (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE loans (id INTEGER PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id), patron_id TEXT NOT NULL REFERENCES patrons(id), checkout_at TEXT NOT NULL, returned_at TEXT);
    INSERT INTO books VALUES ('OLD-1', 'Fictional old book', 'Somebody', 'Roman', '2001', '', 'blue', '');
    PRAGMA user_version=1`));
  assert.throws(() => openLibrary(path, failAt("schema-v2-before-commit")), /Injected/);
  assert.equal(userVersion(path), 1);
  const copy = await readFile(`${path}.before-v2.bak`);
  const opened = openLibrary(path);
  try { assert.deepEqual(opened.library.listBooks().map(book => book.title), ["Fictional old book"]); }
  finally { opened.close(); }
  assert.equal(userVersion(path), 7);
  assert.deepEqual(await copiesOf(path, 2), [`${basename(path)}.before-v2.bak`]);
  assert.deepEqual(await readFile(`${path}.before-v2.bak`), copy);
});

test("an unreadable or differing version 3 safety copy is kept and a second one written", async () => {
  for (const kind of ["differing", "unreadable"]) {
    const source = library();
    source.close();
    const path = source.path, copy = `${path}.before-v3.bak`;
    await rm(copy);
    sql(path, db => db.exec(`${dropAcquisitions}; ALTER TABLE parity_catalog_items DROP COLUMN condition_notes; PRAGMA user_version=2`));
    if (kind === "differing") sql(path, db => db.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`));
    else await writeFile(copy, "a partly written copy");
    sql(path, db => db.exec("UPDATE parity_catalog_items SET title='Changed since the copy'"));
    const earlier = await readFile(copy);
    const upgraded = openLibrary(path);
    try { assert.equal(upgraded.library.listCatalog()[0].title, "Changed since the copy", kind); }
    finally { upgraded.close(); }
    assert.equal(userVersion(path), 7, kind);
    assert.deepEqual(await readFile(copy), earlier, `${kind}: the earlier copy is unchanged`);
    const [second, ...more] = (await copiesOf(path, 3)).filter(name => name !== basename(copy));
    assert.deepEqual(more, [], kind);
    assert.match(second, /\.before-v3-[0-9a-f-]{36}\.bak$/, kind);
    assert.equal(sql(join(directory, second), db => db.prepare("SELECT title FROM parity_catalog_items").get().title), "Changed since the copy", kind);
  }
});

const version3Tables = ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
const version4Tables = [...version3Tables, "acq_invoices", "acq_invoice_items", "acq_donations", "acq_money", "acq_retirements", "acq_files", "acq_closed_years"];
const tableRows = (path, tables) => sql(path, db => Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()])));
const userVersion = path => sql(path, db => db.prepare("PRAGMA user_version").get().user_version);
const copiesOf = async (path, step) => (await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-v${step}`)).sort();

/** Rows in every acquisitions table, written directly. */
function seedAcquisitions(path, bookId, second) {
  sql(path, db => {
    const at = "2025-03-01T10:00:00.000Z";
    db.prepare("INSERT INTO acq_invoices VALUES ('inv', 'Fictional Books', '2025-03-01', 395, 'note', ?, ?)").run(at, at);
    db.prepare("INSERT INTO acq_invoice_items VALUES (?, 'inv', 1299)").run(bookId);
    db.prepare("INSERT INTO acq_donations VALUES (?, '2025-04-01', 'Fictional Donor')").run(second);
    db.prepare("INSERT INTO acq_money VALUES ('money', 'funding', '2025-02-01', 5000, '', '', ?, ?)").run(at, at);
    db.prepare("INSERT INTO acq_retirements VALUES (?, '2025-05-01', 'sold', '', ?)").run(second, at);
    db.prepare("INSERT INTO acq_files VALUES ('file', 'inv', 'invoice.pdf', 256, ?, ?)").run(Uint8Array.from({ length: 256 }, (_, n) => n), at);
    db.prepare("INSERT INTO acq_closed_years VALUES (2024, '{}')").run();
  });
}

/** A library as an earlier version left it, holding a loan, from version 4 on acquisitions data and in version 5 a cover. */
async function earlierLibrary(version) {
  const { path, library: rules, close, bookId, patronId } = library();
  rules.checkout(bookId, patronId);
  const second = addItem(rules, "Second item");
  close();
  if (version >= 4) seedAcquisitions(path, bookId, second);
  if (version >= 5) sql(path, db => db.prepare("INSERT INTO item_covers VALUES (?, 'file', NULL, ?, '2026-01-01T00:00:00.000Z')").run(bookId, Uint8Array.of(0xff, 0xd8, 0xff, 7)));
  sql(path, db => db.exec(`${{ 3: dropAcquisitions, 4: `${dropShelving}; DROP TABLE item_covers`, 5: dropShelving }[version]}; PRAGMA user_version=${version}`));
  for (const step of [4, 5, 6, 7]) await rm(`${path}.before-v${step}.bak`);
  return path;
}
const version5Tables = [...version4Tables, "item_covers"];
const earlierTables = { 3: version3Tables, 4: version4Tables, 5: version5Tables };
/** The rows of an earlier library's tables, without the columns added since. */
const recordRows = (path, version) => Object.fromEntries(Object.entries(tableRows(path, earlierTables[version])).map(([table, rows]) =>
  [table, rows.map(row => Object.fromEntries(Object.entries(row).filter(([column]) => !shelvingColumns.includes(column))))]));
const shelving = path => sql(path, db => db.prepare("SELECT call_number, min_age, series, series_volume FROM parity_catalog_items").all().map(row => Object.values(row)));
const failAt = step => checkpoint => { if (checkpoint === step) throw new Error("Injected upgrade failure."); };

test("libraries of versions 3 to 5 upgrade to version 7 with unchanged records and covers", async () => {
  for (const version of [3, 4, 5]) {
    const path = await earlierLibrary(version), before = recordRows(path, version);
    openLibrary(path).close();
    assert.equal(userVersion(path), 7);
    assert.deepEqual(recordRows(path, version), before, `version ${version}`);
    assert.deepEqual(shelving(path), [[null, null, null, null], [null, null, null, null]]);
    assert.equal(tableRows(path, ["item_covers"]).item_covers.length, version === 5 ? 1 : 0);
    assert.deepEqual(await copiesOf(path, 6), [`${basename(path)}.before-v6.bak`]);
    assert.equal(userVersion(`${path}.before-v6.bak`), 5);
    assert.deepEqual(recordRows(`${path}.before-v6.bak`, version), before);
    if (version < 5) assert.equal(userVersion(`${path}.before-v${version + 1}.bak`), version);
  }
});

test("a failure at the version 6 step leaves version 5 with unchanged records, and a retry completes it with the same safety copy", async () => {
  for (const version of [3, 4, 5]) {
    const path = await earlierLibrary(version), before = recordRows(path, version);
    assert.throws(() => openLibrary(path, failAt("schema-v6-before-commit")), /Injected/);
    assert.equal(userVersion(path), 5, `version ${version}`);
    assert.deepEqual(recordRows(path, version), before);
    assert.ok(!sql(path, db => db.prepare("PRAGMA table_info(parity_catalog_items)").all()).some(column => shelvingColumns.includes(column.name)));
    const copy = await readFile(`${path}.before-v6.bak`);
    openLibrary(path).close();
    assert.equal(userVersion(path), 7);
    assert.deepEqual(recordRows(path, version), before);
    assert.deepEqual(await copiesOf(path, 6), [`${basename(path)}.before-v6.bak`]);
    assert.deepEqual(await readFile(`${path}.before-v6.bak`), copy);
  }
});

test("a version 6 safety copy that cannot be written leaves the library unchanged, and the next start completes the upgrade", async () => {
  const path = await earlierLibrary(5), before = recordRows(path, 5);
  // A link into a folder that does not exist: nothing is there to reuse, and nothing can be written.
  await symlink(join(directory, "no-such-folder", "copy"), `${path}.before-v6.bak`, "junction");
  assert.throws(() => openLibrary(path), /unable to open|cannot open/i);
  assert.equal(userVersion(path), 5);
  assert.deepEqual(recordRows(path, 5), before);
  await unlink(`${path}.before-v6.bak`);
  openLibrary(path).close();
  assert.equal(userVersion(path), 7);
  assert.deepEqual(recordRows(path, 5), before);
  assert.equal(userVersion(`${path}.before-v6.bak`), 5);
});

test("an interrupted or failed version 5 upgrade leaves version 4 and the retry reuses the safety copy", async () => {
  const path = await earlierLibrary(4), before = recordRows(path, 4);
  assert.throws(() => openLibrary(path, failAt("schema-v5-before-commit")), /Injected/);
  assert.equal(userVersion(path), 4);
  assert.deepEqual(recordRows(path, 4), before);
  assert.deepEqual(sql(path, db => db.prepare("SELECT name FROM sqlite_master WHERE name='item_covers'").all()), []);
  const copy = await readFile(`${path}.before-v5.bak`);
  openLibrary(path).close();
  assert.equal(userVersion(path), 7);
  assert.deepEqual(recordRows(path, 4), before);
  assert.deepEqual(await copiesOf(path, 5), [`${basename(path)}.before-v5.bak`]);
  assert.deepEqual(await readFile(`${path}.before-v5.bak`), copy);
});

test("an unlike version 5 or 6 safety copy is kept and a second one written, also when only a file or cover differs", async () => {
  for (const [version, step, change] of [[4, 5, "UPDATE acq_files SET content=x'00'"], [4, 5, "UPDATE acq_money SET amount_cents=1"], [5, 6, "UPDATE item_covers SET image=x'ffd8ff'"], [5, 6, "UPDATE parity_catalog_items SET title='Changed since'"]]) {
    const path = await earlierLibrary(version);
    openLibrary(path).close();
    const first = await readFile(`${path}.before-v${step}.bak`);
    await writeFile(path, first);
    sql(path, db => db.exec(change));
    openLibrary(path).close();
    assert.equal(userVersion(path), 7);
    assert.deepEqual(await readFile(`${path}.before-v${step}.bak`), first, change);
    const copies = await copiesOf(path, step);
    assert.equal(copies.length, 2, change);
    assert.match(copies.find(name => name !== `${basename(path)}.before-v${step}.bak`), new RegExp(`\\.before-v${step}-[0-9a-f-]{36}\\.bak$`));
  }
});

const version6Tables = version5Tables;
/** Every record of a library of version 6 or later, column by column, and the contents of files and covers with them. */
const allRows = path => tableRows(path, version6Tables);
const stocktakeTables = path => sql(path, db => db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'stocktake%' ORDER BY name").all().map(row => row.name));
const stocktakeRows = path => tableRows(path, ["stocktakes", "stocktake_items", "stocktake_entries"]);

/** A library from before stocktaking: a loan, acquisitions data, a cover and shelving details. */
async function version6Library() {
  const path = await earlierLibrary(5);
  openLibrary(path).close();
  sql(path, db => db.exec(`UPDATE parity_catalog_items SET call_number='Kri Lin', min_age=12, series='Kalle Blomquist', series_volume='3a'; ${dropStocktakes}; PRAGMA user_version=6`));
  for (const step of [6, 7]) await rm(`${path}.before-v${step}.bak`);
  return path;
}

test("a library from before stocktaking upgrades with every record unchanged, behind a safety copy, and holds no stocktake", async () => {
  const path = await version6Library(), before = allRows(path);
  assert.deepEqual([before.item_covers.length, before.parity_loans.length, before.acq_files.length], [1, 1, 1]);
  openLibrary(path).close();
  assert.equal(userVersion(path), 7);
  assert.deepEqual(allRows(path), before);
  assert.deepEqual(stocktakeRows(path), { stocktakes: [], stocktake_items: [], stocktake_entries: [] });
  assert.deepEqual(await copiesOf(path, 7), [`${basename(path)}.before-v7.bak`]);
  assert.equal(userVersion(`${path}.before-v7.bak`), 6);
  assert.deepEqual(allRows(`${path}.before-v7.bak`), before);
  assert.deepEqual(stocktakeTables(`${path}.before-v7.bak`), []);
});

test("an interrupted or failed stocktaking step leaves version 6, and the retry reuses the safety copy", async () => {
  const path = await version6Library(), before = allRows(path);
  assert.throws(() => openLibrary(path, failAt("schema-v7-before-commit")), /Injected/);
  assert.equal(userVersion(path), 6);
  assert.deepEqual(allRows(path), before);
  assert.deepEqual(stocktakeTables(path), []);
  const copy = await readFile(`${path}.before-v7.bak`);
  openLibrary(path).close();
  assert.equal(userVersion(path), 7);
  assert.deepEqual(allRows(path), before);
  assert.deepEqual(await copiesOf(path, 7), [`${basename(path)}.before-v7.bak`]);
  assert.deepEqual(await readFile(`${path}.before-v7.bak`), copy);
});

test("a format 5 library whose stocktaking step fails stays at version 6 with unchanged records, and a retry completes it", async () => {
  for (const version of [3, 4, 5]) {
    const path = await earlierLibrary(version), before = recordRows(path, version);
    assert.throws(() => openLibrary(path, failAt("schema-v7-before-commit")), /Injected/);
    assert.equal(userVersion(path), 6, `version ${version}`);
    assert.deepEqual(recordRows(path, version), before);
    assert.deepEqual(stocktakeTables(path), []);
    openLibrary(path).close();
    assert.equal(userVersion(path), 7);
    assert.deepEqual(recordRows(path, version), before);
  }
});

test("a safety copy that differs from the library, or cannot be read, is kept and a second one written", async () => {
  for (const kind of ["differing", "partly written"]) {
    const path = await version6Library();
    if (kind === "differing") sql(path, db => db.exec(`VACUUM INTO '${path.replaceAll("'", "''")}.before-v7.bak'`));
    else await writeFile(`${path}.before-v7.bak`, "partly written");
    sql(path, db => db.exec("UPDATE parity_catalog_items SET series_volume='changed since'"));
    const first = await readFile(`${path}.before-v7.bak`), before = allRows(path);
    openLibrary(path).close();
    assert.equal(userVersion(path), 7, kind);
    assert.deepEqual(await readFile(`${path}.before-v7.bak`), first, kind);
    const copies = await copiesOf(path, 7);
    assert.equal(copies.length, 2, kind);
    assert.deepEqual(allRows(join(directory, copies.find(name => name !== `${basename(path)}.before-v7.bak`))), before, kind);
  }
});

test("a safety copy of the stocktaking step that cannot be written leaves the library unchanged, and the next start completes it", async () => {
  const path = await version6Library(), before = allRows(path);
  await symlink(join(directory, "no-such-folder", "copy"), `${path}.before-v7.bak`, "junction");
  assert.throws(() => openLibrary(path), /unable to open|cannot open/i);
  assert.equal(userVersion(path), 6);
  assert.deepEqual(allRows(path), before);
  await unlink(`${path}.before-v7.bak`);
  openLibrary(path).close();
  assert.equal(userVersion(path), 7);
  assert.deepEqual(allRows(path), before);
});

/** A finished and a running stocktake over two copies, the second not expected, written directly. */
function seedStocktakes(path, [first, second]) {
  sql(path, db => {
    db.prepare("INSERT INTO stocktakes VALUES ('done', '2025-01-02T09:00:00.000Z', '2025-01-09T09:00:00.000Z', 'all', '', ?, ?)")
      .run(JSON.stringify({ expected: 2, seen: 1, onLoan: 0, missing: 1, marked: 1 }), JSON.stringify([{ number: "7", title: "Gone", author: "", location: "", callNumber: "", lost: "marked" }]));
    db.prepare("INSERT INTO stocktakes VALUES ('running', '2025-06-02T09:00:00.000Z', NULL, 'location', 'Cellar', NULL, NULL)").run();
    db.prepare("INSERT INTO stocktake_items VALUES ('running', ?, 1, '2025-06-03T09:00:00.000Z')").run(first);
    db.prepare("INSERT INTO stocktake_items VALUES ('running', ?, 0, '2025-06-04T09:00:00.000Z')").run(second);
    db.prepare("INSERT INTO stocktake_entries VALUES ('running', ' 9/99', '2025-06-05T09:00:00.000Z')").run();
  });
}
const copyIds = path => catalogRows(path).map(row => row.id);
const none = { stocktakes: [], stocktake_items: [], stocktake_entries: [] };

test("the stocktake tables allow one running stocktake", () => {
  const { path, close } = library();
  close();
  sql(path, db => {
    const insert = db.prepare("INSERT INTO stocktakes VALUES (?, '2025-01-02T09:00:00.000Z', NULL, 'all', '', NULL, NULL)");
    insert.run("one");
    assert.throws(() => insert.run("two"), /UNIQUE/);
  });
});

test("a backup keeps a finished and a running stocktake, and a failed restore keeps the current ones", () => {
  const { path, library: rules, backups, close } = library();
  try {
    addItem(rules, "Second item");
    seedStocktakes(path, copyIds(path));
    const before = stocktakeRows(path);
    const backup = join(directory, `stocktakes-${sequence}.sqlite`);
    backups.saveTo(backup);
    // The stocktake goes on after the backup.
    sql(path, db => db.exec("UPDATE stocktake_items SET seen_at=NULL; DELETE FROM stocktake_entries; DELETE FROM stocktake_items WHERE expected=0; DELETE FROM stocktakes WHERE id='done'"));
    const later = stocktakeRows(path);
    assert.throws(() => backups.restoreFrom(backup, true), /Injected/);
    assert.deepEqual(stocktakeRows(path), later);
    backups.restoreFrom(backup);
    assert.deepEqual(stocktakeRows(path), before);
  } finally { close(); }
});

test("restoring a backup from before stocktaking leaves no stocktake, after a safety copy that holds them", async () => {
  const { path, library: rules, backups, close, bookId, patronId } = library();
  try {
    rules.checkout(bookId, patronId);
    addItem(rules, "Second item");
    const whole = join(directory, `whole-stocktake-${sequence}.sqlite`);
    backups.saveTo(whole);
    for (const [version, drop] of [[6, dropStocktakes], [5, dropShelving], [4, `${dropShelving}; DROP TABLE item_covers`], [3, dropAcquisitions]]) {
      backups.restoreFrom(whole);
      seedStocktakes(path, copyIds(path));
      const running = stocktakeRows(path);
      const earlier = join(directory, `before-stocktaking${version}-${sequence}.sqlite`);
      backups.saveTo(earlier);
      sql(earlier, db => db.exec(`${drop}; PRAGMA user_version=${version}`));
      const safety = async () => (await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-restore-`));
      const existing = new Set(await safety());
      backups.restoreFrom(earlier);
      assert.deepEqual(stocktakeRows(path), none, `version ${version}`);
      assert.deepEqual(rules.listCatalog().map(entry => entry.title).sort(), ["Fictional item", "Second item"]);
      assert.equal(loans(path).length, 1);
      const [copy, ...more] = (await safety()).filter(name => !existing.has(name));
      assert.deepEqual(more, []);
      assert.deepEqual(stocktakeRows(join(directory, copy)), running, `version ${version}`);
    }
  } finally { close(); }
});

test("a backup with a damaged stocktake is refused before anything changes", () => {
  const { path, library: rules, backups, close } = library();
  try {
    addItem(rules, "Second item");
    seedStocktakes(path, copyIds(path));
    const whole = join(directory, `sound-stocktake-${sequence}.sqlite`);
    backups.saveTo(whole);
    const copy = { number: "7", title: "Gone", author: "", location: "", callNumber: "", lost: null };
    const result = { expected: 1, seen: 0, onLoan: 0, missing: 1, marked: 0 };
    const set = (table, column, value) => db => db.prepare(`UPDATE ${table} SET ${column}=?`).run(value);
    const done = (column, value) => db => db.prepare(`UPDATE stocktakes SET ${column}=? WHERE id='done'`).run(value);
    const damages = [
      ...[null, "{}", "not JSON", Buffer.from("x"), "null", "[]", JSON.stringify({ ...result, seen: "0" }), JSON.stringify({ ...result, marked: -1 })].map(value => done("result", value)),
      ...[null, "{}", "not JSON", Buffer.from("x"), "null", "[null]", "[{}]", JSON.stringify([{ ...copy, title: 7 }]), JSON.stringify([{ ...copy, lost: "maybe" }]), JSON.stringify([{ ...copy, callNumber: undefined }])].map(value => done("missing", value)),
      ...["started_at", "finished_at"].flatMap(column => [7, "yesterday", Buffer.from("x")].map(value => done(column, value))),
      set("stocktakes", "started_at", "soon"),
      done("scope_value", Buffer.from("x")), done("scope_kind", "shelf"),
      set("stocktake_items", "seen_at", 7), set("stocktake_items", "seen_at", "later"), set("stocktake_items", "seen_at", Buffer.from("x")), set("stocktake_items", "expected", "yes"),
      set("stocktake_entries", "entered_at", "later"), set("stocktake_entries", "entered_at", 7), set("stocktake_entries", "entry", Buffer.from("x")),
      db => { db.exec("DROP INDEX stocktakes_one_running"); db.prepare("INSERT INTO stocktakes VALUES ('second', '2025-06-03T09:00:00.000Z', NULL, 'all', '', NULL, NULL)").run(); }
    ];
    const current = () => [catalogRows(path), stocktakeRows(path)];
    const before = current(), files = () => readdirSync(directory).filter(name => name.startsWith(`${basename(path)}.before-restore-`)).length, copies = files();
    for (const [index, damage] of damages.entries()) {
      const damaged = join(directory, `damaged-stocktake-${sequence}-${index}.sqlite`);
      copyFileSync(whole, damaged);
      // Columns and constraints hold whatever another program, or none, has put into the file.
      sql(damaged, db => { db.exec("PRAGMA ignore_check_constraints=ON"); damage(db); });
      assert.throws(() => backups.restoreFrom(damaged), { code: "ERR_BACKUP_INVALID" }, `damage ${index}`);
    }
    assert.deepEqual(current(), before);
    assert.equal(files(), copies, "nothing was begun");
    backups.restoreFrom(whole);
    assert.deepEqual(current(), before);
  } finally { close(); }
});

test("deleting a copy removes its stocktake rows, and legacy import removes every stocktake", () => {
  const { path, library: rules, backups, close } = library();
  try {
    addItem(rules, "Second item");
    const [first, second] = copyIds(path);
    seedStocktakes(path, [first, second]);
    rules.deleteCatalog(second);
    assert.deepEqual(stocktakeRows(path).stocktake_items.map(row => row.catalog_item_id), [first]);
    const before = stocktakeRows(path);
    backups.beforeImport();
    rules.replaceLegacy({ data: { catalog_items: [], patrons: [], loans: [], app_settings: [] } });
    assert.deepEqual(stocktakeRows(path), none);
    const copy = readdirSync(directory).find(name => name.startsWith(`${basename(path)}.before-import-`));
    assert.deepEqual(stocktakeRows(join(directory, copy)), before);
  } finally { close(); }
});

test("a library of a newer format is refused and left as it is", async () => {
  const { path, close } = library();
  close();
  sql(path, db => db.exec("PRAGMA user_version=8"));
  const bytes = await readFile(path);
  assert.throws(() => openLibrary(path), /newer version/);
  assert.deepEqual(await readFile(path), bytes);
});

test("the age column refuses anything but a whole number from 0 to 99", () => {
  const { path, close, bookId } = library();
  close();
  sql(path, db => {
    const update = db.prepare("UPDATE parity_catalog_items SET min_age=? WHERE id=?");
    for (const age of [1.5, 100, -1, "twelve"]) assert.throws(() => update.run(age, bookId), /CHECK constraint/, String(age));
    for (const age of [0, 99, null]) update.run(age, bookId);
  });
});

test("the covers table refuses a stored picture of the German National Library and incomplete covers", () => {
  const { path, close, bookId } = library();
  close();
  sql(path, db => {
    const insert = db.prepare("INSERT OR REPLACE INTO item_covers VALUES (?, ?, ?, ?, '2026-01-01T00:00:00.000Z')");
    const picture = Uint8Array.of(0xff, 0xd8, 0xff);
    for (const [source, isbn, image] of [["dnb", "9783551551672", picture], ["dnb", null, null], ["file", null, null], ["openlibrary", null, null], ["google", null, picture]]) {
      assert.throws(() => insert.run(bookId, source, isbn, image), /CHECK constraint/, `${source} ${isbn} ${image}`);
    }
    for (const [source, isbn, image] of [["dnb", "9783551551672", null], ["file", null, picture], ["openlibrary", null, picture]]) insert.run(bookId, source, isbn, image);
  });
});

test("restore accepts a complete backup and rejects incompatible ones before changing anything", () => {
  const { path, library: rules, backups, close } = library();
  try {
    const backup = join(directory, `backup-${sequence}.sqlite`);
    backups.saveTo(backup);
    rules.saveCatalog({ ...item, title: "After backup" });
    for (const [name, damage] of [["version", "PRAGMA user_version=2"], ["table", "DROP TABLE parity_display"], ["column", "ALTER TABLE patrons ADD COLUMN extra TEXT"]]) {
      const broken = join(directory, `broken-${name}-${sequence}.sqlite`);
      backups.saveTo(broken);
      sql(broken, db => db.exec(damage));
      assert.throws(() => backups.restoreFrom(broken), code("ERR_BACKUP_INVALID"), name);
    }
    assert.throws(() => backups.restoreFrom(path), code("ERR_BACKUP_INVALID"));
    assert.throws(() => backups.saveTo(path), code("ERR_BACKUP_TARGET"));
    assert.equal(rules.listCatalog().length, 2);
    backups.restoreFrom(backup);
    assert.deepEqual(rules.listCatalog().map(entry => entry.title), ["Fictional item"]);
  } finally { close(); }
});

const loanRow = (path, loanId) => loans(path).find(row => row.id === loanId);
/** A loan row without the one column that every write renews. */
const unstamped = ({ updated_at, ...row }) => row;
const covers = path => tableRows(path, ["item_covers"]).item_covers;
const picture = Uint8Array.from({ length: 4096 }, (_, n) => (n < 3 ? [0xff, 0xd8, 0xff][n] : (n * 31) % 256));
/** A library with a cover of every source. */
function coveredLibrary() {
  const opened = library();
  const file = addItem(opened.library, "Own picture"), dnb = addItem(opened.library, "National Library");
  sql(opened.path, db => {
    const insert = db.prepare("INSERT INTO item_covers VALUES (?, ?, ?, ?, ?)");
    insert.run(opened.bookId, "openlibrary", null, picture, "2026-01-01T00:00:00.000Z");
    insert.run(file, "file", null, picture.slice(0, 100), "2026-01-02T00:00:00.000Z");
    insert.run(dnb, "dnb", "9783551551672", null, "2026-01-03T00:00:00.000Z");
  });
  return opened;
}

test("backup and restore bring back identical covers, and earlier backups restore without covers", () => {
  const { path, backups, close } = coveredLibrary();
  try {
    const before = covers(path);
    assert.equal(before.length, 3);
    const backup = join(directory, `covers-${sequence}.sqlite`);
    backups.saveTo(backup);
    sql(path, db => db.exec("DELETE FROM item_covers"));
    backups.restoreFrom(backup);
    assert.deepEqual(covers(path), before);
    for (const [version, drop] of [[5, dropShelving], [4, `${dropShelving}; DROP TABLE item_covers`], [3, dropAcquisitions]]) {
      const earlier = join(directory, `version${version}-${sequence}.sqlite`);
      backups.saveTo(earlier);
      sql(earlier, db => db.exec(`${drop}; PRAGMA user_version=${version}`));
      backups.restoreFrom(earlier);
      assert.deepEqual(covers(path), version === 5 ? before : [], `version ${version}`);
      assert.equal(userVersion(path), 7);
      backups.restoreFrom(backup);
    }
  } finally { close(); }
});

test("a damaged or unknown cover backup is refused before anything changes", () => {
  const { path, backups, close } = coveredLibrary();
  try {
    const before = covers(path);
    const damages = {
      unknown: "PRAGMA user_version=8",
      table: "DROP TABLE item_covers",
      column: "ALTER TABLE item_covers ADD COLUMN extra TEXT",
      reference: "PRAGMA foreign_keys=OFF; UPDATE item_covers SET catalog_item_id='missing' WHERE source='dnb'"
    };
    for (const [name, damage] of Object.entries(damages)) {
      const broken = join(directory, `broken-cover-${name}-${sequence}.sqlite`);
      backups.saveTo(broken);
      sql(broken, db => db.exec(damage));
      assert.throws(() => backups.restoreFrom(broken), code("ERR_BACKUP_INVALID"), name);
    }
    // A foreign file without the table's checks cannot bring a stored picture of the German National Library.
    const forged = join(directory, `forged-${sequence}.sqlite`);
    backups.saveTo(forged);
    sql(forged, db => db.exec("PRAGMA ignore_check_constraints=ON; UPDATE item_covers SET image=x'ffd8ff' WHERE source='dnb'"));
    assert.throws(() => backups.restoreFrom(forged));
    assert.deepEqual(covers(path), before);
  } finally { close(); }
});

const setShelving = (path, id, values) => sql(path, db => db.prepare("UPDATE parity_catalog_items SET call_number=?, min_age=?, series=?, series_volume=? WHERE id=?").run(...values, id));
const catalogRows = path => tableRows(path, ["parity_catalog_items"]).parity_catalog_items;

test("a backup brings the shelving details back, and backups of versions 3 to 5 restore with them empty", async () => {
  const { path, library: rules, backups, close, bookId } = library();
  try {
    addItem(rules, "Without details");
    setShelving(path, bookId, ["Kri Lin", 0, "Kalle Blomquist", "3a"]);
    const before = catalogRows(path);
    const backup = join(directory, `shelving-${sequence}.sqlite`);
    backups.saveTo(backup);
    setShelving(path, bookId, ["Changed", 16, "Changed", "9"]);
    backups.restoreFrom(backup);
    assert.deepEqual(catalogRows(path), before);
    assert.deepEqual(shelving(path), [["Kri Lin", 0, "Kalle Blomquist", "3a"], [null, null, null, null]]);
    for (const [version, drop] of [[5, dropShelving], [4, `${dropShelving}; DROP TABLE item_covers`], [3, dropAcquisitions]]) {
      const earlier = join(directory, `before-shelving${version}-${sequence}.sqlite`);
      backups.saveTo(earlier);
      sql(earlier, db => db.exec(`${drop}; PRAGMA user_version=${version}`));
      setShelving(path, bookId, ["Kri Lin", 12, "Series", "2"]);
      const copies = async () => (await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-restore-`)).length;
      const safety = await copies();
      backups.restoreFrom(earlier);
      assert.equal(await copies(), safety + 1, `version ${version}: a safety copy is made`);
      assert.deepEqual(shelving(path), [[null, null, null, null], [null, null, null, null]], `version ${version}`);
      assert.deepEqual(rules.listCatalog().map(entry => entry.title).sort(), ["Fictional item", "Without details"]);
      backups.restoreFrom(backup);
      assert.deepEqual(catalogRows(path), before);
    }
  } finally { close(); }
});

test("a version 6 backup that is damaged, lacks a column or holds shelving details of the wrong kind is refused with the library unchanged", async () => {
  const { path, backups, close, bookId } = library();
  try {
    setShelving(path, bookId, ["Kri Lin", 12, "Series", "2"]);
    const before = catalogRows(path);
    const forge = (name, damage) => {
      const file = join(directory, `refused-${name}-${sequence}.sqlite`);
      backups.saveTo(file);
      sql(file, db => db.exec(damage));
      return file;
    };
    const shelvingValue = (column, value) => `PRAGMA ignore_check_constraints=ON; UPDATE parity_catalog_items SET ${column}=${value}`;
    const copies = async () => (await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-restore-`)).length;
    for (const [name, damage] of Object.entries({
      unknown: "PRAGMA user_version=8",
      column: "ALTER TABLE parity_catalog_items DROP COLUMN series",
      older: "PRAGMA user_version=5",
      "age-fraction": shelvingValue("min_age", "1.5"),
      "age-high": shelvingValue("min_age", "100"),
      "age-negative": shelvingValue("min_age", "-1"),
      "age-text": shelvingValue("min_age", "'twelve'"),
      "age-blob": shelvingValue("min_age", "x'0c'"),
      "call-number": shelvingValue("call_number", "x'4b'"),
      series: shelvingValue("series", "x'53'"),
      volume: shelvingValue("series_volume", "x'32'")
    })) assert.throws(() => backups.restoreFrom(forge(name, damage)), code("ERR_BACKUP_INVALID"), name);
    assert.equal(await copies(), 0, "refused before a safety copy is made");
    assert.deepEqual(catalogRows(path), before);
  } finally { close(); }
});

test("a truncated backup or a file that is no database is refused as an invalid backup, other failures are not", async () => {
  const { path, backups, close, bookId } = library();
  try {
    setShelving(path, bookId, ["Kri Lin", 12, "Series", "2"]);
    const before = catalogRows(path);
    const whole = join(directory, `whole-${sequence}.sqlite`);
    backups.saveTo(whole);
    const bytes = await readFile(whole);
    for (const [name, content] of Object.entries({ text: "This is not a database, only a line of text.".repeat(100), half: bytes.subarray(0, bytes.length / 2), header: bytes.subarray(0, 100) })) {
      const file = join(directory, `unreadable-${name}-${sequence}.sqlite`);
      await writeFile(file, content);
      assert.throws(() => backups.restoreFrom(file), code("ERR_BACKUP_INVALID"), name);
    }
    // A folder cannot be opened at all, which says nothing about a backup: the error stays what it is.
    assert.throws(() => backups.restoreFrom(directory), error => error.code !== "ERR_BACKUP_INVALID" && /unable to open/i.test(error.message));
    assert.equal((await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-restore-`)).length, 0);
    assert.deepEqual(catalogRows(path), before);
  } finally { close(); }
});

const details = entry => [entry.call_number, entry.min_age, entry.series, entry.series_volume];
const shelved = { ...item, call_number: "Kri Lin", min_age: "12", series: "Kalle Blomquist", series_volume: "2" };

test("shelving details are saved trimmed, kept when not given and returned to both lists", () => {
  const { path, library: rules, close } = library();
  try {
    const id = rules.saveCatalog({ ...item, title: "Shelved", type: "dvd", call_number: "  Kri Lin ", min_age: " 12 ", series: " Kalle Blomquist  ", series_volume: " 3a " });
    const listed = () => rules.listCatalog().find(entry => entry.id === id);
    assert.deepEqual(details(listed()), ["Kri Lin", "12", "Kalle Blomquist", "3a"]);
    const book = rules.listBooks().find(entry => entry.id === id);
    assert.deepEqual([book.callNumber, book.minAge, book.series, book.seriesVolume, book.type], ["Kri Lin", "12", "Kalle Blomquist", "3a", "dvd"]);
    // An update that does not speak of them, and one of another copy, changes nothing.
    rules.saveCatalog({ ...item, id, title: "Renamed", type: "dvd" });
    rules.saveCatalog({ ...item, title: "Another" , ...{ call_number: "Other", min_age: "", series: "", series_volume: "" } });
    assert.deepEqual(details(listed()), ["Kri Lin", "12", "Kalle Blomquist", "3a"]);
    rules.saveCatalog({ ...listed(), call_number: "   ", min_age: "", series: "", series_volume: "" });
    assert.deepEqual(details(listed()), ["", "", "", ""]);
    assert.deepEqual(sql(path, db => Object.values(db.prepare("SELECT call_number, min_age, series, series_volume FROM parity_catalog_items WHERE id=?").get(id))), [null, null, null, null]);
    for (const [age, stored] of [["0", "0"], ["99", "99"], ["07", "7"]]) {
      rules.saveCatalog({ ...listed(), min_age: age });
      assert.equal(listed().min_age, stored);
    }
    assert.deepEqual(rules.listBooks().filter(entry => entry.title === "Fictional item").map(entry => [entry.callNumber, entry.minAge]), [["", ""]]);
  } finally { close(); }
});

test("a disallowed age or too long a detail saves nothing", () => {
  const { library: rules, close, bookId } = library();
  try {
    rules.saveCatalog({ ...shelved, id: bookId });
    const before = rules.listCatalog();
    for (const change of [{ min_age: "100" }, { min_age: "-1" }, { min_age: "1.5" }, { min_age: "1e1" }, { min_age: "twelve" }, { min_age: 12 }, { call_number: "x".repeat(51) }, { series: "x".repeat(256) }, { series_volume: "x".repeat(21) }]) {
      for (const id of [bookId, undefined]) assert.throws(() => rules.saveCatalog({ ...shelved, id, title: "Refused", ...change }), code("ERR_INPUT"), JSON.stringify(change));
    }
    assert.deepEqual(rules.listCatalog(), before);
    rules.saveCatalog({ ...before[0], call_number: "x".repeat(50), series: "x".repeat(255), series_volume: "x".repeat(20) });
  } finally { close(); }
});

test("a CSV update keeps the shelving details, and CSV and legacy imports leave them empty", () => {
  const { library: rules, close, bookId } = library();
  try {
    rules.saveCatalog({ ...shelved, id: bookId });
    const number = rules.listCatalog()[0].catalog_id;
    const result = rules.importCsv(`Titel;Inventarnr.;Autor\nUpdated;${number};Somebody\nImported;W-1;Somebody\n`, "update");
    assert.deepEqual([result.updated_count, result.success_count], [1, 1]);
    const entries = Object.fromEntries(rules.listCatalog().map(entry => [entry.title, details(entry)]));
    assert.deepEqual(entries, { Updated: ["Kri Lin", "12", "Kalle Blomquist", "2"], Imported: ["", "", "", ""] });
    const row = { id: "11111111-1111-4111-8111-111111111111", catalog_id: "D-1", type: "book", title: "Legacy", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "English", location: null, status: "available", created_at: "2026-01-02T03:04:05Z", updated_at: "2026-01-02T03:04:05Z" };
    rules.replaceLegacy({ data: { catalog_items: [row], patrons: [], loans: [], app_settings: [] } });
    assert.deepEqual(rules.listCatalog().map(details), [["", "", "", ""]]);
  } finally { close(); }
});

/** Every column an import reads, as the export names it, with the earlier headers of the first columns. */
const csvHeaders = {
  German: ["Inventarnr.", "Titel", "Autor", "Verlag", "Jahr", "ISBN", "Kategorie", "Medientyp", "Sprache", "Standort", "Signatur", "Empfohlen ab (Alter)", "Reihe", "Band", "Beschreibung"],
  English: ["Inventory number", "Title", "Author", "Publisher", "Year", "ISBN", "Category", "Media type", "Language", "Location", "Call number", "Recommended from (age)", "Series", "Volume", "Description"]
};
const csvCells = ["N-1", "A title", "An author", "A publisher", "1999", "9781234567897", "Krimi", "Zeitschrift", "French", "Shelf 1", "Kri", "12", "A series", "3a", "A description"];
const csvStored = ["N-1", "A title", "An author", "A publisher", "1999", "9781234567897", "Krimi", "magazine", "French", "Shelf 1", "Kri", "12", "A series", "3a", "A description"];
const csvFields = ["catalog_id", "title", "author", "publisher", "year", "isbn", "genre", "type", "language", "location", "call_number", "min_age", "series", "series_volume", "description"];
const fieldsOf = entry => csvFields.map(field => entry[field]);
const entryOf = (rules, number) => rules.listCatalog().find(entry => entry.catalog_id === number);
const csvLines = (...rows) => Buffer.from(rows.map(row => row.join(";")).join("\n"));

test("CSV import reads every detail under its German, English and earlier headers", () => {
  const files = [csvHeaders.German, csvHeaders.English,
    ...["inventarnr", "catalog_id", "inventory_number"].map(name => [name, ...csvHeaders.English.slice(1)]),
    csvHeaders.German.map(name => name === "Kategorie" ? "Genres" : name.toUpperCase()),
    csvHeaders.English.map(name => name === "Category" ? "Genre" : name)];
  for (const headers of files) {
    const { library: rules, close } = library();
    try {
      const preview = rules.previewCsv(csvLines(headers, csvCells));
      assert.deepEqual([preview.warning_rows, preview.error_rows, preview.details], [0, 0, csvFields.slice(1)], headers.join());
      rules.importCsv(csvLines(headers, csvCells));
      assert.deepEqual(fieldsOf(entryOf(rules, "N-1")), csvStored, headers.join());
    } finally { close(); }
  }
});

test("an older header keeps winning over a newly read one", () => {
  const { library: rules, close } = library();
  try {
    rules.importCsv(csvLines(["Category", "Genre", "Inventory number", "Inventarnr.", "Title"], ["new", "old", "new number", "O-1", "T"]));
    assert.equal(entryOf(rules, "O-1").genre, "old");
  } finally { close(); }
});

test("a media type is read by its code or name in any case", () => {
  const names = { book: ["book", "Buch", "BOOK"], dvd: ["dvd", "DVD"], cd: ["CD"], magazine: ["magazine", "Zeitschrift", "Magazine"], other: ["Sonstiges", "other"] };
  const { library: rules, close } = library();
  try {
    for (const [type, spellings] of Object.entries(names)) {
      for (const spelling of spellings) assert.equal(rules.previewCsv(csvLines(["title", "catalog_id", "media type"], ["T", "C", ` ${spelling} `])).rows[0].type, type, spelling);
    }
  } finally { close(); }
});

test("a file from elsewhere is still trimmed and drops the ISBN keine", () => {
  const { library: rules, close } = library();
  try {
    rules.importCsv(csvLines(["Titel", "Inventarnr.", "ISBN", "Beschreibung"], ['"  Padded  "', "  P-1 ", "Keine", '"\t=x "']));
    const entry = entryOf(rules, "P-1");
    assert.deepEqual([entry.title, entry.isbn, entry.description, entry.language, entry.type], ["Padded", "", "=x", "German", "book"]);
  } finally { close(); }
});

test("a file without the new columns imports as before", () => {
  const { library: rules, close } = library();
  try {
    rules.importCsv(csvLines(["title", "catalog_id"], ["Bare", "B-1"]), "skip", "Danish");
    assert.deepEqual(fieldsOf(entryOf(rules, "B-1")), ["B-1", "Bare", "", "", "", "", "", "book", "Danish", "", "", "", "", "", ""]);
  } finally { close(); }
});

test("invalid year, media type and age warn, are not imported, and keep stored values including 0", () => {
  const { library: rules, close } = library();
  try {
    const headers = ["title", "catalog_id", "year", "media type", "recommended from (age)"];
    const invalid = csvLines(headers, ["Bad", "Z-1", "19999", "vinyl", "100"], ["Also bad", "Z-2", "-1", "Film", "1.5"]);
    const preview = rules.previewCsv(invalid);
    assert.deepEqual([preview.warning_rows, preview.rows[0].warnings], [2, ["Year is invalid", "Media type is unknown", "Age is invalid"]]);
    assert.equal(rules.importCsv(invalid).success_count, 2);
    assert.deepEqual(["year", "type", "min_age"].map(key => entryOf(rules, "Z-1")[key]), ["", "book", ""]);
    rules.saveCatalog({ ...entryOf(rules, "Z-1"), year: "0", min_age: "0", type: "dvd" });
    assert.equal(rules.importCsv(invalid, "update").updated_count, 2);
    assert.deepEqual(["year", "type", "min_age"].map(key => entryOf(rules, "Z-1")[key]), ["0", "dvd", "0"]);
  } finally { close(); }
});

test("too long text is an error that rolls back no other row", () => {
  const limits = [["author", 255], ["publisher", 255], ["category", 100], ["isbn", 20], ["language", 50], ["location", 100], ["call number", 50], ["series", 255], ["volume", 20], ["description", 1000000]];
  const { library: rules, close } = library();
  try {
    for (const [index, [header, limit]] of limits.entries()) {
      const file = csvLines(["title", "catalog_id", header], ["Fits", `F-${index}`, "x".repeat(limit)], ["Long", `L-${index}`, "x".repeat(limit + 1)]);
      const result = rules.importCsv(file);
      assert.deepEqual([result.success_count, result.errors], [1, [{ row_number: 2, error: "Field is too long" }]], header);
    }
  } finally { close(); }
});

test("a CSV update with empty cells or missing columns keeps every detail", () => {
  const { library: rules, close } = library();
  try {
    rules.importCsv(csvLines(csvHeaders.English, csvCells));
    const empty = ["N-1", "A title", ...csvCells.slice(2).map((_, index) => index % 2 ? "   " : "")];
    for (const file of [csvLines(csvHeaders.English, empty), csvLines(["Title", "Inventory number"], ["A title", "N-1"])]) {
      assert.equal(rules.importCsv(file, "update").updated_count, 1);
      assert.deepEqual(fieldsOf(entryOf(rules, "N-1")), csvStored);
    }
    rules.importCsv(csvLines(["Title", "Inventory number", "Location"], ["A title", "N-1", "Shelf 2"]), "update");
    assert.deepEqual([entryOf(rules, "N-1").location, entryOf(rules, "N-1").type, entryOf(rules, "N-1").year], ["Shelf 2", "magazine", "1999"]);
  } finally { close(); }
});

test("rows with a retirement date are skipped unless chosen, and a retired copy stays retired", () => {
  const { library: rules, acquisitions, close, bookId } = library();
  try {
    const number = rules.listCatalog()[0].catalog_id;
    acquisitions.retire({ itemIds: [bookId], date: localDate(new Date()), reason: "lost", note: "" });
    for (const header of ["Retired on", "Ausgesondert am"]) {
      const file = csvLines(["Title", "Inventory number", "Status", header], ["Changed", number, "Retired", "2020-01-31"], [`New ${header}`, `R-${header.length}`, "Retired", "2020-01-31"]);
      assert.deepEqual(rules.previewCsv(file).rows.map(row => row.retired), [true, true]);
      assert.deepEqual(rules.previewCsv(file).details, ["title"]);
      for (const omittedOrFalse of [[], [false]]) {
        assert.deepEqual(rules.importCsv(file, "update", "German", ...omittedOrFalse), { success_count: 0, skipped_count: 2, updated_count: 0, error_count: 0, errors: [] });
      }
      assert.equal(entryOf(rules, `R-${header.length}`), undefined);
    }
    assert.throws(() => rules.importCsv("title,catalog_id\n", "skip", "German", "yes"), code("ERR_INPUT"));
    const file = csvLines(["Title", "Inventory number", "Status", "Retired on"], ["Changed", number, "On loan", "2020-01-31"], ["New", "R-9", "Retired", "2020-01-31"]);
    const result = rules.importCsv(file, "update", "German", true);
    assert.deepEqual([result.updated_count, result.success_count], [1, 1]);
    const books = Object.fromEntries(rules.listBooks().map(book => [book.title, book]));
    assert.deepEqual([books.Changed.status, Boolean(books.Changed.retirement)], ["available", true]);
    assert.deepEqual([books.New.status, books.New.retirement], ["available", undefined]);
  } finally { close(); }
});

/** The cells of a file the export wrote, read without the import's rules. */
const exportedRows = bytes => {
  const text = Buffer.from(bytes).toString("utf8");
  return text.slice(1, -2).split("\r\n").map(line => line.slice(1, -1).split('";"').map(cell => cell.replaceAll('""', '"')));
};
/** Every value an export has to bring back, with the awkward ones. */
const awkward = [
  { catalog_id: "  1/26", title: "  Padded title  ", author: "Jörg Müller", isbn: "9783551551672", year: "0", min_age: "0" },
  { catalog_id: "1/26", title: "Über Bäume; ein \"Jahr\"", description: "First line\r\nSecond line; with \"quotes\"\n'apostrophe'", series_volume: "007" },
  { catalog_id: "007", title: "=1+1", author: "'=Zitat", publisher: "+49 Verlag", genre: "-Minus", location: "@Regal", call_number: "1 A", series: "＝Reihe" },
  { catalog_id: "X-1", title: "\tStarts with a tab", author: "\t=tab and formula", isbn: "keine", description: "   " },
  { catalog_id: "X-2", title: "  =after spaces", author: "\n@after a break", publisher: "\u0007+after a control", location: "＋full", series: "－full", call_number: "＠full" },
  { catalog_id: "X-3", title: "\t\t", author: "\tplain tab", publisher: "１２３", language: "Deutsch " },
  ...["book", "dvd", "cd", "magazine", "other"].map((type, index) => ({ catalog_id: `T-${index}`, title: `A ${type}`, type, year: "2001", min_age: "12", description: "MiniBiblio-CSV 1" }))
].map(entry => ({ author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", call_number: "", min_age: "", series: "", series_volume: "", ...entry }));
// A title of nothing but tabs cannot be stored.
awkward[5].title = "\t\tx";
const awkwardFields = ["catalog_id", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "type", "call_number", "min_age", "series", "series_volume"];
const valuesOf = rules => Object.fromEntries(rules.listCatalog().map(entry => [entry.catalog_id, Object.fromEntries(awkwardFields.map(key => [key, entry[key]]))]));
/** A library holding exactly the awkward records, written past the form, which would trim the shelving awkwardFields. */
function awkwardLibrary() {
  const path = nextPath();
  const opened = openLibrary(path);
  for (const entry of awkward) {
    const { year, min_age, ...rest } = entry;
    const values = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== ""));
    sql(path, db => {
      const columns = { id: `id-${entry.catalog_id}`, status: "available", created_at: "2026-01-02T03:04:05.000Z", updated_at: "2026-01-02T03:04:05.000Z", ...values, ...(year && { year: Number(year) }), ...(min_age && { min_age: Number(min_age) }) };
      db.prepare(`INSERT INTO parity_catalog_items (${Object.keys(columns).join(",")}) VALUES (${Object.keys(columns).map(() => "?").join(",")})`).run(...Object.values(columns));
    });
  }
  return { path, ...opened };
}

test("the export is UTF-8 with a byte order mark, semicolons, CRLF, quoted cells and a format column", () => {
  const { library: rules, close } = library();
  try {
    for (const [language, headers] of Object.entries({ de: csvHeaders.German, en: csvHeaders.English })) {
      const bytes = rules.exportCsv(false, language);
      assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      const text = Buffer.from(bytes).toString("utf8").slice(1);
      assert.ok(text.startsWith(`"${headers[0]}";"${headers[1]}";`) && text.endsWith(';""\r\n'), text);
      assert.deepEqual(exportedRows(bytes)[0], [...headers, "Status", "MiniBiblio-CSV 1"]);
      const number = rules.listCatalog()[0].catalog_id;
      assert.deepEqual(exportedRows(bytes)[1], [`\t${number}`, "Fictional item", "", "", "", "", "", language === "de" ? "Buch" : "Book", "English", "", "", "", "", "", "", language === "de" ? "Verfügbar" : "Available", ""]);
    }
  } finally { close(); }
});

test("the export orders copies by inventory number and holds retired ones only when asked", () => {
  const { path, library: rules, acquisitions, close } = library();
  try {
    for (const title of ["B", "A1", "10/2020", "9/2020", "Gone"]) rules.saveCatalog({ ...item, title });
    const id = title => rules.listCatalog().find(entry => entry.title === title).id;
    // Numbers with four-digit years, so that the order does not depend on today.
    sql(path, db => {
      for (const [title, number] of [["Fictional item", "2/2019"], ["B", "B"], ["A1", "A1"], ["10/2020", "10/2020"], ["9/2020", "9/2020"], ["Gone", "1/2020"]]) db.prepare("UPDATE parity_catalog_items SET catalog_id=? WHERE title=?").run(number, title);
    });
    acquisitions.retire({ itemIds: [id("Gone")], date: localDate(new Date()), reason: "worn_out", note: "Secret retirement note" });
    const numbers = rows => rows.slice(1).map(row => row[0].replace(/^\t/, ""));
    const without = exportedRows(rules.exportCsv(false, "en"));
    assert.deepEqual(numbers(without), ["2/2019", "9/2020", "10/2020", "A1", "B"]);
    assert.ok(!without[0].includes("Retired on") && !without[0].includes("Retirement reason"));
    for (const [language, status, reason, headers] of [["en", "Retired", "Worn out", ["Retired on", "Retirement reason"]], ["de", "Ausgesondert", "Verschlissen", ["Ausgesondert am", "Aussonderungsgrund"]]]) {
      const rows = exportedRows(rules.exportCsv(true, language));
      assert.deepEqual(numbers(rows), ["2/2019", "1/2020", "9/2020", "10/2020", "A1", "B"]);
      assert.deepEqual(rows[0].slice(-4), ["Status", ...headers, "MiniBiblio-CSV 1"]);
      assert.deepEqual(rows[2].slice(-4), [status, localDate(new Date()), reason, ""]);
      assert.deepEqual(rows[1].slice(-3), ["", "", ""]);
    }
  } finally { close(); }
});

test("the export holds catalog fields only, and text in them as typed", () => {
  const { path, library: rules, acquisitions, close, bookId, patronId } = library();
  try {
    rules.savePatron({ ...rules.listPatrons()[0], first_name: "Borrowername", last_name: "Borrowerfamily", email: "secret@example.org", phone: "555123", address: "Secretstreet" });
    rules.saveCatalog({ ...item, id: bookId, description: "Read by Frau Muster", cover: { source: "file", image: Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]).toString("base64") } });
    acquisitions.addDonations({ date: localDate(new Date()), donor: "Donorname", items: [{ itemId: bookId }] });
    const bought = rules.saveCatalog({ ...item, title: "Bought" });
    acquisitions.saveInvoice({ supplier: "Suppliername", date: localDate(new Date()), shipping: 111, note: "Invoicenote", lines: [{ itemId: bought, price: 98765 }] });
    rules.checkout(bookId, patronId, { dueDays: 7, notes: "Loannote" });
    sql(path, db => db.prepare("UPDATE parity_catalog_items SET condition_notes='Conditionnote'").run());
    const gone = rules.saveCatalog({ ...item, title: "Gone" });
    acquisitions.retire({ itemIds: [gone], date: localDate(new Date()), reason: "sold", note: "Retirementnote" });
    for (const language of ["de", "en"]) {
      const bytes = rules.exportCsv(true, language), text = Buffer.from(bytes).toString("utf8");
      for (const secret of ["Borrower", "secret@", "555123", "Secretstreet", "Donorname", "Suppliername", "Invoicenote", "98765", "987,65", "987.65", "Loannote", "Conditionnote", "Retirementnote", "/9j/", "file", "blue", patronId, bookId]) {
        assert.ok(!text.includes(secret), `${language}: ${secret}`);
      }
      assert.ok(!Buffer.from(bytes).includes(Buffer.from([0xff, 0xd8, 0xff])));
      const row = exportedRows(bytes).find(cells => cells[14] === "Read by Frau Muster");
      assert.equal(row[15], language === "de" ? "Ausgeliehen" : "On loan");
    }
  } finally { close(); }
});

test("the export puts a tab before text a spreadsheet would run or rewrite", () => {
  const { library: rules, close } = awkwardLibrary();
  try {
    const rows = exportedRows(rules.exportCsv(false, "en"));
    const headers = rows[0];
    const cell = (number, header) => rows.find(row => row[0] === (/^[\s]*\d/.test(number) ? `\t${number}` : number))[headers.indexOf(header)];
    for (const [number, header, value] of [["007", "Title", "=1+1"], ["007", "Publisher", "+49 Verlag"], ["007", "Category", "-Minus"], ["007", "Location", "@Regal"], ["007", "Call number", "1 A"], ["007", "Series", "＝Reihe"],
      ["X-2", "Title", "  =after spaces"], ["X-2", "Author", "\n@after a break"], ["X-2", "Publisher", "\u0007+after a control"], ["X-2", "Location", "＋full"], ["X-2", "Series", "－full"], ["X-2", "Call number", "＠full"],
      ["X-3", "Publisher", "１２３"], ["X-1", "Author", "\t=tab and formula"], ["1/26", "Volume", "007"], ["  1/26", "ISBN", "9783551551672"]]) {
      assert.equal(cell(number, header), `\t${value}`, `${number} ${header}`);
    }
    for (const [number, header, value] of [["007", "Author", "'=Zitat"], ["X-1", "Title", "\tStarts with a tab"], ["X-1", "ISBN", "keine"], ["X-3", "Author", "\tplain tab"], ["  1/26", "Year", "0"], ["  1/26", "Recommended from (age)", "0"], ["T-0", "Year", "2001"], ["T-0", "Recommended from (age)", "12"]]) {
      assert.equal(cell(number, header), value, `${number} ${header}`);
    }
    assert.equal(cell("  1/26", "Title"), "  Padded title  ");
  } finally { close(); }
});

test("text a spreadsheet would take for a date, a number or a truth value is protected and comes back exactly", () => {
  const rewritten = [
    "(1984)", ",5", "€ 5", "$ 3.50", "'99", "“2001”",
    "November 1918", "August 1914", "Mai 2026", "mai 3", "  MÄRZ 1848", "Maerz/5", "Mär. 4", "Mrz-2", "Jänner 7", "Sept 1", "Dez. 24", "Okt5", "DEC/3", "May 1968", "Oct – 5", "jan.,2",
    "WAHR", "falsch", "True", "FALSE", " wahr ",
    // Already beginning with a tab: a second one protects them.
    "\t(1984)", "\tNovember 1918", "\tWAHR", "\t\t€ 5"
  ];
  const ordinary = ["Die Verwandlung", "Anno 1984", "Mai", "November", "Mark 2", "Decade 5", "Maibaum 3", "Wahrheit", "True Grit", "falsch verbunden", "Der 1. Mai", "\tMai", "\tWahrheit", "\ttrue story"];
  const source = library(), target = emptyLibrary();
  try {
    source.library.deleteCatalog(source.bookId);
    for (const title of [...rewritten, ...ordinary]) source.library.saveCatalog({ ...item, title });
    const file = source.library.exportCsv(false, "de");
    const cells = exportedRows(file).slice(1).map(row => row[1]);
    assert.deepEqual(cells.sort(), [...rewritten.map(title => `\t${title}`), ...ordinary].sort());
    const titles = rules => rules.listCatalog().map(entry => entry.title).sort();
    assert.equal(target.library.importCsv(file).success_count, rewritten.length + ordinary.length);
    assert.deepEqual(titles(target.library), [...rewritten, ...ordinary].sort());
    for (const entry of target.library.listCatalog()) target.library.saveCatalog({ ...entry, title: "Changed" });
    assert.equal(target.library.importCsv(file, "update").updated_count, rewritten.length + ordinary.length);
    assert.deepEqual(titles(target.library), [...rewritten, ...ordinary].sort());
  } finally { source.close(); target.close(); }
});

test("an export imports exactly into an empty library and in update mode, in both languages", () => {
  const source = awkwardLibrary();
  try {
    const expected = valuesOf(source.library);
    for (const entry of awkward) assert.deepEqual(expected[entry.catalog_id], Object.fromEntries(awkwardFields.map(key => [key, entry[key]])), "the source holds what was meant");
    for (const language of ["de", "en"]) {
      const file = source.library.exportCsv(false, language);
      const { library: rules, close } = emptyLibrary();
      try {
        const preview = rules.previewCsv(file);
        assert.deepEqual([preview.error_rows, preview.rows.filter(row => row.duplicate).length], [0, 0], language);
        assert.deepEqual(rules.importCsv(file, "skip", "Fallback"), { success_count: awkward.length, skipped_count: 0, updated_count: 0, error_count: 0, errors: [] });
        assert.deepEqual(valuesOf(rules), expected, `${language}: new copies`);
        // Change every detail, then let the update bring it back.
        for (const entry of rules.listCatalog()) rules.saveCatalog({ ...entry, title: "Changed", author: "Changed", isbn: "Changed", publisher: "Changed", year: "1111", description: "Changed", genre: "Changed", language: "Changed", location: "Changed", type: "other", call_number: "Changed", min_age: "99", series: "Changed", series_volume: "Changed" });
        assert.equal(rules.importCsv(file, "update").updated_count, awkward.length);
        const updated = valuesOf(rules);
        for (const [number, values] of Object.entries(expected)) {
          for (const key of awkwardFields) {
            // Nothing in an empty or blank cell replaces a stored value.
            const given = key === "type" || String(values[key]).trim() !== "";
            if (given) assert.equal(updated[number][key], values[key], `${language}: ${number} ${key}`);
            else assert.notEqual(updated[number][key], values[key], `${language}: ${number} ${key} stays`);
          }
        }
      } finally { close(); }
    }
    // Over the unchanged source, an update changes nothing at all.
    assert.equal(source.library.importCsv(source.library.exportCsv(false, "de"), "update").updated_count, awkward.length);
    assert.deepEqual(valuesOf(source.library), expected);
  } finally { source.close(); }
});

test("whitespace-only text is stored as exported in a new copy and replaces nothing in an update", () => {
  const source = awkwardLibrary();
  const target = emptyLibrary();
  try {
    const file = source.library.exportCsv(false, "en");
    target.library.importCsv(file);
    assert.equal(valuesOf(target.library)["X-1"].description, "   ");
    const entry = target.library.listCatalog().find(found => found.catalog_id === "X-1");
    target.library.saveCatalog({ ...entry, description: "Kept" });
    target.library.importCsv(file, "update");
    assert.equal(valuesOf(target.library)["X-1"].description, "Kept");
  } finally { source.close(); target.close(); }
});

test("the same column names without the format column are read as before", () => {
  const { library: rules, close } = library();
  try {
    const quoted = cells => cells.map(cell => `"${cell}"`).join(";");
    rules.importCsv(Buffer.from(`\uFEFF${quoted(csvHeaders.German)}\r\n${quoted(csvCells.map((cell, index) => index === 5 ? "keine" : `  ${cell}  `))}\r\n`));
    assert.deepEqual(fieldsOf(entryOf(rules, "N-1")), csvStored.map((value, index) => index === 5 ? "" : value));
    rules.importCsv(Buffer.from(`"Titel";"Inventarnr."\r\n"\t=x";"\t2/26"\r\n`));
    assert.equal(entryOf(rules, "2/26").title, "=x");
    // Only the exact header names the format.
    for (const [index, marker] of [" MiniBiblio-CSV 1", "minibiblio-csv 1", "MiniBiblio-CSV 2"].entries()) {
      const number = `M-${index}`;
      rules.importCsv(Buffer.from(`"Titel";"Inventarnr.";"ISBN";"${marker}"\r\n"  Spaced  ";"${number}";"keine";""\r\n`));
      assert.deepEqual([entryOf(rules, number).title, entryOf(rules, number).isbn], ["Spaced", ""], marker);
    }
  } finally { close(); }
});

test("an export edited below the header keeps the format's rules, and blank required values spare the other rows", () => {
  const { library: rules, close } = emptyLibrary();
  try {
    const row = (title, number, language = "German", year = "") => `"${title}";"${number}";"${language}";"${year}";""`;
    const file = Buffer.from(`\uFEFF"Title";"Inventory number";"Language";"Year";"MiniBiblio-CSV 1"\r\n${[row("   ", "E-1"), row("Title", "  "), row(" Edge ", " E-3 ", "   ", " 1999 "), row("Good", "E-4", "")].join("\r\n")}\r\n`);
    assert.deepEqual(rules.previewCsv(file).rows.map(entry => entry.errors), [["Title is required"], ["Inventory number is required"], [], []]);
    assert.deepEqual(rules.importCsv(file, "skip", "Fallback"), { success_count: 2, skipped_count: 0, updated_count: 0, error_count: 2, errors: [{ row_number: 1, error: "Title is required" }, { row_number: 2, error: "Inventory number is required" }] });
    assert.deepEqual(["title", "language", "year"].map(key => entryOf(rules, " E-3 ")[key]), [" Edge ", "Fallback", "1999"]);
    assert.equal(entryOf(rules, "E-4").language, "Fallback");
  } finally { close(); }
});

/** An open library without any record. */
function emptyLibrary() {
  const path = nextPath();
  return { path, ...openLibrary(path) };
}

test("importing an export of a lent copy and one with a cover creates available copies without loan or cover", () => {
  const source = library(), target = emptyLibrary();
  try {
    source.library.saveCatalog({ ...item, id: source.bookId, cover: { source: "file", image: Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]).toString("base64") } });
    const lent = source.library.saveCatalog({ ...item, title: "Lent" });
    source.library.checkout(lent, source.patronId, { dueDays: 7, notes: "" });
    assert.equal(target.library.importCsv(source.library.exportCsv(false, "de")).success_count, 2);
    assert.deepEqual(target.library.listBooks().map(book => [book.status, book.history.length, book.cover, book.retirement]), [["available", 0, undefined, undefined], ["available", 0, undefined, undefined]]);
  } finally { source.close(); target.close(); }
});

test("a cover goes with its deleted medium and with a legacy import", () => {
  const { path, library: rules, close, bookId } = coveredLibrary();
  try {
    rules.deleteCatalog(bookId);
    assert.deepEqual(covers(path).map(cover => cover.source).sort(), ["dnb", "file"]);
    rules.replaceLegacy({ data: { catalog_items: [], patrons: [], loans: [], app_settings: [] } });
    assert.deepEqual(covers(path), []);
    assert.deepEqual(rules.listCatalog(), []);
  } finally { close(); }
});

const jpeg = (size, fill = 0) => { const bytes = new Uint8Array(size).fill(fill); bytes.set([0xff, 0xd8, 0xff]); return bytes; };
const base64 = bytes => Buffer.from(bytes).toString("base64");

test("saving keeps, replaces or removes a cover and lists it without contents", () => {
  const { path, library: rules, close, bookId } = library();
  try {
    const stored = () => covers(path).map(row => [row.catalog_item_id, row.source, row.isbn, row.image && base64(row.image)]);
    const listed = () => [rules.listCatalog()[0].cover, rules.listBooks()[0].cover];
    const save = cover => rules.saveCatalog({ ...item, id: bookId, ...(cover === undefined ? {} : { cover }) });
    assert.deepEqual(listed(), [undefined, undefined]);
    const first = base64(jpeg(1000, 1));
    save({ source: "openlibrary", image: first });
    assert.deepEqual(stored(), [[bookId, "openlibrary", null, first]]);
    const [info] = listed();
    assert.deepEqual(Object.keys(info), ["source", "version"]);
    assert.equal(info.source, "openlibrary");
    assert.deepEqual(listed(), [info, info]);
    rules.saveCatalog({ ...item, id: bookId, isbn: "9783551551672", title: "Renamed" });
    assert.deepEqual(stored(), [[bookId, "openlibrary", null, first]], "kept, also when the ISBN changes");
    const largest = base64(jpeg(1024 * 1024, 2));
    save({ source: "file", image: largest });
    assert.deepEqual(stored(), [[bookId, "file", null, largest]]);
    save({ source: "dnb", isbn: "9783551551672" });
    assert.deepEqual(stored(), [[bookId, "dnb", "9783551551672", null]]);
    save({ source: "dnb", isbn: "3-423-28238-X" });
    assert.deepEqual(stored(), [[bookId, "dnb", "9783423282383", null]], "the cover address takes only the 13-digit form");
    save(null);
    assert.deepEqual(stored(), []);
    assert.deepEqual(listed(), [undefined, undefined]);
    rules.saveCatalog({ ...item, title: "New with a cover", cover: { source: "file", image: first } });
    assert.equal(rules.listCatalog().find(entry => entry.title === "New with a cover").cover.source, "file");
    assert.equal(rules.listCatalog().find(entry => entry.id === bookId).cover, undefined, "each medium has its own cover");
  } finally { close(); }
});

test("a new record takes a cover of its own from another and saving names the record", () => {
  const { path, library: rules, close, bookId } = coveredLibrary();
  try {
    const source = id => covers(path).find(row => row.catalog_item_id === id);
    const contents = row => row && [row.source, row.isbn, row.image && base64(row.image)];
    const [stored, reference] = [bookId, rules.listCatalog().find(entry => entry.title === "National Library").id];
    const create = values => rules.saveCatalog({ ...item, ...values });
    for (const from of [stored, reference]) {
      const id = create({ title: "Another copy", coverFrom: from });
      assert.equal(rules.listCatalog().find(entry => entry.id === id).title, "Another copy", "the returned ID names the record");
      assert.deepEqual(contents(source(id)), contents(source(from)));
    }
    assert.deepEqual(contents(source(create({ coverFrom: reference }))), ["dnb", "9783551551672", null], "no picture of the National Library");

    assert.equal(source(create({ coverFrom: stored, cover: null })), undefined, "removed");
    const chosen = base64(jpeg(100, 3));
    assert.deepEqual(contents(source(create({ coverFrom: stored, cover: { source: "file", image: chosen } }))), ["file", null, chosen], "replaced");
    assert.equal(source(create({ coverFrom: "missing" })), undefined);
    assert.equal(source(create({})), undefined);

    const plain = create({ title: "Without a cover" });
    assert.equal(rules.saveCatalog({ ...item, id: plain, coverFrom: stored }), plain);
    assert.equal(source(plain), undefined, "editing ignores it");

    const copy = create({ coverFrom: stored }), before = contents(source(copy));
    rules.saveCatalog({ ...item, id: stored, cover: { source: "file", image: chosen } });
    assert.deepEqual(contents(source(copy)), before);
    rules.saveCatalog({ ...item, id: stored, cover: null });
    assert.deepEqual(contents(source(copy)), before);
  } finally { close(); }
});

test("an oversized or non-JPEG cover is refused and saves nothing", () => {
  const { path, library: rules, close, bookId } = library();
  try {
    rules.saveCatalog({ ...item, id: bookId, cover: { source: "file", image: base64(jpeg(10, 1)) } });
    const state = () => sql(path, db => ["parity_catalog_items", "parity_settings", "item_covers"].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()));
    const before = state();
    const refused = {
      oversized: { source: "file", image: base64(jpeg(1024 * 1024 + 1)) },
      png: { source: "file", image: base64(Uint8Array.of(0x89, 0x50, 0x4e, 0x47)) },
      empty: { source: "openlibrary", image: "" },
      "not base64": { source: "file", image: "/9j/ no" },
      missing: { source: "file" },
      "unknown source": { source: "google", image: base64(jpeg(10)) },
      "dnb without ISBN": { source: "dnb", image: base64(jpeg(10)) },
      "dnb with a word": { source: "dnb", isbn: "cover" }
    };
    for (const [name, cover] of Object.entries(refused)) {
      assert.throws(() => rules.saveCatalog({ ...item, id: bookId, title: "Changed", cover }), code("ERR_INPUT"), name);
      assert.throws(() => rules.saveCatalog({ ...item, title: "Not created", cover }), code("ERR_INPUT"), name);
    }
    assert.deepEqual(state(), before);
  } finally { close(); }
});

const offered = (rules, bookId) => rules.listBooks().find(book => book.id === bookId).undoReturn;
/** Refused: nothing offered, the code reported, and neither loans nor media changed. */
function assertRefused(path, rules, bookId, returnId, label) {
  const state = () => sql(path, db => [db.prepare("SELECT * FROM parity_loans ORDER BY rowid").all(), db.prepare("SELECT * FROM parity_catalog_items ORDER BY rowid").all()]);
  const before = state();
  assert.equal(offered(rules, bookId), undefined, `${label}: not offered`);
  assert.throws(() => rules.undoReturn(returnId), code("ERR_UNDO"), label);
  assert.deepEqual(state(), before, label);
}
/** A second item beside the one `library()` holds. */
function addItem(rules, title) {
  rules.saveCatalog({ ...item, title });
  return rules.listCatalog().find(entry => entry.title === title).id;
}

test("undo restores the returned loan and the medium exactly", () => {
  for (const imported of [false, true]) {
    for (const [checkoutNote, returnNote] of [["", ""], ["", "Back"], ["Out", ""], ["Out\nReturn note: earlier", "Back"]]) {
      const { path, library: rules, close, bookId, patronId } = library();
      try {
        const label = `${imported ? "imported overdue" : "normal"} ${JSON.stringify([checkoutNote, returnNote])}`;
        rules.checkout(bookId, patronId, { dueDays: 7, notes: checkoutNote });
        if (imported) sql(path, db => db.exec("UPDATE parity_loans SET status='overdue', due_date='2026-01-15T12:00:00.000Z'"));
        const [before] = loans(path);
        const returnId = rules.returnBook(bookId, returnNote);
        assert.ok(typeof returnId === "string" && returnId, label);
        assert.equal(offered(rules, bookId), returnId, label);
        rules.undoReturn(returnId);
        const [after] = loans(path);
        assert.deepEqual(unstamped(after), unstamped(before), label);
        const [book] = rules.listBooks();
        assert.deepEqual([book.status, book.patron, book.history.length, book.history[0].returnedAt, book.undoReturn], ["borrowed", "Fictional Patron", 1, null, undefined], label);
        assert.equal(rules.getReport({ type: "patron", patronId }).active_loans, 1, label);
        assert.throws(() => rules.undoReturn(returnId), code("ERR_UNDO"), `${label}: repeated`);
        assert.deepEqual(loans(path), [after], label);
      } finally { close(); }
    }
  }
});

test("an earlier return can be undone while a later one stays", () => {
  const { path, library: rules, close, bookId: a, patronId } = library();
  try {
    const b = addItem(rules, "Second item");
    rules.checkout(a, patronId);
    rules.checkout(b, patronId);
    const returnedA = rules.returnBook(a), returnedB = rules.returnBook(b);
    assert.notEqual(returnedA, returnedB);
    assert.equal(offered(rules, a), returnedA);
    assert.equal(offered(rules, b), returnedB);
    rules.undoReturn(returnedA);
    assert.deepEqual(loans(path).map(row => [row.catalog_item_id, row.status]), [[a, "active"], [b, "returned"]]);
    assert.equal(offered(rules, b), returnedB);
  } finally { close(); }
});

test("undo is refused after a new loan, whether open or returned", () => {
  const { path, library: rules, close, bookId, patronId } = library();
  try {
    rules.checkout(bookId, patronId);
    const first = rules.returnBook(bookId);
    rules.checkout(bookId, patronId);
    assertRefused(path, rules, bookId, first, "lent again");
    const second = rules.returnBook(bookId);
    assert.equal(offered(rules, bookId), second, "the newer return is offered");
    assert.throws(() => rules.undoReturn(first), code("ERR_UNDO"), "returned again");
    assert.deepEqual(loans(path).map(row => row.status), ["returned", "returned"]);
  } finally { close(); }
});

test("undo is refused while the medium or the borrower has changed, and works again once taken back", () => {
  const { path, library: rules, acquisitions, close, bookId, patronId } = library();
  try {
    rules.checkout(bookId, patronId, { dueDays: 7, notes: "Out" });
    const [open] = loans(path);
    const returnId = rules.returnBook(bookId, "Back");

    rules.saveCatalog({ ...item, id: bookId, status: "damaged" });
    assertRefused(path, rules, bookId, returnId, "damaged");
    rules.saveCatalog({ ...item, id: bookId });
    assert.equal(offered(rules, bookId), returnId, "available again");

    acquisitions.retire({ itemIds: [bookId], date: localDate(new Date()), reason: "lost", note: "" });
    assertRefused(path, rules, bookId, returnId, "retired");
    acquisitions.undoRetirement(bookId);
    assert.equal(offered(rules, bookId), returnId, "retirement undone");

    for (const status of ["inactive", "suspended"]) {
      rules.savePatron({ ...person, id: patronId, status });
      assertRefused(path, rules, bookId, returnId, `borrower ${status}`);
    }
    rules.savePatron({ ...person, id: patronId });
    assert.equal(offered(rules, bookId), returnId, "reactivated");

    rules.saveCatalog({ ...item, id: bookId, title: "Corrected title", location: "Shelf 2" });
    assert.equal(offered(rules, bookId), returnId, "description corrected");
    rules.undoReturn(returnId);
    assert.deepEqual(unstamped(loanRow(path, open.id)), unstamped(open));
    assert.equal(rules.listBooks()[0].title, "Corrected title");
  } finally { close(); }
});

test("undo is refused after a change to the loan row", () => {
  const { path, library: rules, close, bookId, patronId } = library();
  try {
    rules.checkout(bookId, patronId);
    const returnId = rules.returnBook(bookId);
    sql(path, db => db.exec("UPDATE parity_loans SET notes='Changed elsewhere', updated_at='2030-01-01T00:00:00.000Z'"));
    assertRefused(path, rules, bookId, returnId, "loan changed");
  } finally { close(); }
});

test("a refused return leaves no receipt", () => {
  const { library: rules, close, bookId, patronId } = library();
  try {
    rules.checkout(bookId, patronId);
    assert.throws(() => rules.returnBook(bookId, "x".repeat(10001)), code("ERR_INPUT"));
    assert.equal(offered(rules, bookId), undefined);
  } finally { close(); }
});

test("a legacy import drops the receipts and a new library has none", () => {
  const source = library();
  const { path, library: rules, bookId, patronId } = source;
  let returnId;
  try {
    rules.checkout(bookId, patronId);
    returnId = rules.returnBook(bookId);
    const rows = table => sql(path, db => db.prepare(`SELECT * FROM ${table}`).all()).map(row => ({ ...row }));
    const data = { catalog_items: rows("parity_catalog_items"), patrons: rows("parity_patrons"), loans: rows("parity_loans"), app_settings: rows("parity_settings") };
    assert.throws(() => rules.replaceLegacy({ data: { ...data, catalog_items: [...data.catalog_items, ...data.catalog_items] } }), code("ERR_DUPLICATE"));
    assert.equal(offered(rules, bookId), returnId, "a failed import keeps them");
    // The same rows again: only dropping the receipt stops the undo.
    rules.replaceLegacy({ data });
    assertRefused(path, rules, bookId, returnId, "imported");
    rules.checkout(bookId, patronId);
    returnId = rules.returnBook(bookId);
  } finally { source.close(); }
  const reopened = openLibrary(path);
  try { assertRefused(path, reopened.library, bookId, returnId, "reopened"); }
  finally { reopened.close(); }
});

/** Loans and media as stored. */
const stored = path => sql(path, db => [db.prepare("SELECT * FROM parity_loans ORDER BY rowid").all(), db.prepare("SELECT * FROM parity_catalog_items ORDER BY rowid").all()]);
const refusal = expected => error => { assert.deepEqual(error, expected); return true; };

test("several media are lent together with one due date and note", () => {
  const { path, library: rules, close, bookId: a, patronId } = library();
  try {
    const ids = [a, addItem(rules, "Second item"), addItem(rules, "Third item")];
    assert.equal(rules.checkoutMany(ids, patronId, { dueDays: 21, notes: "Together" }), undefined);
    const rows = loans(path);
    assert.deepEqual(rows.map(row => [row.catalog_item_id, row.patron_id, row.notes, days(row.checkout_date, row.due_date)]), ids.map(id => [id, patronId, "Together", 21]));
    assert.equal(new Set(rows.map(row => localDate(row.due_date))).size, 1);
    assert.deepEqual(rules.listBooks().map(book => book.status), ["borrowed", "borrowed", "borrowed"]);
  } finally { close(); }
});

test("lending several media is all or nothing and reports the first medium that cannot be lent", () => {
  const { path, library: rules, acquisitions, close, bookId: a, patronId } = library();
  try {
    const b = addItem(rules, "Second item"), c = addItem(rules, "Third item");
    const lent = addItem(rules, "Lent item"), damaged = addItem(rules, "Damaged item"), retired = addItem(rules, "Retired item");
    rules.checkout(lent, patronId);
    rules.saveCatalog({ ...item, title: "Damaged item", id: damaged, status: "damaged" });
    acquisitions.retire({ itemIds: [retired], date: localDate(new Date()), reason: "lost", note: "" });
    const options = { dueDays: 14, notes: "" };
    const before = stored(path);
    for (const [itemId, expected] of [[lent, "ERR_UNAVAILABLE"], [damaged, "ERR_UNAVAILABLE"], [retired, "ERR_RETIRED"], ["missing", "ERR_UNAVAILABLE"]]) {
      for (const ids of [[itemId, a, b], [a, itemId, b], [a, b, itemId]]) {
        assert.deepEqual(rules.checkoutMany(ids, patronId, options), { itemId, code: expected }, `${expected} at ${ids.indexOf(itemId)}`);
        assert.deepEqual(stored(path), before, `${expected} at ${ids.indexOf(itemId)}`);
      }
    }
    assert.deepEqual(rules.checkoutMany([a, retired, b, lent], patronId, options), { itemId: retired, code: "ERR_RETIRED" }, "the first of two");
    assert.deepEqual(rules.checkoutMany([a, lent, b, retired], patronId, options), { itemId: lent, code: "ERR_UNAVAILABLE" }, "the first of two");

    const thrown = (expected, ids, person = patronId, loan = options) => {
      assert.throws(() => rules.checkoutMany(ids, person, loan), code(expected));
      assert.deepEqual(stored(path), before, expected);
    };
    thrown("ERR_INPUT", []);
    thrown("ERR_INPUT", [a, b, a]);
    thrown("ERR_INPUT", Array.from({ length: 501 }, (_, n) => `id-${n}`));
    thrown("ERR_INPUT", a);
    thrown("ERR_PATRON", [a, b], "missing");
    for (const dueDays of [0, 1.5, 366]) thrown("ERR_PERIOD", [a, b], patronId, { dueDays, notes: "" });
    thrown("ERR_INPUT", [a, b], patronId, { dueDays: 14, notes: "x".repeat(10001) });
    rules.savePatron({ ...person, id: patronId, status: "inactive" });
    thrown("ERR_PATRON", [c, a, b]);
  } finally { close(); }
});

test("a patron's loans carry item ids and derived status, also beside a namesake", () => {
  const { path, library: rules, close, bookId: open, patronId } = library();
  try {
    rules.savePatron(person);
    const namesake = rules.listPatrons().find(entry => entry.id !== patronId).id;
    const late = addItem(rules, "Late item"), returned = addItem(rules, "Returned item"), lost = addItem(rules, "Lost item"), other = addItem(rules, "Namesake item");
    for (const id of [open, late, returned, lost]) rules.checkout(id, patronId);
    rules.checkout(other, namesake);
    rules.returnBook(returned);
    sql(path, db => {
      db.prepare("UPDATE parity_loans SET due_date='2026-01-15T12:00:00.000Z' WHERE catalog_item_id=?").run(late);
      db.prepare("UPDATE parity_loans SET status='lost' WHERE catalog_item_id=?").run(lost);
    });
    const before = loans(path);
    const result = rules.listPatronLoans(patronId);
    assert.deepEqual(Object.fromEntries(result.map(loan => [loan.itemId, loan.status])), { [open]: "active", [late]: "overdue", [returned]: "returned", [lost]: "lost" });
    assert.equal(result.length, 4);
    const row = result.find(loan => loan.itemId === returned), record = before.find(loan => loan.catalog_item_id === returned);
    assert.deepEqual([row.title, row.checkout_date, row.due_date, row.return_date], ["Returned item", record.checkout_date, record.due_date, record.return_date]);
    assert.deepEqual(rules.listPatronLoans(namesake).map(loan => loan.itemId), [other]);
    assert.deepEqual(loans(path), before);
    assert.throws(() => rules.listPatronLoans("missing"), code("ERR_NOT_FOUND"));
    assert.ok(rules.getReport({ type: "patron", patronId }).loans.every(loan => !("itemId" in loan)), "the report keeps its shape");
  } finally { close(); }
});

test("borrowers are the active patrons with their membership numbers, ordered by name", () => {
  const { library: rules, close, patronId } = library();
  try {
    for (const [first_name, last_name, status] of [["Berta", "Zeta", "active"], ["Fictional", "Patron", "active"], ["Anna", "Alpha", "active"], ["Ina", "Inactive", "inactive"], ["Sus", "Pended", "suspended"]]) {
      rules.savePatron({ ...person, first_name, last_name, status });
    }
    const numbers = new Map(rules.listPatrons().map(entry => [entry.id, entry.membership_id]));
    const borrowers = rules.listBorrowers();
    assert.deepEqual(borrowers.map(entry => entry.name), ["Anna Alpha", "Berta Zeta", "Fictional Patron", "Fictional Patron"]);
    for (const entry of borrowers) assert.equal(entry.membershipId, numbers.get(entry.id));
    const [first, second] = borrowers.slice(2);
    assert.ok(first.membershipId < second.membershipId, "namesakes by number");
    assert.ok([first.id, second.id].includes(patronId));
  } finally { close(); }
});

test("inventory numbers of the form number/year sort by year, then number, before all others", () => {
  const today = new Date(2026, 5, 15);
  const sorted = list => [...list].sort((a, b) => compareInventoryNumbers(a, b, today));
  assert.deepEqual(sorted(["MB-10", "1/2010", "    3/9", "1/200", "2/09", "MB-2", "1/98", "1/9"]),
    ["1/98", "1/9", "2/09", "    3/9", "1/2010", "1/200", "MB-2", "MB-10"]);
  assert.deepEqual(sorted(["10 / 26", "2/26", "11/25"]), ["11/25", "2/26", "10 / 26"]);
  // The current two-digit year belongs to this century, the next one to the last.
  assert.deepEqual(sorted(["1/26", "1/27", "1/2000"]), ["1/27", "1/2000", "1/26"]);
  assert.ok(compareInventoryNumbers("1/27", "1/26", new Date(2027, 0, 1)) > 0);
  // Texts the collator takes for equal still have one order, and mixed forms order consistently.
  const ordered = sorted(["1/26", "01/26", " 1/26", "1/2026", "MB-1", "MB-01", "1/200", "9", "09"]);
  assert.deepEqual(sorted([...ordered].reverse()), ordered);
  for (let first = 0; first < ordered.length; first++) {
    for (let second = first + 1; second < ordered.length; second++) {
      assert.ok(compareInventoryNumbers(ordered[first], ordered[second], today) < 0, `${ordered[first]} before ${ordered[second]}`);
      assert.ok(compareInventoryNumbers(ordered[second], ordered[first], today) > 0, `${ordered[second]} after ${ordered[first]}`);
    }
  }
});

test("a medium carries the time its record was created as the date it was added", () => {
  const before = new Date().toISOString();
  const { path, library: rules, close, bookId } = library();
  const added = id => rules.listBooks().find(book => book.id === id).addedAt;
  try {
    const created = added(bookId);
    assert.ok(created >= before && created <= new Date().toISOString());
    // An old creation date shows that later changes keep it.
    sql(path, db => db.prepare("UPDATE parity_catalog_items SET created_at='2020-05-01T10:00:00Z' WHERE id=?").run(bookId));
    rules.saveCatalog({ ...item, id: bookId, title: "Renamed" });
    assert.equal(added(bookId), "2020-05-01T10:00:00Z", "edit");
    const number = rules.listCatalog()[0].catalog_id;
    const imported = new Date().toISOString();
    assert.equal(rules.importCsv(Buffer.from(`title,catalog_id\nUpdated,${number}\n`), "update").updated_count, 1);
    assert.equal(rules.importCsv(Buffer.from("title,catalog_id\nInserted,C-9\n")).success_count, 1);
    assert.equal(added(bookId), "2020-05-01T10:00:00Z", "CSV update");
    assert.ok(rules.listBooks().find(book => book.catalogId === "C-9").addedAt >= imported, "CSV insert");
    assert.ok(!unusedMedia(rules.listBooks(), 1, new Date()).some(book => book.catalogId === "C-9"), "a CSV insert is not unused");
    const stamp = "2019-03-04T05:06:07+01:00", id = "11111111-1111-4111-8111-111111111111";
    const patron = "22222222-2222-4222-8222-222222222222", lentAt = "2022-06-15T12:00:00Z";
    rules.replaceLegacy({ data: {
      catalog_items: [{ id, catalog_id: "1/19", type: "book", title: "Old", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "German", location: null, status: "available", created_at: stamp, updated_at: stamp }],
      patrons: [{ id: patron, membership_id: "LIB-22", first_name: "Fictional", last_name: "Patron", email: null, phone: null, address: null, birthdate: null, status: "active", created_at: stamp, updated_at: stamp }],
      loans: [{ id: "33333333-3333-4333-8333-333333333333", loan_id: "L-1", catalog_item_id: id, patron_id: patron, checkout_date: lentAt, due_date: "2022-06-29T12:00:00Z", return_date: "2022-06-20T12:00:00Z", status: "returned", notes: null, created_at: lentAt, updated_at: lentAt }],
      app_settings: []
    } });
    assert.equal(added(id), stamp, "legacy import");
    const [listed] = unusedMedia(rules.listBooks(), 3, new Date(2026, 11, 26, 12));
    assert.deepEqual([listed?.id, calendarDay(listed?.addedAt), lastLoanDate(listed)], [id, localDate(stamp), localDate(lentAt)], "eligible with both exported dates");
  } finally { close(); }
});

/** A copy as the media list holds it, added long ago and never lent unless said otherwise. */
const copy = (title, change = {}) => ({ id: title, catalogId: title, title, status: "available", addedAt: local(2020, 1, 1).toISOString(), history: [], ...change });
const lentOn = (...days) => days.map(([year, month, day]) => ({ checkoutAt: local(year, month, day).toISOString(), returnedAt: local(2026, 12, 1).toISOString() }));
const titles = books => books.map(book => book.title);
/** Made inside each test: the zone checks above can leave another zone in effect. */
const reviewDay = () => local(2026, 12, 26);

test("only copies neither added nor lent within the period are listed", () => {
  assert.equal(reviewBoundary(3, reviewDay()), "2023-12-26");
  const books = [
    copy("never lent"),
    copy("lent the day before", { history: lentOn([2023, 12, 25]) }),
    copy("lent on the first day", { history: lentOn([2023, 12, 26]) }),
    copy("added the day before", { addedAt: local(2023, 12, 25, 23, 59).toISOString() }),
    copy("added on the first day", { addedAt: local(2023, 12, 26, 0, 0).toISOString() }),
    // Returned this month, but the loan itself began before the period.
    copy("returned lately", { history: lentOn([2022, 5, 1]) }),
    copy("lent again", { history: lentOn([2024, 1, 1], [2021, 1, 1]) }),
    copy("retired", { retirement: { date: "2025-01-01", reason: "lost", note: "", locked: false } }),
    copy("on loan", { patron: "Anna Beispiel", status: "borrowed" }),
    copy("borrowed without a loan", { status: "borrowed" }),
    copy("damaged", { status: "damaged" }),
    copy("lost", { status: "lost" }),
    copy("without a date", { addedAt: undefined })
  ];
  assert.deepEqual(titles(unusedMedia(books, 3, reviewDay())).sort(), ["added the day before", "damaged", "lent the day before", "lost", "never lent", "returned lately"]);
  assert.deepEqual(titles(unusedMedia(books, 5, reviewDay())).sort(), ["damaged", "lost", "never lent"]);
});

test("the period begins on a local calendar date, on 1 March for a missing 29 February", () => {
  const leapDay = local(2028, 2, 29);
  assert.equal(reviewBoundary(1, leapDay), "2027-03-01");
  assert.deepEqual(titles(unusedMedia([copy("28 February", { history: lentOn([2027, 2, 28]) }), copy("1 March", { history: lentOn([2027, 3, 1]) })], 1, leapDay)), ["28 February"]);
  // An ordinary day keeps its month and day, also in a year without 29 February.
  assert.equal(reviewBoundary(1, local(2028, 7, 15)), "2027-07-15");
  assert.equal(reviewBoundary(1, local(2028, 3, 1)), "2027-03-01");
  inTimeZones(() => {
    // The later moment has the earlier text.
    const history = [{ checkoutAt: "2023-12-26T00:30:00+14:00" }, { checkoutAt: "2023-12-25T20:00:00-10:00" }];
    assert.equal(lastLoanDate(copy("offsets", { history })), "2023-12-26");
    assert.deepEqual(unusedMedia([copy("offsets", { history })], 3, reviewDay()), []);
  }, ["Europe/Berlin"]);
});

test("the longest unused copy comes first, then by title and inventory number", () => {
  const books = [
    copy("lent four years ago", { addedAt: local(2018, 1, 1).toISOString(), history: lentOn([2022, 6, 1]) }),
    copy("lent five years ago", { history: lentOn([2021, 6, 1]) }),
    copy("B", { catalogId: "1/20" }),
    copy("A", { catalogId: "10/26" }),
    copy("A", { catalogId: "2/26" }),
    copy("A", { catalogId: "10/25" }),
    copy("added six years ago", { addedAt: local(2020, 1, 1).toISOString() })
  ];
  assert.deepEqual(unusedMedia(books, 3, reviewDay()).map(book => [book.title, book.catalogId]), [
    ["A", "10/25"], ["A", "2/26"], ["A", "10/26"], ["added six years ago", "added six years ago"], ["B", "1/20"],
    ["lent five years ago", "lent five years ago"], ["lent four years ago", "lent four years ago"]
  ]);
});

test("a stored date without a time is that calendar day, a moment its local day", () => inTimeZones(() => {
  // 9 March 2025 is the day the clocks change in New York.
  assert.equal(calendarDay("2025-03-09"), "2025-03-09");
  assert.equal(calendarDay(local(2025, 3, 9, 0, 0).toISOString()), "2025-03-09");
  assert.equal(calendarDay(local(2025, 3, 8, 23, 59).toISOString()), "2025-03-08");
  const lent = checkoutAt => copy(checkoutAt, { history: [{ checkoutAt }] });
  const books = ["2025-03-09", "2025-03-08", local(2025, 3, 9, 0, 0).toISOString(), local(2025, 3, 8, 23, 59).toISOString()].map(lent);
  assert.deepEqual(titles(unusedMedia(books, 3, local(2028, 3, 9))).sort(), [books[1].title, books[3].title].sort());
  assert.deepEqual(titles(unusedMedia([copy("added on the day", { addedAt: "2025-03-09" }), copy("added before", { addedAt: "2025-03-08" })], 3, local(2028, 3, 9))), ["added before"]);
}));

test("a copy with a date that cannot be read is not listed", () => {
  const old = lentOn([2020, 6, 1])[0];
  for (const value of ["", "unknown", "2020-13-45"]) assert.equal(calendarDay(value), undefined, value);
  const books = [
    copy("readable", { history: [old] }),
    copy("added unreadable", { addedAt: "unknown" }),
    copy("only loan unreadable", { history: [{ checkoutAt: "unknown" }] }),
    copy("one loan unreadable", { history: [old, { checkoutAt: "" }] })
  ];
  assert.deepEqual(titles(unusedMedia(books, 3, reviewDay())), ["readable"]);
});

/** A library of copies with every detail an edit must leave alone or may change. */
function shelf() {
  const opened = library();
  const save = details => opened.library.saveCatalog({ ...item, ...details });
  const ids = [
    save({ title: "One", genre: "Krimis", location: "Regal 1", min_age: "0", series: "Alt", series_volume: "1", type: "book", author: "A", isbn: "9783423282383" }),
    save({ title: "Two", genre: "", location: "", min_age: "", series: "", type: "dvd" }),
    save({ title: "Three", genre: "krimi", location: "Regal 2", min_age: "12", series: "Alt", series_volume: "3", type: "cd", status: "damaged" })
  ];
  opened.library.deleteCatalog(opened.bookId);
  // Long ago, so that any write shows.
  sql(opened.path, db => db.prepare("UPDATE parity_catalog_items SET updated_at='2020-01-01T00:00:00.000Z'").run());
  return { ...opened, ids };
}
const columns = { category: "genre", location: "location", minAge: "min_age", series: "series", type: "type" };
const comparable = value => value === null || value === "" ? null : String(value);
const rows = path => sql(path, db => db.prepare("SELECT * FROM parity_catalog_items ORDER BY rowid").all());
const everything = path => sql(path, db => Object.fromEntries(["parity_catalog_items", "parity_loans", "acq_retirements", "item_covers", "acq_donations", "parity_settings"].map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])));
/** The reviewed values of `changes` as the library holds them now. */
const reviewed = (path, ids, changes) => ids.map(id => {
  const row = rows(path).find(entry => entry.id === id);
  return { id, before: Object.fromEntries(Object.keys(changes).map(field => [field, row ? comparable(row[columns[field]]) : null])) };
});
const edit = (opened, changes, ids = opened.ids) => opened.library.editMany(reviewed(opened.path, ids, changes), changes);

test("editing several media sets and clears each field and nothing else", () => {
  for (const [field, value, expected] of [
    ["category", " Krimi ", "Krimi"], ["location", "Keller", "Keller"], ["minAge", "07", 7], ["series", "Neu", "Neu"], ["type", "magazine", "magazine"],
    ["category", null, null], ["location", null, null], ["minAge", null, null], ["series", null, null]
  ]) {
    const opened = shelf(), before = rows(opened.path);
    const changed = edit(opened, { [field]: value });
    const after = rows(opened.path), column = columns[field];
    assert.equal(changed, before.filter(row => comparable(row[column]) !== comparable(expected)).length, `${field} ${value}`);
    for (const [index, row] of after.entries()) {
      assert.equal(comparable(row[column]), comparable(expected), `${field} ${value}`);
      const wrote = comparable(before[index][column]) !== comparable(expected);
      assert.equal(row.updated_at !== before[index].updated_at, wrote, `${field} ${value}: only changed copies are written`);
      assert.deepEqual({ ...row, [column]: 0, updated_at: 0 }, { ...before[index], [column]: 0, updated_at: 0 }, `${field} ${value}: nothing else changes`);
    }
  }
});

test("several fields change together and the others stay", () => {
  const opened = shelf(), before = rows(opened.path);
  assert.equal(edit(opened, { location: "Regal 9", minAge: "6" }), 3);
  assert.deepEqual(rows(opened.path).map(row => [row.location, row.min_age, row.genre, row.series, row.series_volume, row.type]),
    before.map(row => ["Regal 9", 6, row.genre, row.series, row.series_volume, row.type]));
});

test("no value and empty text are one, age zero is a value and stored spaces count", () => {
  const opened = shelf();
  sql(opened.path, db => {
    db.prepare("UPDATE parity_catalog_items SET genre='' WHERE title='One'").run();
    db.prepare("UPDATE parity_catalog_items SET genre=NULL WHERE title='Two'").run();
    db.prepare("UPDATE parity_catalog_items SET genre=' Krimi' WHERE title='Three'").run();
  });
  const unchanged = rows(opened.path);
  assert.equal(edit(opened, { category: null }, opened.ids.slice(0, 2)), 0, "empty and null are no value already");
  assert.deepEqual(rows(opened.path), unchanged);
  assert.equal(edit(opened, { category: "Krimi" }, [opened.ids[2]]), 1, "a stored space counts");
  assert.equal(rows(opened.path)[2].genre, "Krimi");
  assert.equal(edit(opened, { category: "KRIMI" }, [opened.ids[2]]), 1, "capitals count");
  // Age 0, none and "0".
  const ages = () => rows(opened.path).map(row => row.min_age);
  assert.deepEqual(ages(), [0, null, 12]);
  const first = rows(opened.path)[0];
  assert.equal(edit(opened, { minAge: "00" }, [opened.ids[0]]), 0);
  assert.equal(edit(opened, { minAge: "0" }, [opened.ids[0]]), 0);
  assert.equal(rows(opened.path)[0].updated_at, first.updated_at, "a copy that has the value is not written");
  assert.equal(edit(opened, { minAge: "0" }), 2, "no age differs from age 0");
  assert.deepEqual(ages(), [0, 0, 0]);
  assert.equal(edit(opened, { minAge: null }), 3);
  assert.deepEqual(ages(), [null, null, null]);
});

test("a copy on loan is edited and keeps loan, due date and status, and a return can still be undone", () => {
  const opened = shelf(), { library: rules, ids, patronId } = opened;
  rules.checkout(ids[0], patronId);
  rules.checkout(ids[1], patronId);
  const undo = rules.returnBook(ids[1]);
  const before = loans(opened.path);
  assert.equal(edit(opened, { location: "Regal 9", category: "Neu" }), 3);
  assert.deepEqual(loans(opened.path), before);
  assert.deepEqual(rows(opened.path).map(row => [row.status, row.location]), [["borrowed", "Regal 9"], ["available", "Regal 9"], ["damaged", "Regal 9"]]);
  rules.undoReturn(undo);
  assert.equal(rows(opened.path)[1].status, "borrowed");
});

test("editing leaves covers, origins and retirements alone", () => {
  const opened = shelf(), { library: rules, acquisitions, ids } = opened;
  rules.saveCatalog({ ...rules.listCatalog().find(entry => entry.id === ids[0]), cover: { source: "dnb", isbn: "9783423282383" } });
  acquisitions.addDonations({ date: "2024-01-02", donor: "Fictional", items: [{ itemId: ids[0] }] });
  const before = everything(opened.path);
  edit(opened, { category: "Neu" });
  const after = everything(opened.path);
  for (const table of Object.keys(before).filter(name => name !== "parity_catalog_items")) assert.deepEqual(after[table], before[table], table);
});

test("more than 500 copies are edited in one step", () => {
  const opened = library();
  const ids = [opened.bookId, ...Array.from({ length: 600 }, () => opened.library.saveCatalog(item))];
  assert.equal(edit(opened, { location: "Keller" }, ids), 601);
  assert.ok(rows(opened.path).every(row => row.location === "Keller"));
});

test("an edit of several media changes all of them or none", () => {
  const opened = shelf(), { library: rules, acquisitions, ids, path } = opened;
  const retired = rules.saveCatalog({ ...item, title: "Gone", location: "Regal 1" });
  acquisitions.retire({ itemIds: [retired], date: "2024-01-02", reason: "worn_out", note: "" });
  const before = everything(path);
  const refused = (expected, items, changes, message) => {
    assert.throws(() => rules.editMany(items, changes), code(expected), message);
    assert.deepEqual(everything(path), before, message);
  };
  const change = { location: "Keller" };
  const good = reviewed(path, ids, change);
  for (const position of [0, 1, 3]) {
    const at = entry => good.toSpliced(position, 0, entry);
    refused("ERR_NOT_FOUND", at({ id: "missing", before: { location: null } }), change, `missing at ${position}`);
    refused("ERR_RETIRED", at({ id: retired, before: { location: "Regal 1" } }), change, `retired at ${position}`);
  }
  for (const position of [0, 1, 2]) {
    refused("ERR_CHANGED", good.with(position, { id: ids[position], before: { location: "Old" } }), change, `stale at ${position}`);
    // Also where the copy would not be written.
    const same = { location: "Regal 2" };
    refused("ERR_CHANGED", reviewed(path, ids, same).with(2, { id: ids[2], before: { location: "Old" } }), same, "stale copy that would not change");
  }
  refused("ERR_INPUT", [...good, good[0]], change, "duplicate id");
  refused("ERR_INPUT", [], change, "empty list");
  refused("ERR_INPUT", ids.map(id => ({ id, before: {} })), {}, "empty change set");
  refused("ERR_INPUT", ids.map(id => ({ id, before: {} })), change, "before without the changed field");
  refused("ERR_INPUT", good.map(entry => ({ ...entry, before: { ...entry.before, series: null } })), change, "before with another field");
  refused("ERR_INPUT", good.map(entry => ({ id: entry.id, before: { series: null } })), change, "before for another field");
  refused("ERR_INPUT", good.map(entry => ({ id: entry.id })), change, "no before");
  refused("ERR_INPUT", good.with(2, { id: ids[2], before: { location: 2 } }), change, "before of a wrong type");
  refused("ERR_INPUT", good.with(2, { id: 5, before: { location: null } }), change, "id of a wrong type");
  for (const changes of [{ type: null }, { type: "film" }, { minAge: "100" }, { minAge: "-1" }, { minAge: "1.5" }, { minAge: "1e1" }, { minAge: 5 }, { category: "" }, { category: "   " }, { category: "x".repeat(101) },
    { location: "x".repeat(101) }, { series: "x".repeat(256) }, { location: undefined }, { status: "lost" }, { title: "No" }, { location: "Keller", title: "No" }]) {
    refused("ERR_INPUT", reviewed(path, ids, Object.fromEntries(Object.keys(changes).filter(field => field in columns).map(field => [field, null]))), changes, JSON.stringify(changes));
  }
  refused("ERR_INPUT", good, null, "no changes");
  refused("ERR_INPUT", null, change, "no list");
  // A record that is damaged elsewhere stops the whole edit.
  sql(path, db => db.prepare("UPDATE parity_catalog_items SET year=123456 WHERE title='Three'").run());
  const damaged = everything(path);
  assert.throws(() => rules.editMany(good, change), code("ERR_INPUT"));
  assert.deepEqual(everything(path), damaged);
});
