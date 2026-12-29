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
  de: { edit: "Bearbeiten", title: "Mehrere Medien bearbeiten", set: "Setzen auf", willClear: "wird geleert", replaces: "Bisher", none: "(ohne Angabe)", next: "Weiter", back: "Zurück", cancel: "Abbrechen", close: "Dialog schließen", final: "Dies lässt sich nicht rückgängig machen.", nothing: "Alle ausgewählten Medien haben diese Werte bereits.",
    refused: "Nichts wurde geändert: Ein ausgewähltes Medium wurde inzwischen geändert, gelöscht oder ausgesondert.", failed: "Die Aktion ist fehlgeschlagen.", unloaded: "Bibliothek konnte nicht geladen werden.",
    fields: ["Kategorie", "Standort", "Empfohlen ab (Alter)", "Reihe", "Medientyp"], choices: ["Unverändert lassen", "Setzen auf", "Leeren"], book: "Buch", dvd: "DVD", medium: "Medium", media: "Medien",
    changed: (changed, selected) => `${changed} von ${selected} ausgewählten Medien ${changed === 1 ? "wird" : "werden"} geändert`, notShown: count => count === 1 ? "1 davon wird gerade nicht angezeigt" : `${count} davon werden gerade nicht angezeigt`,
    confirm: count => count === 1 ? "1 Medium ändern" : `${count} Medien ändern`, done: count => count === 1 ? "1 Medium geändert" : `${count} Medien geändert`,
selectAll: "Angezeigte auswählen", limit: "Höchstens 500 Medien auf einmal aussondern – Auswahl verkleinern", bar: "Auswahl", retire: "Aussondern", clear: "Auswahl aufheben", search: "Medien suchen", view: "ansehen", other: "English", box: /^(.+) \(.+\) auswählen$/,
    onLoan: count => `${count} ausgeliehen – zum Aussondern abwählen`, selected: count => `${count} ausgewählt`, hidden: count => `${count} davon nicht angezeigt` },
  en: { edit: "Edit", title: "Edit several media", set: "Set to", willClear: "will be cleared", replaces: "Replaces", none: "(not set)", next: "Continue", back: "Back", cancel: "Cancel", close: "Close dialog", final: "This cannot be undone.", nothing: "All selected media already have these values.",
    refused: "Nothing was changed: a selected item has since been changed, deleted, or retired.", failed: "The action failed.", unloaded: "Could not load the library.",
    fields: ["Category", "Location", "Recommended from (age)", "Series", "Media type"], choices: ["Leave unchanged", "Set to", "Clear"], book: "Book", dvd: "DVD", medium: "item", media: "items",
    changed: (changed, selected) => `${changed} of ${selected} selected items will change`, notShown: count => count === 1 ? "1 of them is not displayed" : `${count} of them are not displayed`,
    confirm: count => count === 1 ? "Change 1 item" : `Change ${count} items`, done: count => count === 1 ? "1 item changed" : `${count} items changed`,
    selectAll: "Select all shown", limit: "At most 500 media can be retired at once – select fewer", bar: "Selection", retire: "Retire", clear: "Clear selection", search: "Search items", view: "view", other: "Deutsch", box: /^Select (.+) \(.+\)$/,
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
  for (const changes of [{ minAge: "100" }, { type: null }, { type: "film" }, { location: "" }, { location: "x".repeat(101) }]) {
    const before = Object.fromEntries(Object.keys(changes).map(field => [field, field === "location" ? "Keller" : field === "type" ? "book" : null]));
    await rejected([{ id: ids[0], before }], changes, "ERR_INPUT", JSON.stringify(changes));
  }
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
  assert.equal(await bar().evaluate(element => element === document.activeElement), true, "after retiring the focus is on the selection bar");
}

