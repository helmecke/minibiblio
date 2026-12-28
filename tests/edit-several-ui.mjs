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
  de: { selectAll: "Angezeigte auswählen", limit: "Höchstens 500 Medien auf einmal aussondern – Auswahl verkleinern", bar: "Auswahl", retire: "Aussondern", clear: "Auswahl aufheben", search: "Medien suchen", view: "ansehen", other: "English", box: /^(.+) \(.+\) auswählen$/,
    onLoan: count => `${count} ausgeliehen – zum Aussondern abwählen`, selected: count => `${count} ausgewählt`, hidden: count => `${count} davon nicht angezeigt` },
  en: { selectAll: "Select all shown", limit: "At most 500 media can be retired at once – select fewer", bar: "Selection", retire: "Retire", clear: "Clear selection", search: "Search items", view: "view", other: "Deutsch", box: /^Select (.+) \(.+\)$/,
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

/** Seeded over the bridge: that many copies with the same details, numbered from 1. */
const many = (count, title, details = {}) => add(Array.from({ length: count }, (_, index) => ({ title: `${title} ${index + 1}`, ...details })));
const shownTitles = () => page.locator("tbody tr .book-link strong").evaluateAll(cells => cells.map(cell => cell.textContent.replaceAll("\n", "")));
const checked = () => page.locator("tbody tr:has(input:checked) .book-link strong").evaluateAll(cells => cells.map(cell => cell.textContent.replaceAll("\n", "")));

/** "Select all shown" adds what search and filters leave, and keeps the rest. */
async function selectShown() {
  await open();
  await many(14, "Reihe", { genre: "Krimi" });
  await add([{ title: "Anderes", genre: "Roman" }, { title: "Drittes", genre: "Roman" }, { title: "Weg", genre: "Krimi" }]);
  await lend(["Reihe 3"]);
  await retire(["Weg"]);
  await reload();
  for (const next of ["de", "en"]) {
    await language(next);
    await focusStart();
    await press(box("Anderes"), "Space");
    // Narrowed by a filter.
    if (!await page.locator(".filter-row").count()) await page.getByRole("button", { name: next === "de" ? "Filter" : "Filters", exact: true }).click();
    await page.locator(".filter-row").getByRole("combobox", { name: next === "de" ? "Kategorie" : "Category", exact: true }).selectOption("Krimi");
    assert.equal((await shownTitles()).length, 14);
    await focusStart();
    await press(button(w.selectAll));
    await statusIs(w.selected(15), w.hidden(1), w.onLoan(1));
    assert.equal((await checked()).length, 14, "exactly those shown, the one on loan among them");
    assert.equal(await box("Reihe 3").isChecked(), true);
    assert.equal(await button(w.selectAll).isDisabled(), true, "all shown are selected");
    assert.equal(await bar().evaluate(element => element === document.activeElement), true, "the focus moves to the selection");
    await page.getByRole("button", { name: next === "de" ? "Filter zurücksetzen" : "Clear filters", exact: true }).first().click();
    assert.deepEqual((await checked()).sort(), [...Array.from({ length: 14 }, (_, index) => `Reihe ${index + 1}`), "Anderes"].sort(), "the other category was never selected");
    await button(w.clear).click();

    // Narrowed by search and availability together: the copy on loan is not shown, so it is not taken.
    await search().fill("Reihe 1");
    await page.getByRole("checkbox", { name: next === "de" ? "Nur verfügbare Medien" : "Only available media" }).check();
    const shown = await shownTitles();
    await button(w.selectAll).click();
    assert.deepEqual((await checked()).sort(), shown.sort());
    await statusIs(w.selected(shown.length));
    await page.getByRole("checkbox", { name: next === "de" ? "Nur verfügbare Medien" : "Only available media" }).uncheck();
    await search().fill("nichts davon");
    assert.equal(await button(w.selectAll).isDisabled(), true, "nothing is shown");
    await statusIs(w.selected(shown.length), w.hidden(shown.length));
    await search().fill("");
    await button(w.clear).click();
  }
  await language("de");
  await page.locator(".media-filters").getByRole("button", { name: "Ausgesondert", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: w.selectAll, exact: true }).count(), 0);
}

/** Retiring ends at 500 copies; selecting does not. */
async function limit() {
  await open();
  await many(500, "Menge");
  await add([{ title: "Extra Eins" }, { title: "Extra Zwei" }]);
  await reload();
  const retireButton = () => button(w.retire);
  for (const next of ["de", "en"]) {
    await language(next);
    await search().fill("Menge");
    await button(w.selectAll).click();
    await statusIs(w.selected(500));
    assert.equal(await retireButton().isEnabled(), true, "500 can be retired");
    await search().fill("Extra Eins");
    await button(w.selectAll).click();
    await statusIs(w.selected(501), w.hidden(500), w.limit);
    assert.equal(await retireButton().isDisabled(), true, "501 cannot, though 500 of them are not displayed");
    await search().fill("");
    await statusIs(w.selected(501), w.limit);
    assert.equal((await checked()).length, 501, "all stay selected");
    await button(w.clear).click();
  }
  await language("de");

  // With a copy on loan among more than 500 both reasons show.
  await lend(["Extra Zwei"]);
  await reload();
  await button(w.selectAll).click();
  await statusIs(w.selected(502), w.onLoan(1), w.limit);
  assert.equal(await retireButton().isDisabled(), true);
  await box("Extra Eins").uncheck();
  await statusIs(w.selected(501), w.onLoan(1), w.limit);
  await language("en");
  await button(w.selectAll).click();
  await statusIs(w.selected(502), w.onLoan(1), w.limit);
  await language("de");

  // The library keeps both limits, also against a direct call.
  const all = await books(), before = stored();
  const direct = itemIds => page.evaluate(itemIds => window.library.acquisitions.retire({ itemIds, date: "2020-01-02", reason: "worn_out", note: "" }), itemIds);
  await assert.rejects(direct(all.filter(entry => !entry.patron).map(entry => entry.id)), /ERR_INPUT/);
  await assert.rejects(direct(all.filter(entry => ["Extra Zwei", "Menge 1"].includes(entry.title)).map(entry => entry.id)), /ERR_RETIRE_ON_LOAN/);
  assert.deepEqual(stored(), before);

  // Exactly 500 go through the dialog.
  await button(w.clear).click();
  await search().fill("Menge");
  await button(w.selectAll).click();
  await retireButton().click();
  const dialog = page.getByRole("dialog");
  // The renderer's clock is fixed ahead of the real one, which the library goes by.
  await dialog.locator("input[type=date]").fill("2020-01-02");
  await dialog.locator("select").selectOption("worn_out");
  await dialog.getByRole("button", { name: "Aussonderung bestätigen" }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30000 });
  assert.equal((await books()).filter(entry => entry.retirement).length, 500);
}

try {
  await open();
  await bridge();
  await loaned();
  await selectShown();
  await limit();
  console.log("Editing several media passed");
  console.log("Disposable profile:", directory);
} finally { await close(); }
