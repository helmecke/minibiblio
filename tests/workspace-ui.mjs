import { _electron as electron } from "playwright";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// Look and layout of the workspace in a disposable profile with fictional data. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
let app, page;
async function open() {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  await page.locator("tbody tr").first().waitFor();
}

/** Both bundled typefaces load from the application, without a request elsewhere or a CSP violation. */
async function typefaces() {
  const requests = [], violations = [];
  page.on("request", request => requests.push(request.url()));
  page.on("console", message => { if (/Content Security Policy/i.test(message.text())) violations.push(message.text()); });
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", event => window.violations.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  await page.reload();
  await page.locator("tbody tr").first().waitFor();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(face => face.status === "loaded").map(face => face.family.replaceAll('"', ""));
  });
  assert.ok(loaded.includes("Public Sans Variable"), `Public Sans is loaded: ${loaded}`);
  assert.ok(loaded.includes("Source Serif 4 Variable"), `Source Serif 4 is loaded: ${loaded}`);
  assert.ok(requests.some(url => url.endsWith(".woff2")), "the fonts are files of the application");
  assert.deepEqual(requests.filter(url => !url.startsWith("minibiblio://")), []);
  assert.deepEqual([...violations, ...await page.evaluate(() => window.violations)], []);
  const styles = (await readdir("dist/assets")).filter(name => name.endsWith(".css"));
  assert.ok(styles.length);
  for (const name of styles) assert.ok(!(await readFile(join("dist/assets", name), "utf8")).includes("data:font"), `${name} inlines no font`);
  for (const name of ["PublicSans-OFL.txt", "SourceSerif4-OFL.txt"]) assert.match(await readFile(join("dist/licenses", name), "utf8"), /SIL Open Font License/i);
}

const themes = ["light", "dark"];
async function setTheme(theme) {
  if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
  assert.equal(await page.locator(".app").getAttribute("data-theme"), theme);
}
/** Contrast of an element's computed text colour against the background it is drawn on. */
const contrast = locator => locator.evaluate(element => {
  const channels = colour => colour.match(/[\d.]+/g).map(Number);
  let ground = element;
  while (ground && channels(getComputedStyle(ground).backgroundColor)[3] === 0) ground = ground.parentElement;
  const luminance = colour => {
    const [r, g, b] = channels(colour).slice(0, 3).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [getComputedStyle(element).color, getComputedStyle(ground).backgroundColor].map(luminance).sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
});

/** Token pairs cannot show which tokens a rule combines, so the real buttons are measured too. */
async function readableActions() {
  for (const theme of themes) {
    await setTheme(theme);
    for (const [name, locator] of [["primary button", page.locator(".catalog-top .primary")], ["active sidebar entry", page.locator(".sidebar .nav.active")]]) {
      const value = await contrast(locator);
      assert.ok(value >= 4.5, `${theme}: ${name} has ${value.toFixed(2)}:1`);
    }
  }
  await setTheme("light");
}

const nav = name => page.locator(".sidebar nav").getByRole("button", { name }).click();
const computed = (selector, property) => page.locator(selector).first().evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
const paper = {
  light: { page: "rgb(247, 245, 240)", panel: "rgb(255, 255, 255)", text: "rgb(29, 28, 25)", accent: "rgb(42, 74, 124)" },
  dark: { page: "rgb(22, 21, 18)", panel: "rgb(31, 30, 26)", text: "rgb(236, 233, 225)", accent: "rgb(157, 185, 232)" }
};
async function corners(selectors) {
  for (const selector of selectors) {
    const radius = parseFloat(await computed(selector, "border-top-left-radius"));
    assert.ok(radius <= 4, `${selector} has ${radius}px corners`);
  }
}

/** Off-white page, white panels, ink, one accent, serif titles and thin rules, and the dark counterpart. */
async function paperLook() {
  for (const theme of themes) {
    await setTheme(theme);
    const expected = paper[theme];
    await nav("Katalog");
    assert.equal(await computed(".app", "background-color"), expected.page);
    assert.equal(await computed(".app", "color"), expected.text);
    assert.equal(await computed(".catalog-panel", "background-color"), expected.panel);
    assert.equal(await computed(".catalog-top .primary", "background-color"), expected.accent);
    assert.equal(await computed(".sidebar .nav.active", "color"), expected.accent);
    for (const selector of [".catalog-top h2", ".book-link strong"]) assert.match(await computed(selector, "font-family"), /^"Source Serif 4 Variable"/, selector);
    for (const selector of ["body", "td", ".sidebar .nav", ".catalog-top .primary"]) assert.match(await computed(selector, "font-family"), /^"Public Sans Variable"/, selector);
    assert.equal(await computed("tbody td", "border-top-width"), "1px");
    assert.equal(await computed(".catalog-panel", "border-bottom-width"), "1px");
    assert.equal(await computed(".sidebar", "border-right-width"), "1px");
    await corners([".catalog-top .primary", ".search", ".sidebar .nav", ".status"]);

    await page.locator(".book-link").first().click();
    assert.match(await computed(".detail-head h1", "font-family"), /^"Source Serif 4 Variable"/);
    assert.equal(await computed(".panel", "background-color"), expected.panel);
    assert.equal(await computed(".panel", "border-bottom-width"), "1px");
    await page.locator(".detail-head .primary").click();
    await page.getByRole("dialog").waitFor();
    assert.equal(await computed(".dialog", "background-color"), expected.panel);
    assert.equal(await computed(".dialog", "color"), expected.text);
    assert.match(await computed(".dialog h2", "font-family"), /^"Source Serif 4 Variable"/);
    assert.notEqual(await computed(".dialog", "box-shadow"), "none", "dialogs float");
    await corners([".dialog", ".dialog select", ".dialog textarea", ".dialog .secondary"]);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });

    await nav("Personen");
    await page.locator(".parity-panel").waitFor();
    assert.equal(await computed(".parity-panel", "background-color"), expected.panel);
    assert.equal(await computed(".parity-panel", "box-shadow"), "none", "only floating layers have a shadow");
    await corners([".parity-toolbar > button", ".parity-toolbar input"]);
  }
  await setTheme("light");
}