const dialog = () => page.getByRole("dialog");
const dialogButton = name => dialog().getByRole("button", { name, exact: true });
const choice = index => dialog().getByRole("combobox", { name: w.fields[index], exact: true });
const value = index => dialog().getByLabel(`${w.fields[index]}: ${w.set}`, { exact: true });
const [CATEGORY, LOCATION, AGE, SERIES, TYPE] = [0, 1, 2, 3, 4];
/** Sets a field to the text, or clears it with null. */
async function field(index, text) {
  await choice(index).selectOption(text === null ? "clear" : "set");
  if (text === null) return;
  if (index === TYPE) await value(index).selectOption(text); else await value(index).fill(text);
}
const openEdit = async () => { await button(w.edit).click(); await dialog().waitFor(); };
const toReview = async () => { await dialogButton(w.next).click(); await dialog().locator(".edit-summary").waitFor(); };
const closed = () => dialog().waitFor({ state: "hidden" });
const lines = locator => locator.innerText().then(text => text.split("\n").map(line => line.trim()).filter(Boolean));
const summary = () => lines(dialog().locator(".edit-summary"));
/** What the review says about each chosen field: its name, the new value and each replaced one with its number. */
const reviewed = () => dialog().locator(".edit-changes > div").evaluateAll(blocks => blocks.map(block => [block.querySelector("dt").textContent, block.querySelector("dd").textContent, ...[...block.querySelectorAll("li")].map(line => line.textContent)]));
const confirmButton = () => dialog().locator(".dialog-actions .primary");
const notice = text => page.locator("#main .notice", { hasText: text }).waitFor();
const focused = locator => locator.evaluate(element => element === document.activeElement);
const catalog = () => page.evaluate(() => window.library.parity.listCatalog());
const everyBook = async () => Object.fromEntries((await books()).map(entry => [entry.title, entry]));
const selectAll = () => button(w.selectAll).click();
const save = item => page.evaluate(item => window.library.parity.saveCatalog(item), item);
const record = async title => (await catalog()).find(entry => entry.title === title);
/** Waits in the main process before the real handler runs, or fails there; `calls` counts what reached it. */
const intercept = (channel, mode) => app.evaluate(({ ipcMain }, [channel, mode]) => {
  const handlers = ipcMain._invokeHandlers;
  globalThis.originals ??= new Map();
  if (!globalThis.originals.has(channel)) globalThis.originals.set(channel, handlers.get(channel));
  const original = globalThis.originals.get(channel);
  globalThis.calls = 0;
  if (mode === "real") handlers.set(channel, original);
  else handlers.set(channel, async (...args) => {
    globalThis.calls++;
    if (mode === "fail") throw new Error("ERR_REQUEST");
    await new Promise(resolve => { globalThis.release = resolve; });
    return original(...args);
  });
}, [channel, mode]);
const calls = () => app.evaluate(() => globalThis.calls);

/** Choosing by keyboard only, in both languages, through to the saved change. */
async function keyboard() {
  await open();
  await add([{ title: "Eins", genre: "Krimis", location: "Regal 1" }, { title: "Zwei", genre: "krimi", location: "Regal 2" }, { title: "Drei", genre: "Krimi", location: "Keller" }]);
  await reload();
  for (const [next, category] of [["de", "Krimi"], ["en", "Thriller"]]) {
    await language(next);
    await focusStart();
    await press(button(w.selectAll));
    await press(button(w.edit));
    await dialog().waitFor();
    assert.equal(await dialog().getByRole("heading").textContent(), w.title);
    await page.waitForFunction(() => document.activeElement?.tagName === "SELECT");
    assert.equal(await focused(choice(CATEGORY)), true, "the first field has the focus");
    for (const [index, name] of w.fields.entries()) {
      assert.equal(await choice(index).inputValue(), "keep", `${name} starts unchanged`);
      assert.deepEqual(await choice(index).locator("option").allTextContents(), index === TYPE ? w.choices.slice(0, 2) : w.choices);
    }
    assert.equal(await dialogButton(w.next).isDisabled(), true, "nothing chosen");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Tab");
    assert.equal(await focused(value(CATEGORY)), true);
    await page.keyboard.press("Enter");
    assert.equal(await dialog().locator(".edit-summary").count(), 0, "not without a value");
    await page.keyboard.type(category);
    await page.keyboard.press("Enter");
    await dialog().locator(".edit-summary").waitFor();
    assert.equal(await focused(dialog().locator(".edit-summary")), true, "the focus is on what to read, not on saving");
    // A held Enter saves nothing.
    await page.keyboard.press("Enter");
    assert.equal(await dialog().count(), 1);
    await press(dialogButton(w.back));
    await page.waitForFunction(() => document.activeElement?.tagName === "SELECT");
    assert.equal(await value(CATEGORY).inputValue(), category, "going back keeps what was entered");
    assert.equal(await choice(LOCATION).inputValue(), "keep");
    await press(dialogButton(w.next));
    await dialog().locator(".edit-summary").waitFor();
    const count = next === "de" ? 2 : 3;
    await tabTo(confirmButton());
    assert.equal(await confirmButton().textContent(), w.confirm(count));
    await page.keyboard.press("Enter");
    await closed();
    await notice(w.done(count));
    await statusIs(w.selected(0));
    assert.equal(await focused(bar()), true, "after saving the focus is on the selection bar");
    assert.ok((await books()).every(entry => entry.category === category));
    assert.equal(await page.locator("tbody tr td:nth-child(3)", { hasText: category }).count(), 3, "the list shows the new values");
  }
  await language("de");
  assert.deepEqual((await books()).map(entry => entry.location), ["Regal 1", "Regal 2", "Keller"], "an untouched field stays");
  for (const key of ["Enter", "Space"]) {
    await press(button(w.selectAll));
    await press(button(w.clear), key);
    await statusIs(w.selected(0));
    assert.equal(await focused(bar()), true, `${key}: clearing leaves the focus on the selection bar`);
  }
}

