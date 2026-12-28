import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Selecting and editing several media in a disposable profile with fictional data. Requires a current build.
const bundles = await mkdtemp(join(tmpdir(), "minibiblio-test-edit-several-build-"));
const bundled = join(bundles, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: bundled, bundle: true, platform: "node", format: "cjs" });
const { openLibrary } = createRequire(import.meta.url)(bundled);
/** The profile of the running application. */
let directory, path;

/** The one moment the renderer's clock shows, so that nothing depends on the day of the run. */
const NOW = new Date(2030, 5, 15, 12);
let app, page;
/** Starts over with a new, empty library. */
async function open() {
  await close();
  directory = await mkdtemp(join(tmpdir(), "minibiblio-test-edit-several-"));
  path = join(directory, "MiniBiblio.sqlite");
  // An existing empty library, so that the profile is not seeded with other media.
  openLibrary(path).close();
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(NOW);
  await page.locator(".search input").waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
}
async function close() {
  const running = app;
  app = undefined;
  if (running) await running.close();
}
/** Shows what was added over the bridge. */
async function reload() {
  await page.reload();
  await page.locator(".search input").waitFor();
}
/** A person to lend to, and copies with these titles already lent. */
const lend = titles => page.evaluate(async titles => {
  const { parity } = window.library;
  if (!(await window.library.listPatrons()).length) await parity.savePatron({ first_name: "Fiktiv", last_name: "Person", email: "", phone: "", address: "", birthdate: "", status: "active" });
  const [patron] = await window.library.listPatrons(), all = await window.library.listBooks();
  for (const title of titles) await window.library.checkout(all.find(entry => entry.title === title).id, patron.id);
}, titles);
const retire = titles => page.evaluate(async titles => {
  const all = await window.library.listBooks();
  await window.library.acquisitions.retire({ itemIds: all.filter(entry => titles.includes(entry.title)).map(entry => entry.id), date: "2020-01-02", reason: "worn_out", note: "" });
}, titles);

