import { _electron as electron } from "playwright";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Every screen and dialog in both themes at 1366 by 688, with a disposable profile and fictional data.
// Images go to evidence/screenshots/ for review by eye. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const output = resolve("evidence/screenshots");
await mkdir(output, { recursive: true });
for (const name of await readdir(output)) if (name.endsWith(".png")) await rm(join(output, name));

const stamp = "2026-01-02T03:04:05Z";
/** A small export in the legacy format, so that the migration preview can be shown. */
const legacy = {
  format: "minibiblio-legacy", version: 1,
  source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" },
  counts: { catalog_items: 1, patrons: 1, loans: 0, app_settings: 0 },
  data: {
    catalog_items: [{ id: "11111111-1111-4111-8111-111111111111", catalog_id: "1/26", type: "book", title: "Fiktives Altbuch", author: "Test", isbn: null, publisher: null, year: 2020, description: null, genre: null, language: "German", location: null, status: "available", created_at: stamp, updated_at: stamp }],
    patrons: [{ id: "22222222-2222-4222-8222-222222222222", membership_id: "LIB-22", first_name: "Zoë", last_name: "Beispiel", email: null, phone: null, address: null, birthdate: null, status: "active", created_at: stamp, updated_at: stamp }],
    loans: [], app_settings: []
  }
};
const exportFile = join(directory, "fiction-export.json");
await writeFile(exportFile, JSON.stringify(legacy));