/** Cancel, Escape, Back and the double click change nothing and keep the selection. */
async function leaving() {
  await open();
  await add([{ title: "Eins", genre: "Alt" }, { title: "Zwei", genre: "Alt" }]);
  await reload();
  await selectAll();
  const before = stored();
  for (const way of ["cancel", "Escape", "close"]) {
    await openEdit();
    await field(CATEGORY, "Neu");
    await toReview();
    if (way === "Escape") await page.keyboard.press("Escape");
    else await dialogButton(way === "cancel" ? w.cancel : w.close).click();
    await closed();
    await statusIs(w.selected(2));
    assert.equal(await focused(button(w.edit)), true, `${way}: focus returns`);
    await openEdit();
    assert.equal(await choice(CATEGORY).inputValue(), "keep", "a new dialog starts over");
    await page.keyboard.press("Escape");
    await closed();
  }
  await openEdit();
  await field(CATEGORY, "Neu");
  // A click beside the dialog does not drop what was entered, and the shortcut does nothing.
  await page.mouse.click(5, 5);
  await page.keyboard.press("Control+f");
  assert.equal(await value(CATEGORY).inputValue(), "Neu");
  assert.equal(await dialog().count(), 1);
  // The second click of a double click on Continue saves nothing, wherever it lands.
  await dialogButton(w.next).dblclick();
  await dialog().locator(".edit-summary").waitFor();
  assert.equal(await dialog().count(), 1);
  assert.deepEqual(stored(), before);
  // Also where it meets the confirming button itself.
  await confirmButton().click({ clickCount: 2 }).catch(() => {});
  await closed();
  await notice(w.done(2));
}

/** A slow save runs once and cannot be left; a failed one keeps the draft; a failed reload is no failed save. */
async function slowAndFailing() {
  await open();
  await add([{ title: "Eins", genre: "Alt" }, { title: "Zwei", genre: "Alt" }]);
  await reload();
  await selectAll();
  await openEdit();
  await field(CATEGORY, "Neu");
  await toReview();
  const before = stored();
  await intercept("parity:editMany", "fail");
  await confirmButton().click();
  await dialog().getByRole("alert").filter({ hasText: w.failed }).waitFor();
  assert.equal(await calls(), 1);
  assert.deepEqual(stored(), before);
  assert.deepEqual(await reviewed(), [["Kategorie", "Setzen auf Neu", "2 Medien Alt"]]);
  await intercept("parity:editMany", "wait");
  await confirmButton().dblclick();
  assert.equal(await calls(), 1, "a double click saves once");
  for (const name of [w.cancel, w.back, w.close]) assert.equal(await dialogButton(name).isDisabled(), true, name);
  assert.equal(await confirmButton().isDisabled(), true);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+f");
  await page.locator(".sidebar nav button").nth(1).click({ force: true });
  assert.equal(await dialog().count(), 1, "a running save cannot be left");
  await app.evaluate(() => globalThis.release());
  await closed();
  await notice(w.done(2));
  assert.ok((await books()).every(entry => entry.category === "Neu"));
  await intercept("parity:editMany", "real");

  await selectAll();
  await openEdit();
  await field(CATEGORY, "Später");
  await toReview();
  await intercept("library:listBooks", "fail");
  await confirmButton().click();
  await closed();
  await notice(w.done(2));
  await page.getByRole("alert").filter({ hasText: w.unloaded }).waitFor();
  await statusIs(w.selected(0));
  assert.equal(await page.locator("tbody tr").count(), 2, "the list stays");
  await intercept("library:listBooks", "real");
  assert.ok((await books()).every(entry => entry.category === "Später"));
  const unloaded = page.getByRole("alert").filter({ hasText: w.unloaded });
  assert.equal(await unloaded.count(), 1);
  await selectAll();
  await openEdit();
  // Another field: the list still shows the old categories, which the library would refuse.
  await field(LOCATION, "Keller");
  await toReview();
  await confirmButton().click();
  await closed();
  await notice(w.done(2));
  assert.equal(await unloaded.count(), 0, "a later edit has loaded the list");
  // The same after retiring.
  await selectAll();
  await openEdit();
  await field(CATEGORY, "Danach");
  await toReview();
  await intercept("library:listBooks", "fail");
  await confirmButton().click();
  await closed();
  await unloaded.waitFor();
  await intercept("library:listBooks", "real");
  await box("Eins").check();
  await button(w.retire).click();
  await dialog().locator("select").selectOption("worn_out");
  await dialog().locator("input[type=date]").fill("2020-01-02");
  await dialog().locator(".dialog-actions .primary").click();
  await closed();
  await page.locator("tbody tr").nth(1).waitFor({ state: "detached" });
  assert.equal(await unloaded.count(), 0, "retiring has loaded the list");
}

