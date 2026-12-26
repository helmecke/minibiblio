import { _electron as electron } from "playwright";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

  console.log("Cataloguing UI passed: preset language, ISBN notice, suggestions.");
} finally {
  await app.close();
}
