import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Filtering and sorting of the media list in a disposable profile with fictional data. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-catalog-list-"));
const path = join(directory, "MiniBiblio.sqlite");
// An existing empty library, so that the profile is not seeded with other media.
const bundled = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: bundled, bundle: true, platform: "node", format: "cjs" });
createRequire(import.meta.url)(bundled).openLibrary(path).close();

/** The one moment the renderer's clock shows: media added in 2030 are new, those of 2010 long unused, in any year. */
const NOW = new Date(2030, 5, 15, 12);
let app, page;
async function open() {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(NOW);
  await page.locator(".search input").waitFor();
  await page.setViewportSize({ width: 1366, height: 768 });
}
async function close() {
  const running = app;
  app = undefined;
  if (running) await running.close();
}

/** Added in this order. `old` ones were added long ago. */
const media = [
  { title: "Zehn", genre: "Krimi", min_age: "10", location: "Jugendregal", type: "book", series: "S", series_volume: "10", author: "Astrid Lindgren", year: "2001", call_number: "Kri C", number: "100/25", old: true },
  { title: "Zwölf", genre: "krimi ", min_age: "12", location: "Jugendregal", type: "dvd", series: "S", series_volume: "2", author: "Michael Ende", year: "1999", call_number: "Kri A", number: "10/26", old: true },
  { title: "Vierzehn", genre: "Krimi", min_age: "14", location: "Regal 2", type: "dvd", series: "S", series_volume: "1", call_number: "Kri B", number: "9/26" },
  { title: "Verliehen", genre: "Krimi", min_age: "10", number: "MB-10", old: true },
  { title: "Ohne Alter A", genre: "Krimi", number: "MB-9" },
  { title: "Ohne Alter B", genre: "Roman", number: "3/26", language: "French" },
  { title: "Sachbuch", genre: "Sachbuch", min_age: "6", number: "11/26" },
  ...Array.from({ length: 9 }, (_, index) => ({ title: `Füller ${index + 1}`, genre: "Roman", number: `${20 + index}/26` })),
  { title: "Der Roman der Rose", number: "40/26", location: "Keller" },
  { title: "Alt ausgesondert", genre: "Alte Karten", number: "41/26", retire: true, old: true }
];
const inOrder = media.filter(item => !item.retire).map(item => item.title);
const roman = inOrder.filter(title => title.startsWith("Füller") || title === "Ohne Alter B");

const words = {
  de: { catalog: "Katalog", search: "Medien suchen", available: "Nur verfügbare Medien", unused: "Nicht ausgeliehen seit", sort: "Sortierung", filters: "Filter", clear: "Filter zurücksetzen",
    category: "Kategorie", location: "Standort", language: "Sprache", type: "Medientyp", age: "Geeignet für Alter", all: "Alle", back: "Zurück zu Katalog", view: "ansehen", retired: "Ausgesondert", allMedia: "Alle Medien",
    sorts: ["Standard", "Titel", "Autor/in", "Inventarnummer", "Signatur", "Erscheinungsjahr", "Reihe und Band"], volume: "Band", types: ["Alle", "Buch", "DVD", "CD", "Zeitschrift", "Sonstiges"],
    hidden: count => `${count} ohne Altersangabe ausgeblendet`, nothing: "Kein Medium passt zu Suche und Filtern.", unusedNothing: "Keine passenden Medien. Neu erfasste oder importierte Medien erscheinen erst nach Ablauf des Zeitraums.",
    selected: (count, hidden) => `${count} ausgewählt · ${hidden} davon nicht angezeigt`, shown: count => `${count} Medien angezeigt` },
  en: { catalog: "Catalog", search: "Search items", available: "Only available media", unused: "Not borrowed for", sort: "Sort by", filters: "Filters", clear: "Clear filters",
    category: "Category", location: "Location", language: "Language", type: "Media type", age: "Suitable for age", all: "All", back: "Back to Catalog", view: "view", retired: "Retired", allMedia: "All media",
    sorts: ["Standard", "Title", "Author", "Inventory number", "Call number", "Year", "Series and volume"], volume: "Volume", types: ["All", "Book", "DVD", "CD", "Magazine", "Other"],
    hidden: count => `${count} without a recommended age hidden`, nothing: "No medium matches the search and filters.", unusedNothing: "No matching items. Newly added or imported media appear only after the period has passed.",
    selected: (count, hidden) => `${count} selected · ${hidden} of them not displayed`, shown: count => `${count} items shown` }
};
let w = words.de;