/** The review: counts, hidden copies, replaced values, age zero, nothing to change and what cannot be entered. */
async function review() {
  await open();
  // Twelve of which a search hides five.
  await add([...Array.from({ length: 7 }, (_, index) => ({ title: `Sichtbar ${index + 1}`, location: index < 4 ? "Regal 3" : "" })), ...Array.from({ length: 5 }, (_, index) => ({ title: `Verdeckt ${index + 1}` }))]);
  await reload();
  await selectAll();
  await search().fill("Sichtbar");
  await statusIs(w.selected(12), w.hidden(5));
  await openEdit();
  await field(LOCATION, "Dach");
  await toReview();
  assert.deepEqual(await summary(), [w.changed(12, 12), w.notShown(5), w.final]);
  assert.equal(await confirmButton().textContent(), w.confirm(12));
  // Some already have the value.
  await dialogButton(w.back).click();
  await value(LOCATION).fill("Regal 3");
  await toReview();
  assert.deepEqual(await summary(), [w.changed(8, 12), w.notShown(5), w.final]);
  assert.deepEqual(await reviewed(), [["Standort", "Setzen auf Regal 3", "8 Medien (ohne Angabe)"]]);
  await page.keyboard.press("Escape");
  await closed();
  // Ten of which four have it already.
  await button(w.clear).click();
  await search().fill("");
  for (const title of ["Sichtbar 1", "Sichtbar 2", "Sichtbar 3", "Sichtbar 4", "Sichtbar 5", "Sichtbar 6", "Sichtbar 7", "Verdeckt 1", "Verdeckt 2", "Verdeckt 3"]) await box(title).check();
  await openEdit();
  await field(LOCATION, "  Regal 3  ");
  await toReview();
  assert.deepEqual(await summary(), [w.changed(6, 10), w.final]);
  await page.keyboard.press("Escape");
  await closed();

  // Different values are replaced, among them none and one with a space in front, which is shown.
  await open();
  await add([...Array.from({ length: 3 }, (_, index) => ({ title: `K${index}`, genre: "Krimis" })), { title: "O1" }, { title: "O2" }, { title: "T", genre: "Thriller" }, { title: "L", genre: " Krimi" }, { title: "G", genre: "Krimi" }]);
  await reload();
  await selectAll();
  for (const [next, expected] of [["de", [["Kategorie", "Setzen auf Krimi", "3 Medien Krimis", "2 Medien (ohne Angabe)", "1 Medium „ Krimi“", "1 Medium Thriller"]]], ["en", [["Category", "Set to Krimi", "3 items Krimis", "2 items (not set)", "1 item “ Krimi”", "1 item Thriller"]]]]) {
    await language(next);
    await openEdit();
    await field(CATEGORY, "Krimi");
    await toReview();
    assert.deepEqual(await reviewed(), expected);
    assert.deepEqual(await summary(), [w.changed(7, 8), w.final]);
    assert.equal(await dialog().locator(".edit-changes dd span[id]").textContent(), w.replaces);
    await page.keyboard.press("Escape");
    await closed();
  }
  await language("de");

  // Nothing differs, an empty value, only spaces, a wrong age.
  await openEdit();
  await field(TYPE, "book");
  await toReview();
  assert.deepEqual(await summary(), [w.nothing, w.final]);
  assert.equal(await confirmButton().isDisabled(), true);
  await dialogButton(w.back).click();
  await choice(TYPE).selectOption("keep");
  assert.equal(await dialogButton(w.next).isDisabled(), true, "everything unchanged");
  for (const [index, text] of [[CATEGORY, ""], [CATEGORY, "   "], [LOCATION, ""], [SERIES, "  "], [AGE, ""], [AGE, "100"], [AGE, "-1"], [AGE, "1.5"]]) {
    await field(index, text);
    assert.equal(await dialogButton(w.next).isDisabled(), true, `${w.fields[index]} "${text}"`);
    await choice(index).selectOption("keep");
  }
  await page.keyboard.press("Escape");
  await closed();
  await openEdit();
  await choice(TYPE).selectOption("set");
  assert.equal(await value(TYPE).inputValue(), "", "no type is chosen for staff");
  assert.equal(await dialogButton(w.next).isDisabled(), true);
  // One valid field does not carry an empty one.
  await value(TYPE).selectOption("dvd");
  await field(CATEGORY, " ");
  assert.equal(await dialogButton(w.next).isDisabled(), true);
  await page.keyboard.press("Escape");
  await closed();

  // Age 0 differs from no age.
  await open();
  await add([{ title: "Null", min_age: "0" }, { title: "Null zwei", min_age: "0" }, { title: "Ohne" }]);
  await reload();
  await selectAll();
  await openEdit();
  await field(AGE, "00");
  await toReview();
  assert.deepEqual(await summary(), [w.changed(1, 3), w.final]);
  assert.deepEqual(await reviewed(), [["Empfohlen ab (Alter)", "Setzen auf 0", "1 Medium (ohne Angabe)"]]);
  const unchanged = (await record("Null")).id;
  await confirmButton().click();
  await closed();
  await notice(w.done(1));
  assert.deepEqual((await books()).map(entry => entry.minAge), ["0", "0", "0"]);
  assert.ok(unchanged);
}

