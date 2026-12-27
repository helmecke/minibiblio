import { _electron as electron } from "playwright";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// The help while adding media, in a disposable profile with fictional data and recorded answers. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-cataloguing-ui-"));
const fixtures = "tests/fixtures/lookup";
// The same answers, with those for one edition held back long enough to leave the form meanwhile.
const recordings = await mkdtemp(join(tmpdir(), "minibiblio-test-answers-"));
await cp(fixtures, recordings, { recursive: true });
/** An English edition. */
const english = "9780141439518";
const index = JSON.parse(await readFile(join(recordings, "index.json"), "utf8"));
for (const [address, answer] of Object.entries(index)) if (address.includes(english)) answer.delay = 1500;
await writeFile(join(recordings, "index.json"), JSON.stringify(index));
/** Images of every language, theme and width, for review by eye. */
const output = resolve("evidence/cataloguing");
await mkdir(output, { recursive: true });
/** The one moment the renderer's clock shows, so that the test cannot straddle midnight. */
const NOW = new Date();
NOW.setHours(12, 0, 0, 0);

const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory, MINIBIBLIO_TEST_LOOKUP: recordings } });
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(NOW);
  await page.locator("tbody tr").first().waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
  const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true }).click();
  const button = name => page.getByRole("button", { name, exact: true }).click();
  const form = page.locator(".parity-form");
  const field = name => form.getByLabel(name, { exact: true });
  const value = name => field(name).inputValue();
  const offers = page.locator(".offer span");
  const add = async (catalog = "Katalog") => { await nav(catalog); await page.locator(".catalog-top .primary").click(); await field("ISBN").waitFor(); };
  const save = async (name = "Speichern") => { await button(name); await form.waitFor({ state: "hidden" }); };
  const records = () => page.evaluate(() => window.library.parity.listCatalog());
  const record = async title => (await records()).find(entry => entry.title === title);
  const finished = () => page.waitForFunction(() => document.querySelector(".isbn-row button").getAttribute("aria-disabled") !== "true");

  // A new medium is preset to the interface language.
  await add();
  assert.equal(await value("Sprache"), "German");
  // A blank form loads no record, so it has none to miss.
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole("alert").count(), 0);
  await field("Titel").fill("Fiktion nur Titel");
  await save();
  assert.equal((await record("Fiktion nur Titel")).language, "German");

  // An untouched preset is replaced by the language a lookup finds, a typed one is not.
  await add();
  await field("ISBN").fill(english);
  await button("Angaben suchen");
  await finished();
  assert.equal(await value("Sprache"), "English");
  await button("Abbrechen");
  await add();
  await field("Sprache").fill("French");
  await field("ISBN").fill("9783551551672");
  await button("Angaben suchen");
  await finished();
  assert.equal(await value("Sprache"), "French");
  assert.ok((await offers.allTextContents()).includes("Gefunden: German"));
  await button("Abbrechen");
  // Typed, even to what the preset was.
  await add();
  await field("Sprache").fill("Deutsch");
  await field("Sprache").fill("German");
  await field("ISBN").fill(english);
  await button("Angaben suchen");
  await finished();
  assert.equal(await value("Sprache"), "German");
  await button("Abbrechen");

  // An open form keeps its value when the interface language changes.
  await add();
  await button("English");
  assert.equal(await value("Language"), "German");
  await button("Cancel");

  await add("Catalog");
  assert.equal(await value("Language"), "English");
  await field("Title").fill("Fiction title only");
  await save("Save");
  assert.equal((await record("Fiction title only")).language, "English");
  await button("Deutsch");

  // Copies with the same ISBN are named: available, on loan and retired, however the ISBN is written.
  const known = page.locator(".known-isbn");
  const lines = () => known.locator("li").evaluateAll(items => items.map(item => [...item.children].map(part => part.textContent.trim())));
  const requests = async () => {
    try { return (await readFile(join(directory, "lookup-requests.log"), "utf8")).trim().split("\n").length; }
    catch (error) { if (error.code === "ENOENT") return 0; throw error; }
  };
  const blank = { author: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available" };
  const create = values => page.evaluate(item => window.library.parity.saveCatalog(item), { ...blank, isbn: "", ...values });
  const number = async id => (await records()).find(entry => entry.id === id).catalog_id;
  const lent = await create({ title: "Fiktion verliehen", isbn: "978-3-551-55167-2" });
  const old = await create({ title: "Fiktion alt", isbn: "3551551677" });
  const free = await create({ title: "Fiktion frei", isbn: "978 3551 551672" });
  await page.evaluate(async ({ lent, old, today }) => {
    await window.library.checkout(lent, "p1");
    await window.library.acquisitions.retire({ itemIds: [old], date: today, reason: "worn_out", note: "" });
  }, { lent, old, today: `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, "0")}-${String(NOW.getDate()).padStart(2, "0")}` });
  const numbers = { lent: await number(lent), old: await number(old), free: await number(free) };
  const german = [[numbers.lent, "Fiktion verliehen", "Ausgeliehen"], [numbers.free, "Fiktion frei", "Verfügbar"], [numbers.old, "Fiktion alt", "Ausgesondert"]];
  const asked = await requests();
  let questions = 0;
  const count = dialog => { questions++; void dialog.dismiss(); };
  page.on("dialog", count);
  await add();
  assert.equal(await known.locator("*").count(), 0, "nothing without an ISBN");
  for (const written of ["9783551551672", "3-551-55167-7", "978 3 551 55167 2"]) {
    await field("ISBN").fill(written);
    await known.getByText("Diese ISBN ist schon im Katalog:").waitFor();
    assert.deepEqual(await lines(), german, written);
    for (const unknown of ["978-3-551-55167", "9783000002007", ""]) {
      await field("ISBN").fill(unknown);
      assert.equal(await known.locator("*").count(), 0, `no notice for "${unknown}"`);
    }
  }
  await field("ISBN").fill("9783551551672");
  assert.deepEqual([await value("Titel"), await value("Autor/in")], ["", ""], "the form stays");
  await button("English");
  await known.getByText("This ISBN is already in the catalog:").waitFor();
  assert.deepEqual((await lines()).map(line => line[2]), ["On loan", "Available", "Retired"]);
  await button("Deutsch");
  // Saving all the same, without a question, gives a copy its own number.
  const before = (await records()).map(entry => entry.catalog_id);
  await field("Titel").fill("Fiktion trotzdem");
  await save();
  const anyway = await record("Fiktion trotzdem");
  assert.equal((await records()).length, before.length + 1);
  assert.ok(!before.includes(anyway.catalog_id));
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(questions, 0);
  page.off("dialog", count);

  // Editing a medium whose ISBN others share shows no notice.
  await nav("Katalog");
  await button("Fiktion frei ansehen");
  await button("Bearbeiten");
  await field("ISBN").waitFor();
  assert.equal(await value("ISBN"), "978 3551 551672");
  await field("ISBN").fill("9783551551672");
  assert.equal(await known.count(), 0);
  await button("Abbrechen");

  // A new copy on an invoice and on a donation is told the same, without a button, and is saved.
  const panel = name => page.getByRole("region", { name, exact: true });
  const section = name => page.getByRole("group", { name: "Bereiche der Erwerbung" }).getByRole("button", { name, exact: true }).click();
  await nav("Erwerbung");
  for (const [area, open, title, submit, copyTitle] of [["Rechnungen", "Neue Rechnung", "Neue Rechnung", "Rechnung speichern", "Fiktion gekauft"], ["Gespendete Medien", "Spende erfassen", "Spende erfassen", "Speichern", "Fiktion geschenkt"]]) {
    await section(area);
    await panel(area).getByRole("button", { name: open, exact: true }).click();
    const acquisition = panel(title);
    if (area === "Rechnungen") await acquisition.getByLabel("Lieferant", { exact: true }).fill("Fiktive Buchhandlung");
    await acquisition.getByRole("button", { name: "Neues Exemplar", exact: true }).click();
    const copy = acquisition.getByRole("group", { name: "Exemplar 1" });
    await copy.getByLabel("ISBN", { exact: true }).fill("978-3-551-55167-2");
    await known.getByText("Diese ISBN ist schon im Katalog:").waitFor();
    assert.deepEqual((await lines())[0], german[0], area);
    const titles = (await lines()).map(line => line[1]);
    assert.ok(german.every(([, name]) => titles.includes(name)) && titles.at(-1) === "Fiktion alt", `${area}: ${titles}`);
    assert.equal(await known.getByRole("button").count(), 0, "no copy button");
    assert.equal(await copy.getByLabel("Titel", { exact: true }).inputValue(), "", "the form stays");
    await copy.getByLabel("Titel", { exact: true }).fill(copyTitle);
    if (area === "Rechnungen") await copy.getByLabel("Preis inkl. MwSt. (€)", { exact: true }).fill("5");
    await acquisition.getByRole("button", { name: submit, exact: true }).click();
    await acquisition.locator("form").waitFor({ state: "hidden" });
    assert.ok(await record(copyTitle), area);
  }

  // A long list, such as a class set, scrolls within its own height, also by keyboard.
  for (let copy = 1; copy <= 30; copy++) await create({ title: `Fiktion Klassensatz ${copy}`, isbn: "9783423282383" });
  await add();
  await field("ISBN").fill("9783423282383");
  const list = known.locator("ul");
  await list.locator("li").nth(29).waitFor({ state: "attached" });
  const measure = () => list.evaluate(element => ({ height: element.getBoundingClientRect().height, content: element.scrollHeight, top: element.scrollTop }));
  const long = await measure();
  assert.ok(long.height <= 160 && long.content > 3 * long.height, JSON.stringify(long));
  const last = list.locator("li").last();
  const visible = async () => {
    const [box, frame] = [await last.boundingBox(), await list.boundingBox()];
    return box.y >= frame.y - 1 && box.y + box.height <= frame.y + frame.height + 1;
  };
  assert.equal(await visible(), false);
  await list.hover();
  await page.mouse.wheel(0, 5000);
  await page.waitForTimeout(300);
  assert.equal(await visible(), true, "by the wheel");
  await list.evaluate(element => { element.scrollTop = 0; });
  await form.getByRole("button", { name: "Angaben suchen" }).focus();
  await page.keyboard.press("Tab");
  assert.equal(await list.evaluate(element => element === document.activeElement), true, "the list takes the focus");
  await page.keyboard.press("End");
  await page.waitForTimeout(300);
  assert.equal(await visible(), true, "by keyboard");
  await button("Abbrechen");
  assert.equal(await requests(), asked, "no request");

  // Category and location offer the values of the current collection, each once and as written.
  for (const [genre, location] of [["Krimi", "Regal 2"], ["krimi", "Regal 1"], ["Krimi", "Regal 1"]]) await create({ title: `Fiktion ${genre} ${location}`, genre, location });
  const discarded = await create({ title: "Fiktion Keller", genre: "Alte Karten", location: "Keller" });
  await page.evaluate(({ discarded, today }) => window.library.acquisitions.retire({ itemIds: [discarded], date: today, reason: "worn_out", note: "" }),
    { discarded, today: `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, "0")}-${String(NOW.getDate()).padStart(2, "0")}` });
  /** The values bound to a field. The popup itself is the browser's. */
  const offered = name => field(name).evaluate(input => [...(input.list?.options ?? [])].map(option => option.value));
  const inUse = key => records().then(entries => entries.filter(entry => entry.id !== discarded && entry[key]).map(entry => entry[key]));
  const stored = JSON.stringify(await records());
  await add();
  for (const [name, key] of [["Kategorie", "genre"], ["Standort", "location"]]) {
    const values = await offered(name);
    assert.deepEqual(values, [...new Set(await inUse(key))].sort((a, b) => a.localeCompare(b, "de")), name);
  }
  assert.deepEqual((await offered("Kategorie")).filter(value => value.toLowerCase() === "krimi"), ["krimi", "Krimi"]);
  assert.deepEqual((await offered("Standort")).filter(value => value.startsWith("Regal ")).slice(0, 2), ["Regal 1", "Regal 2"]);
  assert.ok(!(await offered("Standort")).includes("Keller") && !(await offered("Kategorie")).includes("Alte Karten"), "only on retired copies");
  for (const name of ["Titel", "Autor/in", "Verlag", "Sprache"]) assert.equal(await field(name).getAttribute("list"), null, name);
  assert.equal(JSON.stringify(await records()), stored, "no record changed");
  // Typing offers the matching values and choosing one fills the field. The popup is the browser's own, which only
  // input sent to the window reaches: what Playwright types stays in the page.
  const send = events => app.evaluate(async ({ BrowserWindow }, events) => {
    for (const event of events) { BrowserWindow.getAllWindows()[0].webContents.sendInputEvent(event); await new Promise(done => setTimeout(done, 100)); }
  }, events);
  const key = keyCode => ["keyDown", "keyUp"].map(type => ({ type, keyCode }));
  const box = await field("Standort").boundingBox();
  await send(["mouseDown", "mouseUp"].map(type => ({ type, x: Math.round(box.x + 40), y: Math.round(box.y + box.height / 2), button: "left", clickCount: 1 })));
  await send([..."gal"].flatMap(keyCode => ["keyDown", "char", "keyUp"].map(type => ({ type, keyCode }))));
  await page.waitForTimeout(500);
  assert.equal(await value("Standort"), "gal");
  await send([...key("Down"), ...key("Down"), ...key("Enter")]);
  await page.waitForTimeout(300);
  assert.equal(await value("Standort"), "Regal 2", "the second of the matching values");
  assert.equal(await form.count(), 1, "choosing does not save");
  // Any other text is saved as typed and offered for the next medium.
  await field("Titel").fill("Fiktion neuer Wert");
  await field("Kategorie").fill(" Lyrik & Mehr");
  await save();
  assert.equal((await record("Fiktion neuer Wert")).genre, " Lyrik & Mehr");
  await add();
  assert.ok((await offered("Kategorie")).includes(" Lyrik & Mehr"));
  await button("Abbrechen");

  // Another copy from the item page. The sources: lent and purchased, retired, and one of the German National Library.
  const today = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, "0")}-${String(NOW.getDate()).padStart(2, "0")}`;
  const [own, national, third] = await Promise.all(["cover", "dnb-cover", "cover"].map(name => readFile(join(fixtures, `${name}.jpg`))));
  const details = { title: "Fiktion Quelle", author: "Fiktive Autorin", isbn: english, publisher: "Fiktiver Verlag", year: "2001", description: "Eine erfundene Beschreibung.", genre: "Fiktive Sparte", language: "German", location: "Regal 9", type: "dvd", call_number: "Fik Que", min_age: "12", series: "Fiktive Reihe", series_volume: "2" };
  const source = await create({ ...details, cover: { source: "file", image: own.toString("base64") } });
  await page.evaluate(async ({ source, today }) => {
    await window.library.acquisitions.saveInvoice({ supplier: "Fiktive Buchhandlung", date: today, shipping: 0, note: "", lines: [{ itemId: source, price: 100 }] });
    await window.library.checkout(source, "p1");
  }, { source, today });
  const retiredSource = await create({ ...details, title: "Fiktion ausgemustert", status: "damaged" });
  await page.evaluate(({ id, today }) => window.library.acquisitions.retire({ itemIds: [id], date: today, reason: "worn_out", note: "Fiktiv" }), { id: retiredSource, today });
  const nationalSource = await create({ title: "Fiktion Nationalbibliothek", cover: { source: "dnb", isbn: "9783423282383" } });
  const entry = async id => (await records()).find(item => item.id === id);
  const book = id => page.evaluate(async id => (await window.library.listBooks()).find(item => item.id === id), id);
  /** The page of one record; copies share their title, so it is found by its number. */
  const open = async (id, view) => {
    const number = (await entry(id)).catalog_id;
    await nav("Katalog");
    if (view) await page.locator(".media-filters").getByRole("button", { name: view, exact: true }).click();
    await page.locator("tbody tr").filter({ has: page.getByRole("cell", { name: number, exact: true }) }).locator(".row-arrow").click();
    await page.locator(".detail-head").waitFor();
  };
  const copyButton = page.locator(".detail-actions").getByRole("button", { name: "Weiteres Exemplar", exact: true });
  const heading = form.locator("h2");
  const preview = page.locator(".cover-previews").getByRole("img", { name: "Cover", exact: true });
  const fields = ["Titel", "Autor/in", "ISBN", "Verlag", "Jahr", "Sprache", "Beschreibung", "Kategorie", "Standort", "Signatur", "Empfohlen ab (Alter)", "Reihe", "Band"];
  const keys = ["title", "author", "isbn", "publisher", "year", "language", "description", "genre", "location", "call_number", "min_age", "series", "series_volume"];
  const [type, status] = [form.locator("select").first(), form.locator("select").nth(1)];
  /** The size of the picture the page shows, once it has loaded. */
  const picture = async place => {
    await page.locator(`${place} .cover`).first().scrollIntoViewIfNeeded();
    const image = page.locator(`${place} .cover.shown img`).first();
    await image.waitFor();
    return image.evaluate(element => [element.naturalWidth, element.naturalHeight]);
  };
  /** Saves another copy and gives the record it added. */
  const saveCopy = async () => {
    const before = (await records()).map(item => item.id);
    await save();
    await page.locator(".detail-head").waitFor();
    const added = (await records()).filter(item => !before.includes(item.id));
    assert.equal(added.length, 1);
    return added[0];
  };

  for (const [id, title, view] of [[source, "Fiktion Quelle"], [retiredSource, "Fiktion ausgemustert", "Ausgesondert"]]) {
    await open(id, view);
    const first = await entry(id), firstBook = await book(id);
    await copyButton.press("Enter");
    await field("Titel").waitFor();
    assert.equal(await heading.textContent(), `Weiteres Exemplar von ${first.catalog_id}`);
    assert.deepEqual(await Promise.all(fields.map(value)), keys.map(key => first[key]), title);
    assert.deepEqual([await type.inputValue(), await status.inputValue()], ["dvd", "available"]);
    assert.equal(await field("Titel").evaluate(input => input === document.activeElement), true);
    assert.equal(await form.locator("input[readonly], input:disabled").count(), 0, "all editable");
    const copy = await saveCopy();
    const { id: _, catalog_id, status: state, cover, ...kept } = copy;
    const { id: __, catalog_id: firstNumber, status: firstState, cover: firstCover, ...expected } = first;
    assert.deepEqual(kept, expected);
    assert.notEqual(catalog_id, firstNumber);
    assert.equal(state, "available");
    assert.equal(Boolean(cover), Boolean(firstCover));
    const added = await book(copy.id);
    assert.deepEqual([added.history, added.origin, added.retirement, added.patron], [[], undefined, undefined, undefined]);
    // The page of the new copy, with its number.
    assert.equal(await page.locator(".detail-head h1").textContent(), title);
    assert.ok((await page.locator(".detail-head .eyebrow").textContent()).includes(catalog_id));
    assert.deepEqual([await entry(id), await book(id)], [first, firstBook], "the first one is unchanged");
  }
  assert.ok((await book(source)).origin && (await book(source)).patron && (await book(retiredSource)).retirement, "the sources had a history to leave behind");

  // The status is a default, and the language of the record stays, also against a lookup.
  await open(source);
  await button("English");
  await page.locator(".detail-actions").getByRole("button", { name: "Add another copy", exact: true }).click();
  await field("Title").waitFor();
  assert.equal(await heading.textContent(), `Another copy of ${(await entry(source)).catalog_id}`);
  assert.equal(await value("Language"), "German");
  await button("Deutsch");
  await button("Angaben suchen");
  await finished();
  assert.equal(await value("Sprache"), "German");
  assert.ok((await offers.allTextContents()).includes("Gefunden: English"));
  await status.selectOption("damaged");
  const damaged = await saveCopy();
  assert.deepEqual([damaged.status, (await entry(source)).status], ["damaged", "borrowed"]);

  // The stored cover: shown, and the copy's own, so that removing the first one leaves it.
  await open(source);
  const firstNumberOfSource = (await entry(source)).catalog_id;
  await copyButton.click();
  assert.deepEqual(await picture(".cover-previews"), [120, 180]);
  await field("Titel").fill("Fiktion Zweitbild");
  const kept = await saveCopy();
  assert.equal(kept.cover.source, "file");
  await open(source);
  await copyButton.click();
  await field("Titel").fill("Fiktion ohne Bild");
  await button("Cover entfernen");
  assert.equal(await page.locator(".cover-previews > div").count(), 0);
  assert.equal((await saveCopy()).cover, undefined);
  assert.ok((await entry(source)).cover, "the first one keeps its cover");
  await open(source);
  await copyButton.click();
  await field("Titel").fill("Fiktion anderes Bild");
  const chosen = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: 60, height: 90 });
    canvas.getContext("2d").fillRect(0, 0, 60, 45);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  await page.getByLabel("Bilddatei als Cover").setInputFiles({ name: "fiktion.jpg", mimeType: "image/jpeg", buffer: Buffer.from(chosen, "base64") });
  // The new file takes the place of the old picture, which loads only while in view.
  await page.locator(".cover-previews").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector(".cover-previews img")?.getAttribute("src").startsWith("data:"));
  assert.deepEqual(await picture(".cover-previews"), [60, 90]);
  await saveCopy();
  assert.deepEqual(await picture(".detail-head"), [60, 90]);
  await open(source);
  assert.deepEqual(await picture(".detail-head"), [120, 180], `${firstNumberOfSource} keeps its picture`);
  await button("Bearbeiten");
  await button("Cover entfernen");
  await save();
  await open(kept.id);
  assert.deepEqual(await picture(".detail-head"), [120, 180]);

  // Of the German National Library only the reference is taken over: shown from the internet, in no backup.
  await open(nationalSource);
  await copyButton.click();
  await page.locator(".cover-previews .cover").scrollIntoViewIfNeeded();
  await preview.waitFor();
  assert.equal((await preview.getAttribute("src")).split("?")[0], `minibiblio://app/cover/item/${nationalSource}`);
  assert.deepEqual(await picture(".cover-previews"), [120, 180]);
  await page.getByText("Es wird nicht gespeichert", { exact: false }).waitFor();
  await field("Titel").fill("Fiktion Verweis");
  const reference = await saveCopy();
  assert.equal(reference.cover.source, "dnb");
  assert.deepEqual(await picture(".detail-head"), [120, 180]);
  assert.ok((await readFile(join(directory, "lookup-requests.log"), "utf8")).includes("portal.dnb.de/opac/mvb/cover?isbn=9783423282383"));
  const backup = join(directory, "fiction-backup.sqlite");
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, backup);
  assert.equal(await page.evaluate(() => window.library.parity.backup("de")), true);
  const db = new DatabaseSync(backup, { readOnly: true });
  try {
    assert.deepEqual({ ...db.prepare("SELECT source, isbn, image FROM item_covers WHERE catalog_item_id=?").get(reference.id) }, { source: "dnb", isbn: "9783423282383", image: null });
  } finally { db.close(); }
  const piece = bytes => bytes.subarray(bytes.length >> 1, (bytes.length >> 1) + 64);
  const saved = await readFile(backup);
  assert.ok(!saved.includes(piece(national)), "no picture of the National Library");
  assert.ok(saved.includes(piece(third)), "while a stored picture is found this way");

  // Cancelling adds nothing; only a changed form asks before the search.
  const media = (await records()).length;
  await open(reference.id);
  await copyButton.click();
  await field("Titel").waitFor();
  await button("Abbrechen");
  await page.locator(".detail-head").waitFor();
  assert.equal((await records()).length, media);
  await copyButton.click();
  await field("Titel").waitFor();
  await page.keyboard.press("Control+f");
  await page.locator(".search input").waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "untouched, so no question");
  await open(reference.id);
  await copyButton.click();
  await field("Standort").fill("Regal 2");
  await page.keyboard.press("Control+f");
  await page.getByRole("dialog").waitFor();
  await button("Weiter bearbeiten");
  assert.equal(await value("Standort"), "Regal 2");
  await button("Abbrechen");
  assert.equal((await records()).length, media);
  // After another copy, "add" opens an empty form again.
  await add();
  assert.deepEqual([await heading.textContent(), await value("Titel"), await page.locator(".cover-previews > div").count()], ["Hinzufügen", "", 0]);
  await button("Abbrechen");

  // Across the bridge only a record ID names the source of a cover.
  const refused = await page.evaluate(async item => {
    const outcomes = [];
    for (const coverFrom of [1, "", null, ["x"], "x".repeat(101)]) outcomes.push(await window.library.parity.saveCatalog({ ...item, title: "Fiktion abgelehnt", coverFrom }).then(() => "accepted", error => error.message));
    return outcomes;
  }, { ...blank, isbn: "" });
  assert.ok(refused.every(outcome => outcome.includes("ERR_INPUT")), refused.join(" | "));
  assert.equal(await record("Fiktion abgelehnt"), undefined);

  // From the notice. Imported copies bring their own numbers, so that the one last added that is not retired is
  // neither the first nor the last of the notice.
  const several = "9783150000014", onlyRetired = "9783000002007";
  await page.evaluate(async ({ several, onlyRetired }) => {
    const rows = [["Fiktion zuerst", "20/19", several], ["Fiktion danach", "1/19", several], ["Fiktion zuletzt", "7/19", several], ["Fiktion zuletzt ausgesondert", "30/19", several], ["Fiktion weg früher", "9/18", onlyRetired], ["Fiktion weg später", "2/18", onlyRetired]];
    await window.library.parity.importCsv(new TextEncoder().encode(`title,catalog_id,isbn\n${rows.map(row => row.join(",")).join("\n")}\n`), { duplicate_handling: "skip", default_language: "German" });
  }, { several, onlyRetired });
  const id = async title => (await record(title)).id;
  await page.evaluate(({ ids, today }) => window.library.acquisitions.retire({ itemIds: ids, date: today, reason: "worn_out", note: "" }),
    { ids: [await id("Fiktion zuletzt ausgesondert"), await id("Fiktion weg früher"), await id("Fiktion weg später")], today });
  // A later change to an earlier copy does not make it the last added one.
  await page.evaluate(async id => {
    const item = (await window.library.parity.listCatalog()).find(entry => entry.id === id);
    const { cover, ...rest } = item;
    await window.library.parity.saveCatalog({ ...rest, location: "Regal 1" });
  }, await id("Fiktion zuerst"));
  const questionsAsked = [];
  let accept = false;
  page.on("dialog", dialog => { questionsAsked.push(dialog.message()); void (accept ? dialog.accept() : dialog.dismiss()); });
  const fromNotice = number => known.getByRole("button", { name: `Weiteres Exemplar von ${number}`, exact: true });
  const titleFocused = () => field("Titel").evaluate(input => input === document.activeElement);

  // With only the ISBN entered, the form is filled at once.
  await add();
  await field("ISBN").fill("978-3-15-000001-4");
  await known.locator("li").nth(3).waitFor();
  assert.deepEqual((await lines()).map(line => line[0]), ["1/19", "7/19", "20/19", "30/19"]);
  await fromNotice("7/19").press("Enter");
  await heading.getByText("Weiteres Exemplar von 7/19").waitFor();
  assert.deepEqual([questionsAsked.length, await value("Titel"), await value("ISBN")], [0, "Fiktion zuletzt", several]);
  assert.equal(await titleFocused(), true);
  // The form of another copy names them without the button.
  await known.locator("li").nth(3).waitFor();
  assert.equal(await known.getByRole("button").count(), 0);
  const fromList = await saveCopy();
  assert.equal(fromList.title, "Fiktion zuletzt");
  assert.ok((await page.locator(".detail-head .eyebrow").textContent()).includes(fromList.catalog_id));
  // Only retired ones: the one last added.
  await add();
  await field("ISBN").fill(onlyRetired);
  await fromNotice("2/18").click();
  await heading.getByText("Weiteres Exemplar von 2/18").waitFor();
  assert.equal(await value("Titel"), "Fiktion weg später");
  await button("Abbrechen");
  await add();
  await button("English");
  await field("ISBN").fill(onlyRetired);
  await known.getByRole("button", { name: "Add another copy of 2/18", exact: true }).waitFor();
  await button("Deutsch");
  await button("Abbrechen");

  // Any other input would be replaced, so it is asked for; declining keeps the form, accepting replaces it.
  // The copy just saved is the last added one now.
  const latest = fromList.catalog_id;
  const changes = [
    ["a typed location", () => field("Standort").fill("Fiktives Fach")],
    ["a chosen status", () => status.selectOption("damaged")],
    ["a chosen type", () => type.selectOption("dvd")],
    ["a changed language", () => field("Sprache").fill("French")],
    ["a chosen cover", async () => {
      await page.getByLabel("Bilddatei als Cover").setInputFiles({ name: "fiktion.jpg", mimeType: "image/jpeg", buffer: own });
      await page.getByRole("button", { name: "Cover entfernen" }).waitFor();
    }]
  ];
  for (const [name, change] of changes) {
    await add();
    await field("ISBN").fill(several);
    await change();
    const draft = async () => [await Promise.all(fields.map(value)), await type.inputValue(), await status.inputValue(), await page.locator(".cover-previews > div").count()];
    const before = await draft();
    questionsAsked.length = 0;
    accept = false;
    await fromNotice(latest).click();
    assert.deepEqual(questionsAsked, [`Die bisherigen Eingaben durch die Angaben von Exemplar ${latest} ersetzen?`], name);
    assert.deepEqual([await draft(), await heading.textContent()], [before, "Hinzufügen"], `${name}: declining keeps the form`);
    accept = true;
    await fromNotice(latest).click();
    await heading.getByText(`Weiteres Exemplar von ${latest}`).waitFor();
    assert.equal(await value("Titel"), "Fiktion zuletzt", name);
    assert.deepEqual([await value("Standort"), await value("Sprache"), await type.inputValue(), await status.inputValue(), await page.locator(".cover-previews > div").count()], ["", "German", "book", "available", 0], name);
    assert.equal(await titleFocused(), true);
    await button("Abbrechen");
  }

  // A file still being read is not in the form yet, but would be lost. It is decoded when the test lets it.
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.held = [];
    window.createImageBitmap = async (file, options) => {
      if (file.name?.startsWith("held")) await new Promise(resolve => window.held.push(resolve));
      return decode(file, options);
    };
  });
  await add();
  await field("ISBN").fill(several);
  await page.getByLabel("Bilddatei als Cover").setInputFiles({ name: "held.jpg", mimeType: "image/jpeg", buffer: own });
  await page.waitForFunction(() => window.held.length === 1);
  questionsAsked.length = 0;
  accept = false;
  await fromNotice(latest).click();
  assert.equal(questionsAsked.length, 1, "asked while the file is read");
  assert.deepEqual([await value("ISBN"), await heading.textContent(), await page.locator(".cover-previews > div").count()], [several, "Hinzufügen", 0]);
  await page.evaluate(() => window.held.shift()());
  await page.locator(".cover-previews").scrollIntoViewIfNeeded();
  assert.deepEqual(await picture(".cover-previews"), [120, 180], "the chosen picture follows");
  assert.equal(await value("ISBN"), several);
  await button("Abbrechen");

  // A lookup still running is dropped with the form it was started in.
  await add();
  await field("ISBN").fill(english);
  await button("Angaben suchen");
  await page.locator(".lookup-status p").getByText("Suche läuft…").waitFor();
  questionsAsked.length = 0;
  await known.getByRole("button").click();
  await heading.getByText("Weiteres Exemplar von").waitFor();
  const filled = await Promise.all(fields.map(value));
  assert.deepEqual(filled.slice(1), keys.slice(1).map(key => details[key]), "the details of the existing record");
  await page.waitForTimeout(2500);
  assert.deepEqual(await Promise.all(fields.map(value)), filled);
  assert.deepEqual([await offers.count(), await page.locator(".lookup-status p").count(), questionsAsked.length], [0, 0, 0]);
  await button("Abbrechen");

  // Holds a bridge call back, or makes it fail, until the returned function puts the handler back.
  const intercept = async (channel, how) => {
    await app.evaluate(({ ipcMain }, { channel, how }) => {
      const original = ipcMain._invokeHandlers.get(channel);
      const held = [];
      ipcMain.removeHandler(channel);
      ipcMain.handle(channel, async (...args) => {
        if (how === "fail") throw new Error("fictional failure");
        await new Promise(done => held.push(done));
        return original(...args);
      });
      (globalThis.intercepted ??= {})[channel] = () => {
        ipcMain.removeHandler(channel);
        ipcMain.handle(channel, original);
        for (const done of held) done();
      };
    }, { channel, how });
    return () => app.evaluate((_, channel) => globalThis.intercepted[channel](), channel);
  };
  const titled = async title => (await records()).filter(item => item.title === title).length;
  const savedOnce = async title => {
    for (let tries = 0; tries < 50 && !await titled(title); tries++) await page.waitForTimeout(100);
    // Long enough for the form to act on the answer.
    await page.waitForTimeout(500);
    assert.equal(await titled(title), 1, title);
  };
  const anotherOf = async (id, title) => {
    await open(id);
    await copyButton.click();
    await field("Titel").fill(title);
  };

  // Two new copies on one invoice are each told of their own.
  await nav("Erwerbung");
  await section("Rechnungen");
  await panel("Rechnungen").getByRole("button", { name: "Neue Rechnung", exact: true }).click();
  const invoice = panel("Neue Rechnung");
  for (let line = 0; line < 2; line++) await invoice.getByRole("button", { name: "Neues Exemplar", exact: true }).click();
  const line = number => invoice.getByRole("group", { name: `Exemplar ${number}` });
  await line(1).getByLabel("ISBN", { exact: true }).fill("9783551551672");
  await line(2).getByLabel("ISBN", { exact: true }).fill(onlyRetired);
  for (const [number, title] of [[1, "Fiktion verliehen"], [2, "Fiktion weg später"]]) {
    await line(number).locator(".known-isbn li").filter({ hasText: title }).waitFor();
  }
  assert.equal(await line(1).locator(".known-isbn li").filter({ hasText: "Fiktion weg" }).count(), 0);
  assert.equal(await line(2).locator(".known-isbn li").count(), 2);
  await invoice.getByRole("button", { name: "Abbrechen", exact: true }).click();

  // A double click on Save stores one copy.
  await anotherOf(reference.id, "Fiktion doppelt");
  let restore = await intercept("parity:saveCatalog", "hold");
  await form.getByRole("button", { name: "Speichern", exact: true }).dblclick();
  await restore();
  await savedOnce("Fiktion doppelt");

  // Back from the page of the new copy returns to the place in the list.
  await nav("Katalog");
  const scrolled = () => page.locator("#main").evaluate(main => main.scrollTop);
  const arrow = page.locator("tbody tr .row-arrow").nth(20);
  await arrow.scrollIntoViewIfNeeded();
  const place = await scrolled();
  assert.ok(place > 100, `the list is scrolled: ${place}`);
  await arrow.click();
  await copyButton.click();
  await field("Titel").fill("Fiktion Rückweg");
  await saveCopy();
  await page.locator(".details .back").click();
  await page.locator(".catalog-panel").waitFor();
  assert.equal(await scrolled(), place);

  // A save that ends after the form was left changes nothing on screen.
  await anotherOf(reference.id, "Fiktion unterwegs");
  restore = await intercept("parity:saveCatalog", "hold");
  await button("Speichern");
  await nav("Ausleihe");
  await restore();
  await savedOnce("Fiktion unterwegs");
  assert.equal(await page.locator(".detail-head").count(), 0, "Loans stays");
  assert.equal(await page.locator(".sidebar .nav.active").textContent().then(text => text.trim()), "Ausleihe");
  // Nor does it close a form opened meanwhile.
  await add();
  await field("Titel").fill("Fiktion zuvor");
  restore = await intercept("parity:saveCatalog", "hold");
  await button("Speichern");
  await nav("Katalog");
  await page.locator(".catalog-top .primary").click();
  await field("Titel").fill("Fiktion danach neu");
  await restore();
  await savedOnce("Fiktion zuvor");
  assert.equal(await value("Titel"), "Fiktion danach neu", "the new form stays");
  await button("Abbrechen");

  // The copy is saved but the list cannot be reloaded: said, and not to be saved again.
  await anotherOf(reference.id, "Fiktion ohne Liste");
  restore = await intercept("library:listBooks", "fail");
  await button("Speichern");
  const notListed = page.getByRole("alert").filter({ hasText: "Das neue Exemplar wurde gespeichert, aber die Liste konnte nicht neu geladen werden." });
  await notListed.waitFor();
  assert.equal(await page.getByRole("button", { name: "Speichern", exact: true }).count(), 0, "no second save");
  await page.waitForTimeout(500);
  assert.equal(await notListed.count(), 1, "the message stays");
  assert.equal(await titled("Fiktion ohne Liste"), 1);
  await restore();
  await page.keyboard.press("Control+f");
  await page.locator(".search input").waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "nothing unsaved");

  // The record disappears between the notice and the form of another copy.
  const vanishing = "9783000002038";
  const gone = await create({ title: "Fiktion verschwindet", isbn: vanishing });
  await add();
  await field("ISBN").fill(vanishing);
  await known.getByRole("button").waitFor();
  await page.evaluate(id => window.library.parity.deleteCatalog(id), gone);
  await known.getByRole("button").click();
  await page.getByRole("alert").filter({ hasText: "Dieser Datensatz ist nicht mehr vorhanden." }).waitFor();
  assert.equal(await form.count(), 0);
  await button("Zurück zu Katalog");
  await page.locator(".catalog-panel").waitFor();
  assert.equal(await page.locator("tbody tr").filter({ hasText: "Fiktion verschwindet" }).count(), 0);

  // In both languages and themes and at narrower widths nothing is covered or cut off. The clicks are real ones,
  // which fail on a covered button. The longest title is one without a space to break at.
  const wordy = "9783000002021";
  await create({ title: "Fiktivesdonaudampfschifffahrtsgesellschaftskapitänsmützenverzeichnisnachschlagewerk mit einem sehr langen Titel", isbn: wordy, genre: "Atlas", location: "Regal 1" });
  const words = {
    de: { catalog: "Katalog", acquisitions: "Erwerbung", invoices: "Rechnungen", newInvoice: "Neue Rechnung", newCopy: "Neues Exemplar", copy: "Exemplar 1", another: "Weiteres Exemplar", from: "Weiteres Exemplar von", cancel: "Abbrechen", view: "ansehen", sections: "Bereiche der Erwerbung" },
    en: { catalog: "Catalog", acquisitions: "Acquisitions", invoices: "Invoices", newInvoice: "New invoice", newCopy: "New copy", copy: "Copy 1", another: "Add another copy", from: "Add another copy of", cancel: "Cancel", view: "view", sections: "Acquisition sections" }
  };
  /** Nothing is wider than its place, and the parts of the notice and the item actions are inside the window. */
  const fits = async name => {
    const outside = await page.evaluate(() => {
      const main = document.getElementById("main"), bounds = main.getBoundingClientRect();
      const parts = [...main.querySelectorAll(".known-isbn, .known-isbn *, .detail-actions button, .parity-form h2, .parity-actions button")];
      return [
        ...(main.scrollWidth > main.clientWidth ? [`main scrolls sideways by ${main.scrollWidth - main.clientWidth}`] : []),
        ...parts.filter(part => { const box = part.getBoundingClientRect(); return box.width && (box.left < bounds.left - 1 || box.right > bounds.right + 1 || part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).display !== "inline"); })
          .map(part => `${part.tagName} ${part.textContent.slice(0, 40)}`)
      ];
    });
    assert.deepEqual(outside, [], name);
    await page.screenshot({ path: join(output, `${name}.png`), animations: "disabled" });
  };
  /** All thirteen digits of the entered ISBN are visible. */
  const whole = async name => {
    const input = await page.getByLabel("ISBN", { exact: true }).evaluate(element => [element.value.length, element.scrollWidth, element.clientWidth]);
    assert.ok(input[0] === 13 && input[1] <= input[2], `${name}: ISBN cut off ${input}`);
  };
  let images = 0;
  for (const theme of ["light", "dark"]) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    for (const language of ["de", "en"]) {
      const text = words[language];
      if (await page.locator("html").getAttribute("lang") !== language) await page.locator("button.theme").nth(1).click();
      for (const width of [1366, 1050, 900, 701]) {
        const at = screen => `${screen}-${width}-${language}-${theme}`;
        await page.setViewportSize({ width, height: 688 });

        // The item page, with the most actions a medium can have: lent.
        const number = (await entry(source)).catalog_id;
        await nav(text.catalog);
        await page.locator("tbody tr").filter({ has: page.getByRole("cell", { name: number, exact: true }) }).locator(".row-arrow").click();
        await fits(at("item"));
        await page.locator(".detail-actions").getByRole("button", { name: text.another, exact: true }).click();
        await heading.getByText(number).waitFor();
        await known.locator("li").first().waitFor();
        await fits(at("copy"));
        await whole(at("copy"));
        await button(text.cancel);

        // The notice with its button, for a long title.
        await add(text.catalog);
        await field("ISBN").fill(wordy);
        await known.locator("li").waitFor();
        await known.getByRole("button").scrollIntoViewIfNeeded();
        await fits(at("notice"));
        await whole(at("notice"));
        await known.getByRole("button", { name: text.from }).click();
        await heading.locator("xpath=self::*[contains(., '/')]").waitFor();
        await button(text.cancel);

        // A long list beside the other fields of a new copy.
        await nav(text.acquisitions);
        await page.getByRole("group", { name: text.sections }).getByRole("button", { name: text.invoices, exact: true }).click();
        await page.getByRole("button", { name: text.newInvoice, exact: true }).click();
        await page.getByRole("button", { name: text.newCopy, exact: true }).click();
        await page.getByRole("group", { name: text.copy }).getByLabel("ISBN", { exact: true }).fill("9783423282383");
        await known.locator("li").nth(29).waitFor({ state: "attached" });
        await known.scrollIntoViewIfNeeded();
        await fits(at("invoice"));
        await whole(at("invoice"));
        await button(text.cancel);
        images += 4;
      }
    }
  }

  console.log(`Cataloguing UI passed: preset language, ISBN notice, suggestions, another copy, from the notice; ${images} images in ${output}.`);
} finally {
  await app.close();
}