/** Keyboard focus is outlined on every kind of control, in both themes. */
async function focusOutline() {
  for (const theme of themes) {
    await setTheme(theme);
    await nav("Personen");
    await page.locator(".parity-toolbar > button").click();
    for (const selector of [".sidebar .nav.active", ".parity-toolbar > button", ".parity-form input", ".parity-form select"]) {
      const control = page.locator(selector).first();
      // Leaving and returning by keyboard makes the browser treat the focus as keyboard focus.
      await control.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      assert.ok(await control.evaluate(element => element === document.activeElement), selector);
      assert.equal(await computed(selector, "outline-width"), "3px", `${theme}: ${selector}`);
      assert.equal(await computed(selector, "outline-style"), "solid", `${theme}: ${selector}`);
      assert.equal(await computed(selector, "outline-color"), paper[theme].accent, `${theme}: ${selector}`);
    }
  }
  await setTheme("light");
}

const rem = 16, form = 46 * rem, item = 52 * rem;
/** Width of an element, and of the space its container offers it. */
const widths = locator => locator.first().evaluate(element => {
  const parent = element.parentElement, style = getComputedStyle(parent);
  return [element.getBoundingClientRect().width, parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)];
});
async function limited(locator, maximum, label) {
  await locator.first().waitFor();
  const [width, available] = await widths(locator);
  assert.ok(width <= maximum + 1, `${label} is ${width}px wide`);
  assert.ok(width >= Math.min(maximum, available) - 1, `${label} is only ${width}px wide`);
}
/** Spans the workspace, but for the padding of the panel it sits in. */
async function spans(locator, label) {
  await locator.first().waitFor();
  const [width, main] = await Promise.all([locator.first().evaluate(element => element.getBoundingClientRect().width), page.locator("#main").evaluate(element => element.clientWidth)]);
  assert.ok(width >= main - 50, `${label} is ${width}px of ${main}px`);
}
/** Nothing is wider than the workspace; tables scroll inside their own frame. */
async function fits(label) {
  const outside = await page.locator("#main").evaluate(main => {
    const right = main.getBoundingClientRect().right;
    const found = [...main.querySelectorAll("*")].filter(element => !element.closest(".table-wrap, .parity-table, .sr-only") && element.getBoundingClientRect().right > right + 1);
    return found.map(element => element.outerHTML.slice(0, 80));
  });
  assert.deepEqual(outside, [], label);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${label}: the page does not scroll sideways`);
}

/** Every item page and form stops at the reading width, every list and table spans the workspace. */
async function readingWidth() {
  for (const [width, check] of [
    [1600, async (locator, maximum, label) => limited(locator, maximum, label)],
    [620, async (locator, maximum, label) => { await locator.first().waitFor(); await fits(label); }]
  ]) {
    const wide = width === 1600;
    const span = async (locator, label) => wide ? spans(locator, label) : fits(label);
    await page.setViewportSize({ width, height: 800 });
    await nav("Katalog");
    await span(page.locator(".catalog-panel"), "media list");
    await page.locator(".book-link").first().click();
    await check(page.locator(".details"), item, "item page");
    await page.getByRole("button", { name: "Bearbeiten" }).click();
    await check(page.locator(".parity form"), form, "catalog editor");

    await nav("Personen");
    await span(page.locator(".parity-table table"), "patron list");
    await page.locator(".parity-toolbar > button").click();
    await check(page.locator(".parity form"), form, "patron form");
    await span(page.locator(".parity-table table"), "patron list below the form");

    await nav("Einstellungen");
    await check(page.locator(".parity form"), form, "settings");

    await nav("CSV-Import");
    await check(page.locator(".parity .reading"), form, "CSV file");
    await page.getByLabel("CSV-Datei").setInputFiles({ name: "fiction.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.;Autor\nFiktives Buch;W-1;Test\n") });
    await page.getByRole("button", { name: "Vorschau", exact: true }).click();
    await span(page.locator(".parity-table table"), "CSV preview");
    await check(page.locator(".parity .reading").nth(1), form, "CSV options");

    await nav("Berichte");
    await check(page.locator(".parity .reading"), form, "report options");
    await page.locator(".parity-grid select").nth(1).selectOption({ index: 1 });
    await page.getByRole("button", { name: "Anzeigen", exact: true }).click();
    await span(page.locator(".parity-table table"), "patron report");
    await page.locator(".parity-grid select").first().selectOption("yearly");
    await page.getByRole("button", { name: "Anzeigen", exact: true }).click();
    await span(page.getByRole("heading", { name: "Monatliche Ausleihen" }), "yearly report");

    await nav("Migration");
    await check(page.locator(".panel .reading"), form, "migration");

    await nav("Erwerbung");
    const section = name => page.getByRole("group", { name: "Bereiche der Erwerbung" }).getByRole("button", { name, exact: true }).click();
    const panel = name => page.getByRole("region", { name, exact: true });
    await section("Budget");
    await panel("Geldbuchungen").getByRole("button", { name: "Hinzufügen" }).click();
    await check(panel("Geldbuchungen").locator("form"), form, "money form");
    await span(panel("Geldbuchungen").locator("table"), "money entries below the form");
    await section("Rechnungen");
    await span(panel("Rechnungen").locator("table"), "invoices");
    await page.getByRole("button", { name: "Neue Rechnung" }).click();
    await page.getByRole("button", { name: "Neues Medium", exact: false }).click();
    await check(panel("Neue Rechnung").locator("form"), form, "invoice form");
    await span(panel("Rechnungen").locator("table"), "invoices below the form");
    await section("Gespendete Medien");
    await page.getByRole("button", { name: "Spende erfassen" }).click();
    await check(panel("Spende erfassen").locator("form"), form, "donation form");
    await span(panel("Gespendete Medien").locator("table"), "donations below the form");
    await section("Jahresabschluss");
    await check(panel("Jahresübersicht").locator(".reading"), form, "yearly summary");
  }
  await page.setViewportSize({ width: 1366, height: 688 });
}

async function addMedia(titles, genre = "Roman") {
  await page.evaluate(async ({ titles, genre }) => {
    for (const title of titles) await window.library.parity.saveCatalog({ title, author: "Test", isbn: "", publisher: "", year: "2024", description: "", genre, language: "German", location: "", type: "book", status: "available" });
  }, { titles, genre });
  await page.reload();
  await page.locator("tbody tr").first().waitFor();
}
/** Eight media fit a maximized window on a 1366 by 768 screen; a long title is still shown in full. */
async function compactList() {
  await page.setViewportSize({ width: 1366, height: 688 });
  await addMedia(["Sterne", "Wälder", "Wolken", "Wellen", "Gärten", "Berge"].map(name => `Fiktion ${name}`));
  for (const [other, back] of [["English", null], [null, "Deutsch"]]) {
    await nav(back ? "Catalog" : "Katalog");
    assert.ok(await page.locator("tbody tr").count() > 8);
    const visible = await page.locator("#main").evaluate(main => {
      const frame = main.getBoundingClientRect();
      return [...main.querySelectorAll("tbody tr")].filter(row => { const box = row.getBoundingClientRect(); return box.top >= frame.top && box.bottom <= frame.bottom; }).length;
    });
    assert.ok(visible >= 8, `${visible} rows are completely visible`);
    assert.equal(await page.locator(".catalog-panel .cover, .catalog-panel img").count(), 0);
    assert.equal(await page.locator("tbody .spine").count(), await page.locator("tbody tr").count());
    await page.getByRole("button", { name: other ?? back, exact: true }).click();
  }
  const long = "Ein außerordentlich langer fiktiver Titel über die Gärten, Wälder und Flüsse, der unmöglich in eine einzige Zeile passen kann, auch nicht auf einem breiten Bildschirm";
  await addMedia([long]);
  const title = page.locator("tbody .book-link strong").filter({ hasText: "außerordentlich" });
  const shown = await title.evaluate(element => {
    const box = element.getBoundingClientRect(), row = element.closest("tr").getBoundingClientRect(), style = getComputedStyle(element);
    // Nothing hides overflow, and the row grows around every line.
    const clipped = style.overflow !== "visible" || style.textOverflow !== "clip" || element.scrollWidth > element.clientWidth + 1 || box.top < row.top || box.bottom > row.bottom;
    return { text: element.textContent.replaceAll("\n", ""), clipped, lines: box.height / parseFloat(style.lineHeight) };
  });
  assert.equal(shown.text, long);
  assert.ok(!shown.clipped && shown.lines > 1.5, JSON.stringify(shown));
}

/** Spine, title, status and actions come first; every kind of medium keeps its actions. */
async function itemPage() {
  await page.setViewportSize({ width: 1366, height: 688 });
  await nav("Katalog");
  const head = page.locator(".detail-head");
  const actions = async () => (await head.locator(".detail-actions button").allTextContents()).map(text => text.trim());
  const openItem = async title => { await nav("Katalog"); await page.getByRole("button", { name: `${title} ansehen`, exact: true }).click(); };
  const listSize = parseFloat(await computed("tbody .status", "font-size"));
  await openItem("Wildes Grün");
  assert.ok(parseFloat(await computed(".detail-head .status", "font-size")) >= listSize + 4, "the status is larger on the item page");
  assert.deepEqual(await actions(), ["Medium ausleihen", "Bearbeiten", "Aussondern", "Löschen"]);
  assert.match(await head.locator("h1").evaluate(element => getComputedStyle(element).fontFamily), /^"Source Serif 4 Variable"/);
  const layout = await page.evaluate(() => {
    const head = document.querySelector(".detail-head");
    const parts = [".spine", "h1", ".status", ".detail-actions"].map(selector => head.querySelector(selector));
    const later = [document.querySelector(".details .facts"), document.querySelector(".details .history")];
    return {
      inside: parts.every(part => { const box = part.getBoundingClientRect(); return box.width > 0 && box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth; }),
      before: parts.every(part => later.every(other => Boolean(part.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) && part.getBoundingClientRect().bottom <= other.getBoundingClientRect().top)),
      scrolled: document.querySelector("#main").scrollTop,
      covers: document.querySelectorAll(".details .cover, .details img").length
    };
  });
  assert.deepEqual(layout, { inside: true, before: true, scrolled: 0, covers: 0 });
  await openItem("Zwischen den Zeilen");
  assert.deepEqual(await actions(), ["Rückgabe erfassen", "Ausleihe verlängern", "Bearbeiten", "Aussondern", "Löschen"]);
  assert.ok(await head.getByRole("button", { name: "Aussondern" }).isDisabled());
  await openItem("Fiktion Berge");
  await head.getByRole("button", { name: "Aussondern" }).click();
  await page.getByLabel("Grund").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Aussonderung bestätigen" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await actions(), ["Bearbeiten", "Löschen"]);
  assert.ok(await page.getByRole("button", { name: "Aussonderung zurücknehmen" }).isVisible());
}

const edges = {
  light: { field: "rgb(133, 128, 116)", button: "rgb(203, 198, 185)" },
  dark: { field: "rgb(122, 118, 107)", button: "rgb(75, 72, 63)" }
};
/** Views and sections are underlined text; buttons have light borders, fields keep the strong one. */
async function quietControls() {
  const clear = "rgba(0, 0, 0, 0)";
  async function tabs(selector, theme) {
    const [open, other] = [`${selector}[aria-pressed="true"]`, `${selector}[aria-pressed="false"]`];
    for (const tab of [open, other]) {
      assert.equal(await computed(tab, "border-top-width"), "0px", `${theme}: ${tab}`);
      assert.equal(await computed(tab, "border-bottom-width"), "2px", `${theme}: ${tab}`);
      assert.equal(await computed(tab, "background-color"), clear, `${theme}: ${tab}`);
    }
    assert.equal(await computed(open, "border-bottom-color"), paper[theme].accent, `${theme}: ${open}`);
    assert.equal(await computed(other, "border-bottom-color"), clear, `${theme}: ${other}`);
  }
  for (const theme of themes) {
    await setTheme(theme);
    await nav("Katalog");
    await page.mouse.move(0, 0);
    await tabs(".media-filters button", theme);
    assert.equal(await computed(".search", "border-top-color"), edges[theme].field);
    assert.equal(await computed(".selection-bar button", "border-top-color"), edges[theme].button);
    const headers = await page.locator("thead th").evaluateAll(cells => cells.map(cell => getComputedStyle(cell).textTransform));
    assert.deepEqual([...new Set(headers)], ["uppercase"]);
    await nav("Erwerbung");
    await page.locator(".parity-tabs button").first().waitFor();
    await page.mouse.move(0, 0);
    await tabs(".parity-tabs button", theme);
    await nav("Personen");
    assert.equal(await computed(".parity .search", "border-top-color"), edges[theme].field);
    await page.locator(".parity-toolbar > button").click();
    assert.equal(await computed(".parity-form select", "border-top-color"), edges[theme].field);
    assert.equal(await computed(".parity-form .parity-actions button:first-child", "border-top-color"), edges[theme].button);
  }
  await setTheme("light");
}

/** The colour follows the category text alone, in the list and on the item page, also after a restart. */
async function spines() {
  await nav("Katalog");
  await addMedia(["Ohne Kategorie"], "");
  await addMedia(["Neuer Roman"]);
  const colour = title => page.locator("tbody tr", { hasText: title }).locator(".spine").evaluate(element => getComputedStyle(element).backgroundColor);
  const read = async () => {
    const found = {};
    for (const title of ["Zwischen den Zeilen", "Das Haus am Meer", "Neuer Roman", "Wildes Grün", "Eine Karte für morgen", "Ohne Kategorie"]) found[title] = await colour(title);
    return found;
  };
  const colours = await read();
  assert.equal(colours["Neuer Roman"], colours["Zwischen den Zeilen"]);
  assert.equal(colours["Das Haus am Meer"], colours["Zwischen den Zeilen"]);
  assert.ok(new Set(Object.values(colours)).size > 2, JSON.stringify(colours));
  assert.equal(colours["Ohne Kategorie"], "rgb(154, 149, 138)");
  assert.equal(Object.values(colours).filter(value => value === colours["Ohne Kategorie"]).length, 1);
  await app.close();
  await open();
  assert.deepEqual(await read(), colours, "a restart keeps the colours");
  await page.locator(".book-link", { hasText: "Neuer Roman" }).click();
  assert.equal(await computed(".detail-head .spine", "background-color"), colours["Neuer Roman"]);
}

/** The patron form opens above a long list, with its first field focused. */
async function patronForm() {
  await page.setViewportSize({ width: 1366, height: 688 });
  await page.evaluate(async () => {
    for (let number = 1; number <= 30; number++) await window.library.parity.savePatron({ first_name: "Fiktiv", last_name: `Person ${number}`, email: "", phone: "", address: "", birthdate: "", status: "active" });
  });
  await nav("Personen");
  await page.locator(".parity-table tbody tr").nth(29).waitFor();
  const first = page.getByLabel("Vorname", { exact: true });
  const ready = async label => {
    await first.waitFor();
    assert.ok(await first.evaluate(element => element === document.activeElement), `${label}: the first field has focus`);
    const box = await first.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 688, `${label}: the first field is in view`);
    assert.ok(box.y < (await page.locator(".parity-table").boundingBox()).y, `${label}: the form is above the list`);
  };
  await page.locator(".parity-toolbar > button").click();
  await ready("add");
  await page.getByRole("button", { name: "Bearbeiten" }).last().click();
  await ready("edit from the end of the list");
  await page.getByLabel("Nachname", { exact: true }).focus();
  await page.locator(".parity-toolbar > button").click();
  await ready("opened again");
}

/** In a narrow window the language button shows an icon instead of nothing. */
async function languageIcon() {
  await page.setViewportSize({ width: 620, height: 688 });
  const icon = page.getByRole("button", { name: "English", exact: true }).locator("svg");
  const box = await icon.boundingBox();
  assert.ok(box?.width >= 16, JSON.stringify(box));
  await page.setViewportSize({ width: 1366, height: 688 });
}

/** Back, delete and the editor return to the same view, search, filter and scroll position. */
async function returnToList() {
  await page.setViewportSize({ width: 1366, height: 688 });
  await nav("Katalog");
  await addMedia(["Rückweg 1", "Rückweg 2", "Rückweg 3", "Rückweg 4", "Rückweg 5", "Rückweg 6"]);
  const search = page.getByLabel("Medien suchen"), filter = page.getByLabel("Nur verfügbare Medien");
  await search.fill("Test");
  await filter.check();
  const main = page.locator("#main");
  const position = () => main.evaluate(element => Math.round(element.scrollTop));
  const back = () => page.locator(".details .back").click();
  /** Scrolls the list and opens a visible row without letting the click scroll it. */
  async function openFromList() {
    await main.evaluate(element => { element.scrollTop = 180; });
    assert.equal(await position(), 180, "the list is long enough to scroll");
    await page.locator("tbody .book-link").nth(6).evaluate(link => link.click());
    await page.locator(".detail-head").waitFor();
    assert.equal(await position(), 0, "the item page starts at its top");
  }
  async function restored(label) {
    await page.locator(".catalog-panel").waitFor();
    assert.equal(await position(), 180, `${label}: scroll position`);
    assert.equal(await search.inputValue(), "Test", `${label}: search`);
    assert.ok(await filter.isChecked(), `${label}: filter`);
    assert.equal(await page.getByRole("button", { name: "Alle Medien", exact: true }).getAttribute("aria-pressed"), "true", `${label}: view`);
  }
  await openFromList();
  await main.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await back();
  await restored("Back");

  await openFromList();
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await page.locator(".parity form").waitFor();
  await main.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await page.getByRole("button", { name: "Abbrechen" }).click();
  assert.equal(await position(), 0, "the item page after the editor starts at its top");
  await back();
  await restored("after closing the editor");

  await main.evaluate(element => { element.scrollTop = 180; });
  await page.locator(".catalog-top .primary").evaluate(button => button.click());
  await page.locator(".parity form").waitFor();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await restored("after closing the editor for a new item");

  await openFromList();
  const title = await page.locator(".detail-head h1").textContent();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Löschen" }).click();
  await restored("after delete");
  assert.equal(await page.locator("tbody tr", { hasText: title }).count(), 0, "the record is deleted");
  await search.fill("");
  await filter.uncheck();
}

/** The application starts in the catalog search; coming back to the list later leaves the focus alone. */
async function startsInSearch() {
  const search = page.getByLabel("Medien suchen");
  const focused = () => search.evaluate(element => element === document.activeElement);
  assert.ok(await focused(), "the search has focus at start");
  await page.keyboard.type("Wildes");
  assert.equal(await search.inputValue(), "Wildes");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await search.fill("");
  await nav("Personen");
  await nav("Katalog");
  assert.ok(!await focused(), "only the start focuses the search");
}

try {
  await open();
  await startsInSearch();
  await typefaces();
  await readableActions();
  await paperLook();
  await focusOutline();
  await readingWidth();
  await compactList();
  await itemPage();
  await quietControls();
  await spines();
  await patronForm();
  await languageIcon();
  await returnToList();
  console.log(`Workspace UI: start in the search, bundled typefaces, readable actions, paper look, focus outline, reading width, compact list and item page passed, as did tabs and borders, category spines, the patron form, the language icon and returning to the list. Disposable profile: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