/** Everything that is not a chosen field stays as it was; a copy on loan stays lent. */
async function whatStays() {
  await open();
  await add([
    { title: "Eins", author: "A", isbn: "9783423282383", publisher: "V", year: "2001", description: "D", genre: "Krimi", location: "Regal 1", min_age: "8", series: "Alt", series_volume: "1", call_number: "Kri", cover: { source: "dnb", isbn: "9783423282383" } },
    { title: "Zwei", genre: "Krimis", location: "Regal 2", min_age: "10", series: "Alt", series_volume: "2", type: "dvd", status: "damaged" },
    { title: "Drei", genre: "krimi", location: "Regal 3", type: "cd" }
  ]);
  await lend(["Drei"]);
  await page.evaluate(async () => {
    const eins = (await window.library.listBooks()).find(entry => entry.title === "Eins");
    await window.library.acquisitions.addDonations({ date: "2020-01-02", donor: "Fiktiv", items: [{ itemId: eins.id }] });
  });
  await reload();
  await selectAll();
  const before = await everyBook(), loanRows = stored()[1];
  /** Only the named details differ from before. */
  async function only(changes) {
    const after = await everyBook();
    for (const [title, entry] of Object.entries(before)) assert.deepEqual(after[title], { ...entry, ...changes[title] }, title);
    assert.deepEqual(stored()[1], loanRows, "no loan is touched");
    Object.assign(before, after);
  }
  const colour = () => page.locator("tbody .book-link .spine").evaluateAll(spines => [...new Set(spines.map(spine => spine.className))]);
  await openEdit();
  await field(CATEGORY, "Krimi");
  await toReview();
  await confirmButton().click();
  await closed();
  await only({ Zwei: { category: "Krimi" }, Drei: { category: "Krimi" } });
  assert.equal((await colour()).length, 1, "one category, one spine colour");
  assert.equal(before.Drei.patron, "Fiktiv Person");

  await selectAll();
  await openEdit();
  await field(LOCATION, "Keller");
  await field(AGE, "12");
  await toReview();
  await confirmButton().click();
  await closed();
  await only({ Eins: { location: "Keller", minAge: "12" }, Zwei: { location: "Keller", minAge: "12" }, Drei: { location: "Keller", minAge: "12" } });

  // Series: set and cleared, the volume stays.
  await selectAll();
  await openEdit();
  await field(SERIES, "Neu");
  await toReview();
  await confirmButton().click();
  await closed();
  await only({ Eins: { series: "Neu" }, Zwei: { series: "Neu" }, Drei: { series: "Neu" } });
  assert.deepEqual([before.Eins.seriesVolume, before.Zwei.seriesVolume], ["1", "2"]);

  await selectAll();
  await openEdit();
  for (const index of [LOCATION, SERIES, AGE, CATEGORY]) await field(index, null);
  await field(TYPE, "magazine");
  await toReview();
  assert.deepEqual((await reviewed()).map(block => block.slice(0, 2)), [["Kategorie", "wird geleert"], ["Standort", "wird geleert"], ["Empfohlen ab (Alter)", "wird geleert"], ["Reihe", "wird geleert"], ["Medientyp", "Setzen auf Zeitschrift"]]);
  assert.deepEqual((await reviewed())[4].slice(2), ["1 Medium Buch", "1 Medium CD", "1 Medium DVD"]);
  await confirmButton().click();
  await closed();
  const cleared = { category: "", location: "", series: "", minAge: "", type: "magazine" };
  await only({ Eins: cleared, Zwei: cleared, Drei: cleared });
  assert.deepEqual([before.Eins.seriesVolume, before.Zwei.seriesVolume], ["1", "2"]);
}

/** A reload of the list that arrives while the review is open changes nothing in it. */
async function frozen() {
  await open();
  await add([{ title: "Eins", location: "Regal 1" }, { title: "Zwei", location: "Regal 1" }]);
  await reload();
  await save({ ...await record("Zwei"), location: "Dach" });
  // Asked for before the review, answered during it.
  await intercept("library:listBooks", "wait");
  await page.locator(".sidebar nav button").first().click();
  await selectAll();
  await openEdit();
  await field(LOCATION, "Keller");
  await toReview();
  const seen = [await summary(), await reviewed()];
  assert.deepEqual(seen[1], [["Standort", "Setzen auf Keller", "2 Medien Regal 1"]]);
  await confirmButton().focus();
  await app.evaluate(() => globalThis.release());
  await intercept("library:listBooks", "real");
  await page.locator("tbody tr").filter({ hasText: "Zwei" }).waitFor({ state: "attached" });
  await page.waitForTimeout(500);
  assert.deepEqual([await summary(), await reviewed()], seen, "the review is as it was read");
  const before = stored();
  await page.keyboard.press("Enter");
  await dialog().getByRole("alert").filter({ hasText: w.refused }).waitFor();
  assert.deepEqual(stored(), before, "values nobody has reviewed are not overwritten");
  assert.deepEqual(await reviewed(), [["Standort", "Setzen auf Keller", "1 Medium Dach", "1 Medium Regal 1"]]);
  assert.equal(await focused(dialog().locator(".edit-summary")), true);
  // Neither a held nor a second Enter confirms what has just appeared.
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.keyboard.press("Enter");
  assert.deepEqual(stored(), before);
  assert.equal(await dialog().count(), 1);
  // Nothing differs any more: nothing to confirm.
  for (const title of ["Eins", "Zwei"]) await save({ ...await record(title), location: "Keller" });
  await confirmButton().click();
  await dialog().locator(".edit-summary").filter({ hasText: w.nothing }).waitFor();
  assert.equal(await confirmButton().isDisabled(), true);
  // Back and on again takes the media as they are by then.
  await dialogButton(w.back).click();
  await value(LOCATION).fill("Speicher");
  await toReview();
  assert.deepEqual(await reviewed(), [["Standort", "Setzen auf Speicher", "2 Medien Keller"]]);
  await page.keyboard.press("Escape");
  await closed();
}