const words = {
  de: { bar: "Auswahl", retire: "Aussondern", clear: "Auswahl aufheben", search: "Medien suchen", view: "ansehen", other: "English", box: /^(.+) \(.+\) auswählen$/,
    onLoan: count => `${count} ausgeliehen – zum Aussondern abwählen`, selected: count => `${count} ausgewählt`, hidden: count => `${count} davon nicht angezeigt` },
  en: { bar: "Selection", retire: "Retire", clear: "Clear selection", search: "Search items", view: "view", other: "Deutsch", box: /^Select (.+) \(.+\)$/,
    onLoan: count => `${count} on loan – unselect to retire`, selected: count => `${count} selected`, hidden: count => `${count} of them not displayed` }
};
let w = words.de;
async function language(next) {
  if (w !== words[next]) await page.getByRole("button", { name: w.other, exact: true }).click();
  w = words[next];
}
const bar = () => page.getByRole("group", { name: w.bar, exact: true });
const button = name => bar().getByRole("button", { name, exact: true });
const status = () => bar().getByRole("status").innerText().then(text => text.replace(/\s+/g, " "));
const statusIs = async (...parts) => assert.equal(await status(), parts.join(" · "));
const box = title => page.locator("tbody tr").filter({ has: page.getByRole("button", { name: `${title} ${w.view}`, exact: true }) }).getByRole("checkbox");
const search = () => page.getByLabel(w.search);
async function tabTo(locator) {
  for (let step = 0; step < 120; step++) {
    if (await locator.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Not keyboard reachable: ${await locator.evaluate(element => element.outerHTML)}`);
}
async function press(locator, key = "Enter") { await tabTo(locator); await page.keyboard.press(key); }
const focusStart = () => page.locator("a.skip").focus();

const books = () => page.evaluate(() => window.library.listBooks());
const book = async title => (await books()).find(entry => entry.title === title);
/** Every stored row, to prove that nothing was written. */
function stored() {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return ["parity_catalog_items", "parity_loans", "acq_retirements", "item_covers"].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()); }
  finally { db.close(); }
}
/** Adds copies over the bridge; `copies` holds what differs from a plain book. */
const add = copies => page.evaluate(async copies => {
  const ids = [];
  for (const copy of copies) ids.push(await window.library.parity.saveCatalog({ title: "", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available", ...copy }));
  return ids;
}, copies);
const call = (items, changes) => page.evaluate(([items, changes]) => window.library.parity.editMany(items, changes), [items, changes]);
const rejected = async (items, changes, code, label) => {
  const before = stored();
  await assert.rejects(call(items, changes), error => new RegExp(`\\b${code}\\b`).test(error.message), label);
  assert.deepEqual(stored(), before, `${label}: nothing changed`);
};

/** The bridge takes the five fields, any number of copies, and nothing else. */
async function bridge() {
  const ids = await add(Array.from({ length: 502 }, (_, index) => ({ title: `Menge ${index + 1}` })));
  const items = ids.map(id => ({ id, before: { location: null } }));
  assert.equal(await call(items, { location: "Keller" }), 502);
  assert.equal((await books()).filter(entry => entry.location === "Keller").length, 502);
  const one = [{ id: ids[0], before: { location: "Keller" } }];
  for (const [field, value] of [["status", "lost"], ["title", "Anders"], ["genre", "Krimi"]]) {
    await rejected([{ id: ids[0], before: { [field]: null } }], { [field]: value }, "ERR_INPUT", field);
    await rejected(one, { location: "Dach", [field]: value }, "ERR_INPUT", `${field} beside a permitted field`);
  }
  await rejected([{ ...one[0], title: "Anders" }], { location: "Dach" }, "ERR_INPUT", "another key on a copy");
  await rejected([{ id: ids[0], before: { location: "Keller", title: "Anders" } }], { location: "Dach" }, "ERR_INPUT", "another key in before");
  await rejected([{ id: "", before: { location: "Keller" } }], { location: "Dach" }, "ERR_INPUT", "empty id");
  await rejected([ids[0]], { location: "Dach" }, "ERR_INPUT", "an id instead of a copy");
  await rejected("all", { location: "Dach" }, "ERR_INPUT", "no list");
  await rejected(one, null, "ERR_INPUT", "no changes");
  await rejected(one, [["location", "Dach"]], "ERR_INPUT", "changes as a list");
  await rejected([...one, ...one], { location: "Dach" }, "ERR_INPUT", "duplicate");
  await rejected([{ id: ids[0], before: { location: "Alt" } }], { location: "Dach" }, "ERR_CHANGED", "stale");
  await rejected([{ id: "missing", before: { location: null } }], { location: "Dach" }, "ERR_NOT_FOUND", "missing");
  const gone = (await add([{ title: "Weg" }]))[0];
  await page.evaluate(id => window.library.acquisitions.retire({ itemIds: [id], date: "2020-01-02", reason: "worn_out", note: "" }), gone);
  await rejected([...one, { id: gone, before: { location: null } }], { location: "Dach" }, "ERR_RETIRED", "retired");
  assert.equal(await page.evaluate(async () => { try { await window.library.parity.editMany([]); return ""; } catch (error) { return error.message; } }).then(message => /\bERR_INPUT\b/.test(message)), true, "missing argument");
}

/** Copies on loan can be selected but not retired; retired copies cannot be selected. */
async function loaned() {
  await open();
  await add([{ title: "Frei" }, { title: "Verliehen" }, { title: "Dritt" }, { title: "Weg" }]);
  await lend(["Verliehen"]);
  await retire(["Weg"]);
  await reload();
  for (const next of ["de", "en"]) {
    await language(next);
    await focusStart();
    await press(box("Frei"), "Space");
    await statusIs(w.selected(1));
    assert.equal(await button(w.retire).isEnabled(), true);
    await focusStart();
    await press(box("Verliehen"), "Space");
    assert.equal(await box("Verliehen").isChecked(), true);
    await statusIs(w.selected(2), w.onLoan(1));
    assert.equal(await button(w.retire).isDisabled(), true);
    // Not to be had by keyboard or pointer either.
    await button(w.retire).click({ force: true });
    assert.equal(await page.getByRole("dialog").count(), 0);
    await focusStart();
    await press(box("Verliehen"), "Space");
    await statusIs(w.selected(1));
    assert.equal(await button(w.retire).isEnabled(), true, "without the copy on loan the other can be retired");
    await focusStart();
    await press(button(w.clear));
  }
  await language("de");

  // A selected copy that is then lent stays selected.
  await box("Dritt").check();
  await page.getByRole("button", { name: "Dritt ansehen", exact: true }).click();
  await page.locator(".detail-head").getByRole("button", { name: "Medium ausleihen" }).click();
  await page.getByRole("combobox", { name: "Person" }).fill("Fik");
  await page.locator(".suggestion").first().click();
  await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".detail-head").getByRole("button", { name: "Aussondern" }).isDisabled(), true, "not from its record");
  await page.locator(".back").click();
  assert.equal(await box("Dritt").isChecked(), true);
  await statusIs(w.selected(1), w.onLoan(1));
  assert.equal(await button(w.retire).isDisabled(), true);

  // The library refuses it as well.
  const [free, onLoan] = [await book("Frei"), await book("Verliehen")];
  const before = stored();
  await assert.rejects(page.evaluate(itemIds => window.library.acquisitions.retire({ itemIds, date: "2020-01-02", reason: "worn_out", note: "" }), [free.id, onLoan.id]), /ERR_RETIRE_ON_LOAN/);
  assert.deepEqual(stored(), before);

  // Retired copies have no checkbox.
  await page.locator(".media-filters").getByRole("button", { name: "Ausgesondert", exact: true }).click();
  await page.getByRole("button", { name: "Weg ansehen", exact: true }).waitFor();
  assert.equal(await page.locator("tbody input[type=checkbox]").count(), 0);
  assert.equal(await bar().count(), 0);
}

try {
  await open();
  await bridge();
  await loaned();
  console.log("Editing several media passed");
  console.log("Disposable profile:", directory);
} finally { await close(); }