const titles = () => page.locator("tbody .book-link strong").evaluateAll(cells => cells.map(cell => cell.textContent.replaceAll("\n", "")));
const listed = async (expected, message = "listed media") => assert.deepEqual(await titles(), expected, message);
const header = () => page.locator(".catalog-top p").textContent();
const nav = () => page.locator(".sidebar nav").getByRole("button", { name: w.catalog, exact: true }).click();
const row = () => page.locator(".filter-row");
const select = name => row().getByRole("combobox", { name, exact: true });
const options = name => select(name).locator("option").allTextContents();
const age = () => row().getByRole("spinbutton", { name: w.age, exact: true });
const sort = () => page.getByRole("combobox", { name: w.sort, exact: true });
const sortBy = key => sort().selectOption(key);
const search = () => page.getByLabel(w.search);
const available = () => page.getByRole("checkbox", { name: w.available, exact: true });
const unused = () => page.getByRole("checkbox", { name: w.unused, exact: true });
const filtersButton = () => page.getByRole("button", { name: w.filters, exact: true });
const clearButtons = () => page.getByRole("button", { name: w.clear, exact: true });
const clear = () => clearButtons().first().click();
async function openRow() { if (!await row().count()) await filtersButton().click(); }
/** Which filters are set and how the list is ordered, as the header shows them. */
async function state() {
  await openRow();
  return { category: await select(w.category).inputValue(), location: await select(w.location).inputValue(), language: await select(w.language).inputValue(), type: await select(w.type).inputValue(), age: await age().inputValue(),
    sort: await sort().inputValue(), available: await available().isChecked(), unused: await unused().isChecked() };
}
const neutral = { category: "", location: "", language: "", type: "", age: "", sort: "", available: false, unused: false };
const subline = title => page.getByRole("button", { name: `${title} ${w.view}`, exact: true }).locator("xpath=ancestor::tr").locator(".book-link small").textContent();