/** A change since the review refuses the whole edit and shows the present state. */
async function refused() {
  for (const next of ["de", "en"]) {
    w = words.de;
    await open();
    await add([{ title: "Eins", location: "Regal 1" }, { title: "Zwei", location: "Regal 1" }, { title: "Drei", location: "Regal 1" }]);
    await reload();
    await language(next);
    await selectAll();
    await openEdit();
    await field(LOCATION, "Keller");
    await toReview();
    // Another location meanwhile.
    await save({ ...await record("Zwei"), location: "Dach" });
    let before = stored();
    await confirmButton().click();
    await dialog().getByRole("alert").filter({ hasText: w.refused }).waitFor();
    assert.deepEqual(stored(), before);
    assert.deepEqual(await reviewed(), [[w.fields[LOCATION], `${w.set} Keller`, `2 ${w.media} Regal 1`, `1 ${w.medium} Dach`]], "the review shows the present values");
    assert.equal(await focused(dialog().locator(".edit-summary")), true);
    // Deleted meanwhile.
    await page.evaluate(id => window.library.parity.deleteCatalog(id), (await record("Drei")).id);
    before = stored();
    await confirmButton().click();
    await page.waitForFunction(text => document.querySelector(".edit-summary")?.textContent.includes(text), w.changed(2, 2));
    await dialog().getByRole("alert").filter({ hasText: w.refused }).waitFor();
    assert.deepEqual(stored(), before);
    // Retired meanwhile.
    await retire(["Zwei"]);
    before = stored();
    await confirmButton().click();
    await page.waitForFunction(text => document.querySelector(".edit-summary")?.textContent.includes(text), w.changed(1, 1));
    assert.deepEqual(stored(), before);
    // Confirmed again as it is now.
    await confirmButton().click();
    await closed();
    await notice(w.done(1));
    assert.equal((await book("Eins")).location, "Keller");
  }
  await language("de");

  // The list cannot be reloaded after a refusal: both are said, nothing is saved and the dialog stays.
  await selectAll();
  await openEdit();
  await field(LOCATION, "Speicher");
  await toReview();
  await save({ ...await record("Eins"), location: "Flur" });
  await intercept("library:listBooks", "fail");
  const stale = stored();
  await confirmButton().click();
  await dialog().getByRole("alert").filter({ hasText: w.refused }).waitFor();
  await dialog().getByRole("alert").filter({ hasText: w.unloaded }).waitFor();
  assert.deepEqual(stored(), stale);
  assert.equal(await value(LOCATION).count() + await dialog().locator(".edit-summary").count(), 1, "still on the review");
  assert.equal(await confirmButton().isDisabled(), true, "an outdated review cannot be confirmed");
  // Nor by going back and on again while the list still cannot be loaded.
  await dialogButton(w.back).click();
  await dialogButton(w.next).click();
  await dialog().getByRole("alert").filter({ hasText: w.unloaded }).waitFor();
  assert.equal(await dialog().locator(".edit-summary").count(), 0);
  assert.equal(await value(LOCATION).inputValue(), "Speicher");
  await intercept("library:listBooks", "real");
  await toReview();
  assert.ok((await reviewed())[0].includes("1 Medium Flur"));
  assert.equal(await dialog().getByRole("alert").count(), 0);
  assert.equal(await confirmButton().isDisabled(), false);
  assert.deepEqual(stored(), stale);
  await dialogButton(w.cancel).click();
  await closed();
  assert.equal(await page.getByRole("alert").filter({ hasText: w.unloaded }).count(), 0);
  await button(w.clear).click();

  // All of the selection gone: nothing to save, and the dialog can be left.
  await selectAll();
  await openEdit();
  await field(LOCATION, "Dach");
  await toReview();
  await page.evaluate(id => window.library.parity.deleteCatalog(id), (await record("Eins")).id);
  await confirmButton().click();
  await dialog().getByRole("alert").filter({ hasText: w.refused }).waitFor();
  assert.equal(await confirmButton().isDisabled(), true);
  await dialogButton(w.cancel).click();
  await closed();
  await statusIs(w.selected(0));
  assert.equal(await focused(bar()), true);
}