// Made-up cover pictures, and recorded answers in place of the internet.
const [ownCover, otherCover] = await Promise.all(["cover", "dnb-cover"].map(async name => (await readFile(`tests/fixtures/lookup/${name}.jpg`)).toString("base64")));
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory, MINIBIBLIO_TEST_LOOKUP: resolve("tests/fixtures/lookup") } });
try {
  const page = await app.firstWindow();
  await page.locator("tbody tr").first().waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, exportFile);
  await page.evaluate(async () => {
    const { parity, acquisitions } = window.library;
    for (const title of ["Sterne", "Wälder", "Wolken", "Wellen", "Gärten", "Alte Karten"]) await parity.saveCatalog({ title: `Fiktion ${title}`, author: "Test", isbn: title === "Sterne" || title === "Alte Karten" ? "9783423282383" : "", publisher: "", year: "2024", description: "", genre: title === "Alte Karten" ? "" : "Atlas", language: "German", location: "", type: "book", status: "available" });
    const year = new Date().getFullYear(), day = `${year}-01-02`;
    await acquisitions.saveMoney({ kind: "opening", date: `${year}-01-01`, amount: 25000, donor: "", note: "Übertrag" });
    await acquisitions.saveMoney({ kind: "donation", date: day, amount: 5000, donor: "Fiktive Spenderin", note: "" });
    await acquisitions.saveInvoice({ supplier: "Fiktive Buchhandlung", date: day, shipping: 395, note: "Fiktive Bestellung", lines: [{ copy: { title: "Fiktive Neuerwerbung", author: "Test", type: "book", isbn: "", publisher: "", year: "", language: "German" }, price: 1985 }] });
    await acquisitions.addDonations({ date: day, donor: "Fiktiver Spender", items: [{ copy: { title: "Fiktive Buchspende", author: "Test", type: "book", isbn: "", publisher: "", year: "", language: "German" } }] });
    const old = (await window.library.listBooks()).find(book => book.title === "Fiktion Alte Karten");
    await acquisitions.retire({ itemIds: [old.id], date: day, reason: "worn_out", note: "Fiktiv" });
    // A past loan beside the fixture's current one, for the person page.
    const stars = (await window.library.listBooks()).find(book => book.title === "Fiktion Sterne");
    await window.library.checkout(stars.id, "p1");
    await window.library.returnBook(stars.id);
  });
  // Some media with a cover, stored or from the German National Library, and some without.
  await page.evaluate(async ({ ownCover, otherCover }) => {
    const { parity } = window.library;
    const catalog = await parity.listCatalog();
    for (const [title, cover] of [["Wildes Grün", { source: "file", image: ownCover }], ["Das Haus am Meer", { source: "file", image: otherCover }], ["Fiktion Sterne", { source: "dnb", isbn: "9783423282383" }]]) {
      const item = catalog.find(entry => entry.title === title);
      const volume = title === "Wildes Grün" ? "2" : title === "Das Haus am Meer" ? "1" : "";
      await parity.saveCatalog({ ...item, publisher: "Fiktiver Verlag", location: "Regal 3", cover, call_number: "Sig Fik", min_age: "10", series: volume && "Fiktive Gartenreihe", series_volume: volume });
    }
  }, { ownCover, otherCover });
  await page.reload();
  await page.locator("tbody tr").first().waitFor();

  const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true }).click();
  const button = name => page.getByRole("button", { name, exact: true }).click();
  const view = name => page.locator(".media-filters").getByRole("button", { name, exact: true }).click();
  const open = async title => { await nav("Katalog"); await button(`${title} ansehen`); await page.locator(".detail-head").waitFor(); };
  const closeDialog = async () => { await page.keyboard.press("Escape"); await page.getByRole("dialog").waitFor({ state: "hidden" }); };
  let theme;
  const files = [];
  async function shot(name) {
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    const file = `${name}-${theme}.png`;
    await page.screenshot({ path: join(output, file), animations: "disabled" });
    files.push(file);
  }
  /** The visible page, and the rest of it where it scrolls. */
  async function pages(name) {
    await page.locator("#main").evaluate(main => { main.scrollTop = 0; });
    await shot(name);
    for (let number = 2; number <= 6; number++) {
      const moved = await page.locator("#main").evaluate(main => { const before = main.scrollTop; main.scrollTop += main.clientHeight - 40; return main.scrollTop > before; });
      if (!moved) break;
      await shot(`${name}-part${number}`);
    }
    await page.locator("#main").evaluate(main => { main.scrollTop = 0; });
  }

  for (theme of ["light", "dark"]) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    await nav("Katalog");
    await shot("01-media-all");
    await nav("Ausleihe");
    await shot("02-loans");
    await nav("Katalog");
    await view("Ausgesondert");
    await shot("03-media-retired");

    await open("Wildes Grün");
    await pages("04-item");
    await button("Medium ausleihen");
    await page.getByRole("dialog").waitFor();
    await shot("05-dialog-checkout");
    await page.getByRole("combobox", { name: "Person" }).fill("a");
    await page.locator(".suggestion").first().waitFor();
    await shot("05b-dialog-checkout-suggestions");
    await page.keyboard.press("Escape");
    await page.locator(".suggestion").first().waitFor({ state: "hidden" });
    await closeDialog();
    await button("Aussondern");
    await page.getByRole("dialog").waitFor();
    await shot("06-dialog-retire");
    await closeDialog();
    await button("Bearbeiten");
    await page.locator(".parity form").waitFor();
    await pages("07-catalog-editor");
    // A lookup on a medium with a cover and entries of its own: offers beside the fields, and a found cover.
    await page.getByLabel("ISBN", { exact: true }).fill("9783551551672");
    await button("Angaben suchen");
    // Pictures load when they come into view.
    await page.locator(".cover-previews button").last().scrollIntoViewIfNeeded();
    await page.locator(".cover-previews .cover.shown").nth(1).waitFor();
    await pages("07b-catalog-lookup");
    // A new medium whose ISBN the library has, on the shelf and retired, and another copy of one of them.
    await nav("Katalog");
    await page.locator(".catalog-top .primary").click();
    await page.getByLabel("ISBN", { exact: true }).fill("978-3-423-28238-3");
    await page.locator(".known-isbn li").nth(1).waitFor();
    await pages("07c-catalog-known-isbn");
    await page.locator(".known-isbn button").click();
    await page.getByRole("heading", { name: "Weiteres Exemplar von" }).waitFor();
    await page.locator(".cover-previews").scrollIntoViewIfNeeded();
    await page.locator(".cover-previews .cover.shown").waitFor();
    await pages("07d-catalog-another-copy");

    await open("Zwischen den Zeilen");
    await shot("08-item-overdue");
    await button("Rückgabe erfassen");
    await page.locator(".return-notice").waitFor();
    await shot("09-return-notice");
    // Taken back, so that the other theme finds the loan as it was.
    await page.locator(".return-notice").getByRole("button", { name: "Rückgängig" }).click();
    await page.locator(".return-notice").waitFor({ state: "hidden" });

    await nav("Personen");
    await page.locator(".parity-table tbody tr").first().waitFor();
    await shot("10-patrons");
    await button("Anna Beispiel");
    await page.locator(".person .catalog-panel tbody tr").first().waitFor();
    await pages("10b-person");
    const search = page.getByLabel("Medium zum Ausleihen suchen");
    await search.fill("Fiktion");
    await button("Hinzufügen: Fiktion Wolken");
    await button("Hinzufügen: Fiktion Wellen");
    await pages("10c-person-lending");
    await nav("Personen");
    await button("Hinzufügen");
    await pages("11-patron-form");

    await nav("Erwerbung");
    const section = name => page.getByRole("group", { name: "Bereiche der Erwerbung" }).getByRole("button", { name, exact: true }).click();
    const panel = name => page.getByRole("region", { name, exact: true });
    await section("Budget");
    await pages("12-acquisitions-budget");
    await panel("Geldbuchungen").getByRole("button", { name: "Hinzufügen" }).click();
    await pages("13-acquisitions-money-form");
    await section("Rechnungen");
    await pages("14-acquisitions-invoices");
    await button("Neue Rechnung");
    await page.getByRole("button", { name: "Neues Exemplar", exact: false }).click();
    await pages("15-acquisitions-invoice-form");
    const copy = page.getByRole("group", { name: "Exemplar 1" });
    await copy.getByLabel("Titel", { exact: true }).fill("Eigener Titel");
    await copy.getByLabel("ISBN", { exact: true }).fill("9783551551672");
    await copy.getByRole("button", { name: "Angaben suchen" }).click();
    await copy.locator(".cover-previews button").scrollIntoViewIfNeeded();
    await copy.locator(".cover.shown").waitFor();
    await pages("15b-acquisitions-invoice-lookup");
    await section("Gespendete Medien");
    await pages("16-acquisitions-donations");
    await button("Spende erfassen");
    await pages("17-acquisitions-donation-form");
    await section("Jahresabschluss");
    await pages("18-acquisitions-year-closing");

    await nav("Berichte");
    await page.locator(".parity-grid select").nth(1).selectOption({ index: 1 });
    await button("Anzeigen");
    await page.locator(".parity-table").waitFor();
    await pages("19-report-patron");
    await page.locator(".parity-grid select").first().selectOption("yearly");
    await button("Anzeigen");
    await page.getByRole("heading", { name: "Monatliche Ausleihen" }).waitFor();
    await pages("20-report-yearly");

    await nav("CSV-Dateien");
    await shot("21-csv-import");
    await page.getByLabel("CSV-Datei").setInputFiles({ name: "fiktion.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.;Autor\nFiktives Buch;W-1;Test\n;W-2;Ohne Titel\n") });
    await button("Vorschau");
    await page.locator(".parity-table").waitFor();
    await pages("22-csv-preview");

    await nav("Einstellungen");
    await page.getByLabel("Inventarnummernformat").waitFor();
    await pages("23-settings");
    await page.getByLabel("Inventarnummernformat").fill("Fiktiv-{number}");
    await page.keyboard.press("Control+f");
    await page.getByRole("dialog").waitFor();
    await shot("23b-dialog-discard");
    await button("Verwerfen");

    await nav("Migration");
    await shot("24-migration");
    await button("Exportdatei auswählen");
    await page.getByRole("heading", { name: "Vorschau" }).waitFor();
    await page.getByLabel(/Ich habe die Vorschau geprüft/).check();
    await pages("25-migration-preview");
  }

  // The filters with the order set, and the shelving details where they are read and entered, in both languages.
  for (theme of ["light", "dark"]) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    for (const [language, words, other] of [
      ["de", { catalog: "Katalog", filters: "Filter", age: "Geeignet für Alter", sort: "Sortierung", view: "ansehen", edit: "Bearbeiten", cancel: "Abbrechen" }, "English"],
      ["en", { catalog: "Catalog", filters: "Filters", age: "Suitable for age", sort: "Sort by", view: "view", edit: "Edit", cancel: "Cancel" }, "Deutsch"]
    ]) {
      await nav(words.catalog);
      await button(words.filters);
      await shot(`26-media-filter-row-${language}`);
      await page.getByRole("spinbutton", { name: words.age }).fill("12");
      await page.getByRole("combobox", { name: words.sort, exact: true }).selectOption("series");
      await shot(`27-media-filtered-${language}`);
      await button(`Wildes Grün ${words.view}`);
      await page.locator(".detail-head").waitFor();
      await pages(`28-item-details-${language}`);
      await button(words.edit);
      await page.locator(".parity form").waitFor();
      await page.locator(".cover-previews").scrollIntoViewIfNeeded();
      await page.locator(".cover-previews .cover.shown").first().waitFor();
      await pages(`29-catalog-details-${language}`);
      await button(words.cancel);
      await button(other);
    }
  }

  // Editing several media: what to change and the review of it, with a copy on loan among the selected.
  for (theme of ["light", "dark"]) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    for (const [language, words, other] of [
      ["de", { catalog: "Katalog", all: "Angezeigte auswählen", edit: "Bearbeiten", category: "Kategorie", location: "Standort", next: "Weiter", labels: "Etiketten" }, "English"],
      ["en", { catalog: "Catalog", all: "Select all shown", edit: "Edit", category: "Category", location: "Location", next: "Continue", labels: "Labels" }, "Deutsch"]
    ]) {
      await nav(words.catalog);
      await button(words.all);
      await shot(`31-media-selected-${language}`);
      await button(words.edit);
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("combobox", { name: words.category, exact: true }).selectOption("set");
      await dialog.locator("input[list]").fill("Atlas");
      await dialog.getByRole("combobox", { name: words.location, exact: true }).selectOption("clear");
      await shot(`32-dialog-edit-several-${language}`);
      await dialog.getByRole("button", { name: words.next, exact: true }).click();
      await dialog.locator(".edit-summary").waitFor();
      await shot(`33-dialog-edit-review-${language}`);
      // A long review scrolls over the page.
      const rest = await dialog.locator(".dialog-actions").evaluate(actions => { const below = actions.getBoundingClientRect().bottom > innerHeight; actions.scrollIntoView({ block: "end" }); return below; });
      if (rest) await shot(`33-dialog-edit-review-${language}-part2`);
      await closeDialog();
      // Labels for the same selection: spine labels name the copies without a call number.
      await button(words.labels);
      await shot(`34-dialog-labels-spine-${language}`);
      await dialog.locator("select").first().selectOption("barcode");
      await shot(`35-dialog-labels-barcode-${language}`);
      await closeDialog();
      await button(other);
    }
  }

  // Stocktaking: every view, at the usual window and at narrow ones.
  const numbers = await page.evaluate(async () => Object.fromEntries((await window.library.parity.listCatalog()).map(entry => [entry.title, entry.catalog_id])));
  const question = () => page.getByRole("dialog");
  for (theme of ["light", "dark"]) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    for (const [language, words, other] of [
      ["de", { nav: "Inventur", start: "Inventur starten", notSeen: "Noch nicht gesehen", onLoan: "Ausgeliehen", scan: "Erfassen", finish: "Abschließen", all: "Alle auswählen", finishNow: "Inventur abschließen", view: /ansehen$/, back: "Zurück" }, "English"],
      ["en", { nav: "Stocktake", start: "Start stocktake", notSeen: "Not yet seen", onLoan: "On loan", scan: "Scan", finish: "Finish", all: "Select all", finishNow: "Finish stocktake", view: /^View/, back: "Back" }, "Deutsch"]
    ]) {
      for (const width of [1366, 1050, 900, 701]) {
        await page.setViewportSize({ width, height: 688 });
        const suffix = `${language}-${width}`;
        await nav(words.nav);
        await button(words.start);
        await page.locator(".scan-form input").waitFor();
        for (const entry of [numbers["Wildes Grün"], numbers["Wildes Grün"], "99/99", numbers["Fiktion Wälder"]]) {
          await page.keyboard.type(entry);
          await page.keyboard.press("Enter");
        }
        // A copy on loan last, so that the large outcome shows a warning.
        await page.keyboard.type(await page.evaluate(async () => (await window.library.stocktake.overview()).running.onLoan[0].number));
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => document.querySelectorAll(".earlier-outcomes li").length === 4);
        await pages(`36-stocktake-scan-${suffix}`);
        const tab = name => page.locator(".parity-tabs").getByRole("button", { name, exact: true });
        for (const [key, name] of [["not-seen", words.notSeen], ["on-loan", words.onLoan]]) {
          await tab(name).click();
          await page.locator('.parity-tabs button[aria-pressed="true"]').getByText(name, { exact: true }).waitFor();
          await pages(`37-stocktake-${key}-${suffix}`);
        }
        await button(words.finish);
        await button(words.all);
        await pages(`38-stocktake-finishing-${suffix}`);
        // Back, and finish with nothing chosen, so that the library stays as it is.
        await button(words.back);
        await button(words.finish);
        await button(words.finishNow);
        await question().waitFor();
        await pages(`38-stocktake-question-${suffix}`);
        await question().locator("button.secondary").click();
        await page.getByRole("button", { name: words.start, exact: true }).waitFor();
        await pages(`39-stocktake-start-${suffix}`);
        await page.getByRole("button", { name: words.view }).first().click();
        await page.locator(".totals").waitFor();
        await page.getByText(/^(Wird geladen|Loading)…$/).waitFor({ state: "detached" });
        await pages(`40-stocktake-result-${suffix}`);
        await button(words.back);
      }
      await page.setViewportSize({ width: 1366, height: 688 });
      await button(other);
    }
  }

  // Last, because of the clock: four years ahead, so that today's media count as not borrowed for three.
  const later = new Date();
  later.setFullYear(later.getFullYear() + 4);
  await page.clock.setFixedTime(later);
  for (theme of ["light", "dark"]) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    for (const [language, catalog, filter, other] of [["de", "Katalog", "Nicht ausgeliehen seit", "English"], ["en", "Catalog", "Not borrowed for", "Deutsch"]]) {
      await nav(catalog);
      await page.getByRole("checkbox", { name: filter }).check();
      await page.locator("tbody input[type=checkbox]").first().check();
      await shot(`30-media-unused-${language}`);
      await button(other);
    }
  }
  console.log(`${files.length} images in ${output}:\n${files.join("\n")}\nDisposable profile: ${directory}`);
} finally { await app.close().catch(() => {}); }