try {
  await open();
  await page.evaluate(async media => {
    const { parity } = window.library;
    for (const { number, old, retire, ...item } of media) await parity.saveCatalog({ title: item.title, author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available", ...item });
    await parity.savePatron({ first_name: "Fiktiv", last_name: "Person", email: "", phone: "", address: "", birthdate: "", status: "active" });
    const all = await parity.listCatalog(), id = title => all.find(entry => entry.title === title).id;
    await window.library.checkout(id("Verliehen"), (await window.library.listPatrons())[0].id);
    // Borrowed and without an age, so that availability also has something to drop from the hidden count.
    await window.library.checkout(id("Füller 9"), (await window.library.listPatrons())[0].id);
    await window.library.acquisitions.retire({ itemIds: [id("Alt ausgesondert")], date: "2020-01-02", reason: "worn_out", note: "" });
  }, media);
  await close();
  const db = new DatabaseSync(path);
  // Out of the way first: a wanted number may be one the library has just given to another copy.
  db.exec("UPDATE parity_catalog_items SET catalog_id='t' || rowid");
  for (const item of media) db.prepare("UPDATE parity_catalog_items SET catalog_id=?, created_at=? WHERE title=?").run(item.number, item.old ? "2010-01-05T12:00:00.000Z" : "2030-01-05T12:00:00.000Z", item.title);
  db.close();
  await open();
  await page.locator("tbody tr").nth(10).waitFor();

  // Standard order: as added. Without a filter there is neither a filter row nor anything to clear.
  await listed(inOrder);
  assert.equal(await row().count(), 0);
  assert.equal(await clearButtons().count(), 0);
  assert.equal(await filtersButton().getAttribute("aria-expanded"), "false");
  assert.deepEqual(await sort().locator("option").allTextContents(), w.sorts);
  await filtersButton().click();
  assert.equal(await filtersButton().getAttribute("aria-expanded"), "true");
  assert.deepEqual(await options(w.type), w.types);
  // Each value once, whatever its spelling, and only those of the view.
  assert.deepEqual(await options(w.category), ["Alle", "Krimi", "Roman", "Sachbuch"]);
  assert.deepEqual(await options(w.location), ["Alle", "Jugendregal", "Keller", "Regal 2"]);
  assert.deepEqual(await options(w.language), ["Alle", "French", "German"]);
  // Closing the row again while nothing in it is set.
  await filtersButton().click();
  assert.equal(await row().count(), 0);
  await openRow();
  await select(w.category).selectOption("Krimi");
  await listed(["Zehn", "Zwölf", "Vierzehn", "Verliehen", "Ohne Alter A"], "both spellings");
  // A set filter keeps its row.
  await filtersButton().click();
  assert.equal(await row().count(), 1);
  assert.equal(await filtersButton().getAttribute("aria-expanded"), "true");

  // A crime story for a twelve-year-old that is available now.
  await age().fill("12");
  await available().check();
  await listed(["Zehn", "Zwölf"]);
  assert.ok((await header()).startsWith(w.shown(2)), await header());
  assert.ok((await header()).includes(w.hidden(1)), "the available crime story without an age");
  await available().uncheck();
  await listed(["Zehn", "Zwölf", "Verliehen"], "from 10 and 12, not 14");
  assert.ok((await header()).includes(w.hidden(1)));
  // Without an age set, media with and without one are listed and nothing is counted.
  await age().fill("");
  assert.ok((await titles()).includes("Ohne Alter A"));
  assert.ok(!(await header()).includes("Altersangabe"));

  // Only what the age alone hides counts: not what the search, category, availability or "Not borrowed for" drop.
  await select(w.category).selectOption("");
  await age().fill("12");
  assert.ok((await header()).includes(w.hidden(12)), await header());
  await available().check();
  assert.ok((await header()).includes(w.hidden(11)), "a borrowed medium without an age is not hidden by the age alone");
  await available().uncheck();
  await search().fill("Ohne");
  assert.ok((await header()).includes(w.hidden(2)));
  await listed([]);
  await search().fill("");
  await select(w.category).selectOption("Krimi");
  assert.ok((await header()).includes(w.hidden(1)));
  await unused().check();
  assert.ok(!(await header()).includes("Altersangabe"), "the one without an age is new");
  await listed(["Zehn", "Zwölf"]);
  await unused().uncheck();

  // A change of a filter is announced; typing a search is not.
  const announced = page.locator(".catalog-top [role=status]");
  const region = await announced.elementHandle();
  await age().fill("10");
  assert.equal(await announced.textContent(), await header());
  await search().fill("Fü");
  assert.equal(await announced.textContent(), "", "typing announces nothing");
  await select(w.category).selectOption("Roman");
  assert.equal(await announced.textContent(), await header());
  await search().fill("");
  await clear();
  assert.equal(await announced.textContent(), await header(), "clearing is announced");
  assert.ok(await region.evaluate(element => element.isConnected), "the same region throughout");
  await nav();
  assert.equal(await announced.textContent(), "");
  await openRow();

  // Location and media type.
  assert.deepEqual(await state(), neutral);
  await select(w.location).selectOption("Jugendregal");
  await select(w.type).selectOption("dvd");
  await listed(["Zwölf"]);
  await select(w.location).selectOption("Regal 2");
  await listed(["Vierzehn"]);

  // Clearing all keeps the search and the sort order.
  await clear();
  await sortBy("title");
  await select(w.category).selectOption("Krimi");
  await age().fill("12");
  await available().check();
  await search().fill("Z");
  await listed(["Zehn", "Zwölf"]);
  await clear();
  assert.deepEqual(await state(), { ...neutral, sort: "title" });
  assert.equal(await search().inputValue(), "Z");
  await listed(["Vierzehn", "Zehn", "Zwölf"], "all matches of the search, still by title");
  assert.equal(await clearButtons().count(), 0);
  // Availability alone is a filter to clear too.
  await available().check();
  await clear();
  assert.equal(await available().isChecked(), false);
  await search().fill("");

  // Nothing matches: said, with the way out.
  await sortBy("");
  await search().fill("Zehn");
  await select(w.location).selectOption("Keller");
  await listed([]);
  assert.equal(await page.locator(".empty").textContent(), `${w.nothing}${w.clear}`);
  await page.locator(".empty").getByRole("button", { name: w.clear }).click();
  await listed(["Zehn", "Vierzehn"], "both hold the word");
  // Without a filter the search keeps its own text.
  await search().fill("nirgends");
  assert.equal(await page.locator(".empty").textContent(), "Keine passenden Medien gefunden. Versuche einen anderen Suchbegriff.");
  // With "Not borrowed for", alone and with others, its explanation stays.
  await unused().check();
  for (const category of ["", "Krimi"]) {
    await select(w.category).selectOption(category);
    assert.equal(await page.locator(".empty").textContent(), `${w.unusedNothing}${w.clear}`);
  }
  await page.locator(".empty").getByRole("button", { name: w.clear }).click();
  assert.equal(await unused().isChecked(), false);
  await search().fill("");

  // Turning off only "Not borrowed for" keeps the category and the order; the chosen order replaces the longest unused first.
  await unused().check();
  await listed(["Zehn", "Zwölf"].sort(), "longest unused first: the same date, then by title");
  await select(w.category).selectOption("Krimi");
  await sortBy("author");
  await listed(["Zwölf", "Zehn"], "Ende before Lindgren");
  await sortBy("title");
  await listed(["Zehn", "Zwölf"]);
  await unused().uncheck();
  assert.deepEqual(await state(), { ...neutral, category: "Krimi", sort: "title" });
  await listed(["Ohne Alter A", "Verliehen", "Vierzehn", "Zehn", "Zwölf"]);
  await clear();

  // Sorted by series and by call number, the rows say what the order follows; media without come last.
  await sortBy("series");
  assert.deepEqual((await titles()).slice(0, 4), ["Vierzehn", "Zwölf", "Zehn", "Der Roman der Rose"]);
  assert.equal(await subline("Zwölf"), `S, ${w.volume} 2 · Michael Ende · 1999`);
  assert.equal(await subline("Verliehen"), "");
  await sortBy("callNumber");
  assert.deepEqual((await titles()).slice(0, 3), ["Zwölf", "Vierzehn", "Zehn"]);
  assert.equal(await subline("Zehn"), "Kri C · Astrid Lindgren · 2001");
  await sortBy("year");
  assert.deepEqual((await titles()).slice(0, 2), ["Zwölf", "Zehn"]);
  assert.equal(await subline("Zehn"), "Astrid Lindgren · 2001", "no value in front in other orders");
  await sortBy("number");
  const numbers = await page.locator("tbody td.muted").allTextContents();
  assert.deepEqual(numbers.slice(0, 4), ["100/25", "3/26", "9/26", "10/26"]);
  assert.deepEqual(numbers.slice(-2), ["MB-9", "MB-10"]);

  // Search while sorted: the exact inventory number first, the other matches by title.
  await sortBy("title");
  await search().fill("3/26");
  assert.deepEqual(await page.locator("tbody td.muted").allTextContents(), ["3/26", "23/26"], "exact first, although the other comes first by title");
  await search().fill("9/26");
  await listed(["Vierzehn"]);
  await search().fill("");

  // Filtering and sorting keep the selection.
  await sortBy("");
  await page.getByRole("checkbox", { name: /Sachbuch/ }).check();
  await openRow();
  await select(w.category).selectOption("Krimi");
  await page.getByRole("checkbox", { name: /Zehn/ }).check();
  const selection = page.locator(".selection-bar [role=status]");
  assert.equal(await selection.textContent(), w.selected(2, 1));
  await sortBy("title");
  assert.equal(await selection.textContent(), w.selected(2, 1));
  await clear();
  assert.equal(await selection.textContent(), "2 ausgewählt");

  // Going back from a record keeps filters and order; opening Catalog again resets them.
  await select(w.category).selectOption("Krimi");
  await select(w.location).selectOption("Jugendregal");
  await select(w.language).selectOption("German");
  await select(w.type).selectOption("dvd");
  await age().fill("12");
  await available().check();
  const chosen = { category: "Krimi", location: "Jugendregal", language: "German", type: "dvd", age: "12", sort: "title", available: true, unused: false };
  assert.deepEqual(await state(), chosen);
  await page.getByRole("button", { name: `Zwölf ${w.view}`, exact: true }).click();
  await page.getByRole("button", { name: w.back }).click();
  assert.deepEqual(await state(), chosen);
  await listed(["Zwölf"]);
  await nav();
  assert.equal(await row().count(), 0, "the row is closed again");
  assert.deepEqual(await state(), neutral);
  await filtersButton().click();
  await listed(inOrder);

  // The retired view filters its own values.
  await page.locator(".media-filters").getByRole("button", { name: w.retired, exact: true }).click();
  await openRow();
  assert.deepEqual(await options(w.category), ["Alle", "Alte Karten"]);
  assert.equal(await unused().count(), 0);
  await select(w.category).selectOption("Alte Karten");
  await listed(["Alt ausgesondert"]);
  await page.locator(".media-filters").getByRole("button", { name: w.allMedia, exact: true }).click();
  // The chosen value stays listed although no medium of this view has it.
  assert.equal(await select(w.category).inputValue(), "Alte Karten");
  await listed([]);
  await nav();

  // Matches by title and the like come before those by category, in the standard order; a chosen order and "Not borrowed for" keep theirs.
  await search().fill("Roman");
  await listed(["Der Roman der Rose", ...roman]);
  await sortBy("number");
  assert.equal((await titles()).at(-1), "Der Roman der Rose", "by inventory number");
  await sortBy("");
  await search().fill("");
  await unused().check();
  await listed(["Zehn", "Zwölf"]);
  // The older unused copy matches by location, the newer one by title.
  await close();
  const dated = new DatabaseSync(path);
  dated.prepare("UPDATE parity_catalog_items SET created_at='2009-01-05T12:00:00.000Z', location='Zehnerregal' WHERE title='Zwölf'").run();
  dated.close();
  await open();
  await page.locator("tbody tr").nth(10).waitFor();
  await unused().check();
  await search().fill("Zehn");
  await listed(["Zwölf", "Zehn"], "longest unused first");
  await sortBy("title");
  await listed(["Zehn", "Zwölf"]);
  await unused().uncheck();
  await listed(["Vierzehn", "Zehn", "Zwölf"], "stays by title");
  await sortBy("");
  await listed(["Zehn", "Vierzehn", "Zwölf"], "the titles before the location without the filter");

  // Lending from a person page and the copy picker of an invoice.
  await page.locator(".sidebar nav").getByRole("button", { name: "Personen", exact: true }).click();
  await page.getByRole("button", { name: "Fiktiv Person", exact: true }).click();
  await page.getByLabel("Medium zum Ausleihen suchen").fill("Roman");
  assert.equal(await page.locator(".matches .medium strong").first().textContent(), "Der Roman der Rose");
  await page.locator(".sidebar nav").getByRole("button", { name: "Erwerbung", exact: true }).click();
  await page.getByRole("group", { name: "Bereiche der Erwerbung" }).getByRole("button", { name: "Rechnungen", exact: true }).click();
  await page.getByRole("button", { name: "Neue Rechnung" }).click();
  await page.getByLabel("Vorhandenes Exemplar wählen").or(page.locator(".copy-lines input[type=search]")).first().fill("Roman");
  assert.match(await page.locator(".copy-results li span").first().textContent(), /Der Roman der Rose$/);

  // By keyboard: open the filters, choose, clear.
  await nav();
  await filtersButton().focus();
  await page.keyboard.press("Enter");
  await row().waitFor();
  await page.keyboard.press("Tab");
  assert.ok(await search().evaluate(element => element === document.activeElement), "the search follows the button");
  await page.keyboard.press("Tab");
  assert.ok(await select(w.category).evaluate(element => element === document.activeElement));
  await page.keyboard.press("ArrowDown");
  assert.equal(await select(w.category).inputValue(), "Krimi");
  for (let step = 0; step < 4; step++) await page.keyboard.press("Tab");
  assert.ok(await age().evaluate(element => element === document.activeElement));
  await page.keyboard.type("10");
  await listed(["Zehn", "Verliehen"]);
  await sort().focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await sort().inputValue(), "title");
  await listed(["Verliehen", "Zehn"]);
  await clearButtons().first().focus();
  await page.keyboard.press("Enter");
  assert.deepEqual(await state(), { ...neutral, sort: "title" });

  // In English.
  await nav();
  await page.getByRole("button", { name: "English", exact: true }).click();
  w = words.en;
  assert.deepEqual(await sort().locator("option").allTextContents(), w.sorts);
  await openRow();
  assert.deepEqual(await options(w.type), w.types);
  assert.equal((await options(w.category))[0], w.all);
  await select(w.category).selectOption("Krimi");
  await age().fill("12");
  await available().check();
  assert.ok((await header()).startsWith(w.shown(2)) && (await header()).includes(w.hidden(1)), await header());
  await search().fill("nowhere");
  assert.equal(await page.locator(".empty").textContent(), `${w.nothing}${w.clear}`);
  await unused().check();
  assert.equal(await page.locator(".empty").textContent(), `${w.unusedNothing}${w.clear}`);
  await clear();
  await search().fill("");
  await sortBy("series");
  assert.equal(await subline("Zwölf"), `S, ${w.volume} 2 · Michael Ende · 1999`);
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  console.log(`Catalog list UI passed: filters, age, clearing, empty states, orders, selection, reset, search order, pickers, keyboard, both languages. Disposable profile: ${directory}`);
} finally { await close().catch(() => {}); }