/** Values in use are offered as written, a new one is taken too. */
async function suggestions() {
  await open();
  await add([{ title: "Eins", genre: "Kinderbuch", location: "Regal 1", series: "Die drei" }, { title: "Zwei", genre: "kinderbuch " }, { title: "Weg", genre: "Kindheit", location: "Alt" }]);
  await retire(["Weg"]);
  await reload();
  await selectAll();
  await openEdit();
  const offered = async index => {
    await choice(index).selectOption("set");
    return value(index).evaluate(input => [...input.list.options].map(option => option.value));
  };
  assert.deepEqual((await offered(CATEGORY)).sort(), ["Kinderbuch", "kinderbuch "], "each once and as written, none of a retired copy");
  assert.deepEqual(await offered(LOCATION), ["Regal 1"]);
  assert.deepEqual(await offered(SERIES), ["Die drei"]);
  await choice(LOCATION).selectOption("keep");
  await choice(SERIES).selectOption("keep");
  // Choose by keyboard. The list of suggestions is a window of the system, which only real input events reach.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus());
  await value(CATEGORY).focus();
  const send = events => app.evaluate(({ BrowserWindow }, events) => { for (const event of events) BrowserWindow.getAllWindows()[0].webContents.sendInputEvent(event); }, events);
  for (const key of "Kind") {
    await send([{ type: "keyDown", keyCode: key }, { type: "char", keyCode: key }, { type: "keyUp", keyCode: key }]);
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(800);
  for (const key of ["Down", "Return"]) {
    await send([{ type: "keyDown", keyCode: key }, { type: "keyUp", keyCode: key }]);
    await page.waitForTimeout(300);
  }
  assert.equal(await dialog().locator(".edit-summary").count(), 0, "Return takes the suggestion and does no more");
  assert.equal(await value(CATEGORY).inputValue(), "Kinderbuch");
  await field(LOCATION, "Ganz neu");
  await toReview();
  await confirmButton().click();
  await closed();
  const all = await everyBook();
  assert.deepEqual([all.Eins.category, all.Zwei.category, all.Eins.location], ["Kinderbuch", "Kinderbuch", "Ganz neu"]);
  assert.equal(all.Weg.category, "Kindheit");
}

/** Images of the narrow and wide layouts, for review by eye. */
const images = await mkdtemp(join(tmpdir(), "minibiblio-test-edit-several-images-"));
/** Visible within the window and not covered, where a pointer would click it. */
async function reachable(locator, label) {
  await locator.scrollIntoViewIfNeeded();
  const covered = await locator.evaluate(element => {
    const box = element.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    const hit = document.elementFromPoint(x, y);
    return !(box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight && (hit === element || element.contains(hit) || hit?.closest("label")?.control === element));
  });
  assert.equal(covered, false, `${label} is reachable`);
}
const boxes = locator => locator.evaluateAll(elements => elements.map(element => { const { x, y, width, height } = element.getBoundingClientRect(); return [x, y, width, height].map(Math.round); }));
/** Nothing sticks out sideways. */
const fits = async (selector, label) => assert.deepEqual(await page.locator(selector).evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.className)), [], label);

/** Long values and many replaced ones, at the narrowest and widest windows, in both languages and themes. */
async function layout() {
  await open();
  const long = (length, start) => (start + " Donaudampfschifffahrtsgesellschaftskapitänsmütze").repeat(8).slice(0, length).trim();
  await add(Array.from({ length: 510 }, (_, index) => ({ title: `Band ${index + 1}`, genre: long(index % 40 < 20 ? 100 : 30, `K${index % 40}`), location: long(100, "Regal"), series: index % 2 ? "x".repeat(255) : long(255, `Reihe ${index % 7}`), min_age: String(index % 9) })));
  await lend(["Band 2"]);
  await reload();
  for (const theme of ["light", "dark"]) for (const next of ["de", "en"]) for (const width of [1366, 1321, 1320, 1210, 1201, 1050, 900, 701]) {
    const label = `${width} ${next} ${theme}`;
    await page.setViewportSize({ width, height: 688 });
    await language(next);
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    const shot = name => page.screenshot({ path: join(images, `${name}-${width}-${next}-${theme}.png`), animations: "disabled" });

    // Selecting moves neither the buttons of the bar nor the rows, whatever the bar has to say.
    // Of the first row only where it begins. Long values size the columns from the rows that are left, so its
    // width follows what search and filters show; the list did that before this change.
    const places = async () => [await boxes(bar().getByRole("button")), (await boxes(page.locator("tbody tr").first()))[0].slice(0, 2), (await boxes(bar()))[0]];
    const inBar = async state => {
      const said = bar().getByRole("status");
      assert.ok(await said.evaluate(element => element.scrollHeight <= element.clientHeight + 1 && element.scrollWidth <= element.clientWidth + 1), `${label} ${state}: the whole text shows`);
      const [text] = await boxes(said);
      for (const [x, y, wide, high] of await boxes(bar().getByRole("button"))) assert.ok(x + wide <= text[0] || x >= text[0] + text[2] || y + high <= text[1] || y >= text[1] + text[3], `${label} ${state}: no button covers the text`);
    };
    await statusIs(w.selected(0));
    const empty = await places();
    await box("Band 1").click();
    assert.deepEqual(await places(), empty, `${label}: selecting one`);
    await box("Band 2").click();
    await statusIs(w.selected(2), w.onLoan(1));
    assert.deepEqual(await places(), empty, `${label}: the hint about loans`);
    await inBar("on loan");
    await shot("bar-on-loan");
    await button(w.selectAll).click();
    await statusIs(w.selected(510), w.onLoan(1), w.limit);
    await page.locator("#main").evaluate(main => { main.scrollTop = 0; });
    await inBar("both hints");
    assert.deepEqual(await places(), empty, `${label}: both hints`);
    // With all but the one shown selected and hidden, the text is at its longest.
    await search().fill("Band 51");
    await statusIs(w.selected(510), w.hidden(510 - await page.locator("tbody tr").count()), w.onLoan(1), w.limit);
    await inBar("longest");
    assert.deepEqual(await places(), empty, `${label}: hidden copies`);
    await shot("bar-both");
    await search().fill("");
    for (const name of [w.edit, w.clear]) await reachable(button(name), `${label} ${name}`);
    await fits(".selection-bar, .selection-actions", `${label}: the bar`);

    await button(w.edit).click();
    await dialog().waitFor();
    const selects = dialog().locator(".edit-row > select:first-of-type");
    const before = await boxes(selects);
    for (const index of [CATEGORY, LOCATION, AGE, SERIES, TYPE]) {
      await reachable(choice(index), `${label} choice ${index}`);
      await choice(index).selectOption("set");
      await reachable(value(index), `${label} value ${index}`);
    }
    assert.deepEqual(await boxes(selects), before, `${label}: asking for values moves no row`);
    await value(CATEGORY).fill("y".repeat(100));
    await value(LOCATION).fill(long(100, "Neu"));
    await value(AGE).fill("99");
    await value(SERIES).fill("z".repeat(255));
    await value(TYPE).selectOption("dvd");
    await fits(".edit-dialog, .edit-row", `${label}: the choices`);
    await shot("choose");
    await reachable(dialogButton(w.cancel), `${label} cancel`);
    await reachable(dialogButton(w.next), `${label} continue`);
    await dialogButton(w.next).click();
    await dialog().locator(".edit-summary").waitFor();
    // 40 categories, one location, nine ages, seven long series and one shared, and books only.
    assert.deepEqual(await dialog().locator(".edit-changes ul").evaluateAll(lists => lists.map(list => list.children.length)), [40, 1, 9, 8, 1], `${label}: every replaced value`);
    await fits(".edit-dialog, .edit-summary, .edit-changes, .edit-changes ul", `${label}: the review`);
    await shot("review-top");
    // Every list scrolls to its end and every button can be clicked.
    for (const list of await dialog().locator(".edit-changes ul").all()) await reachable(list.locator("li").last(), `${label} last replaced value`);
    for (const name of [w.cancel, w.back]) await reachable(dialogButton(name), `${label} ${name}`);
    await reachable(confirmButton(), `${label} confirm`);
    await shot("review-bottom");
    await dialogButton(w.cancel).click();
    await closed();
    await button(w.clear).click();
  }
  await page.setViewportSize({ width: 1366, height: 688 });
  await language("de");
}

/** How long selecting all and reviewing take with several thousand copies. */
async function speed() {
  const copies = 5000;
  await open();
  await close();
  const db = new DatabaseSync(path);
  db.exec("BEGIN");
  const insert = db.prepare("INSERT INTO parity_catalog_items (id, catalog_id, type, title, genre, location, language, status, created_at, updated_at) VALUES (?, ?, 'book', ?, ?, ?, 'German', 'available', '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z')");
  for (let index = 1; index <= copies; index++) insert.run(`copy-${index}`, `${index}/20`, `Menge ${index}`, `Kategorie ${index % 300}`, `Regal ${index % 50}`);
  db.exec("COMMIT");
  db.close();
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(60000);
  await page.locator("tbody tr").nth(copies - 1).waitFor({ state: "attached" });
  await page.setViewportSize({ width: 1366, height: 688 });
  /** From the click until the screen has been painted with the result. */
  const timed = async (name, act, until, limit) => {
    const start = Date.now();
    await act();
    await until();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))));
    const taken = Date.now() - start;
    console.log(`${copies} copies, ${name}: ${taken} ms`);
    // Generous, to catch a way that grows with the square of the number, not to time this computer.
    assert.ok(taken < limit, `${name} took ${taken} ms`);
  };
  await timed("select all shown", () => button(w.selectAll).click(), () => bar().getByRole("status").filter({ hasText: w.selected(copies) }).waitFor(), 15000);
  await timed("open the dialog", () => button(w.edit).click(), () => dialog().waitFor(), 10000);
  await field(CATEGORY, "Alles");
  await field(LOCATION, "Keller");
  await timed("review", () => dialogButton(w.next).click(), () => dialog().locator(".edit-summary").waitFor(), 10000);
  await timed("save and reload", () => confirmButton().click(), () => notice(w.done(copies)), 40000);
  assert.ok((await books()).every(entry => entry.category === "Alles" && entry.location === "Keller"));
}

try {
  await open();
  await bridge();
  await loaned();
  await selectShown();
  await limit();
  await keyboard();
  await leaving();
  await slowAndFailing();
  await review();
  await whatStays();
  await frozen();
  await refused();
  await suggestions();
  await layout();
  await speed();
  console.log("Images:", images);
  console.log("Editing several media passed");
  console.log("Disposable profile:", directory);
} finally { await close(); }
