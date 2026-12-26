import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// The "Not borrowed for" filter in a disposable profile with fictional data. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-review-"));
let app, page;
async function open() {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.locator("tbody tr").first().waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
}
async function close() {
  const running = app;
  app = undefined;
  if (running) await running.close();
}
/** Only while the application is closed. */
function database(work) {
  const db = new DatabaseSync(join(directory, "MiniBiblio.sqlite"));
  try { return work(db); } finally { db.close(); }
}
/** Local noon a number of months before today, so that no date lies near a period's first day. */
function monthsAgo(months) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(1);
  date.setMonth(date.getMonth() - months);
  return date;
}
const day = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** The first day of a period, as the list names it. */
function boundary(years) {
  const today = day(new Date());
  return `${Number(today.slice(0, 4)) - years}${today.slice(4).replace("-02-29", "-03-01")}`;
}

const words = {
  de: {
    unused: "Nicht ausgeliehen seit", period: "Zeitraum", periods: ["1 Jahr", "2 Jahren", "3 Jahren", "5 Jahren"], available: "Nur verfügbare Medien", search: "Medien suchen",
    never: "Nie ausgeliehen", columns: ["Letzte Ausleihe", "Erfasst am"], hint: date => `Keine Ausleihe seit ${date}. Nur hier erfasste Ausleihen zählen.`,
    empty: "Keine passenden Medien. Neu erfasste oder importierte Medien erscheinen erst nach Ablauf des Zeitraums.",
    all: "Alle Medien", retired: "Ausgesondert", catalog: "Katalog", back: "Zurück zu Katalog", view: "ansehen"
  },
  en: {
    unused: "Not borrowed for", period: "Period", periods: ["1 year", "2 years", "3 years", "5 years"], available: "Only available media", search: "Search items",
    never: "Never lent", columns: ["Last loan", "Added"], hint: date => `No loan since ${date}. Only loans recorded here count.`,
    empty: "No matching items. Newly added or imported media appear only after the period has passed.",
    all: "All media", retired: "Retired", catalog: "Catalog", back: "Back to Catalog", view: "view"
  }
};
const button = name => page.getByRole("button", { name, exact: true });
const view = name => page.locator(".media-filters").getByRole("button", { name, exact: true }).click();
const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true }).click();
const headings = () => page.locator("thead th").evaluateAll(cells => cells.map(cell => cell.textContent));
/** The inventory numbers of the shown rows, in their order. */
const listed = () => page.locator("tbody tr").evaluateAll(rows => rows.map(row => row.querySelector("td.muted").textContent));
const row = number => page.locator("tbody tr", { has: page.locator(`td.muted:text-is("${number}")`) });
/** The two date columns of one row. */
const dates = async number => (await row(number).locator("td").allTextContents()).slice(-3, -1);
const header = () => page.locator(".catalog-top p").textContent();
const books = () => page.evaluate(() => window.library.listBooks());

try {
  await open();
  await page.evaluate(async () => {
    const { parity, acquisitions, checkout, returnBook } = window.library;
    for (const title of ["Alt verliehen", "Vor anderthalb Jahren", "Neu erfasst", "Schon ausgesondert"]) await parity.saveCatalog({ title, author: "Test", isbn: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available" });
    const all = await window.library.listBooks(), id = title => all.find(book => book.title === title).id;
    for (const title of ["Alt verliehen", "Vor anderthalb Jahren"]) { await checkout(id(title), "p1"); await returnBook(id(title)); }
    await acquisitions.retire({ itemIds: [id("Schon ausgesondert")], date: new Date().toLocaleDateString("sv"), reason: "lost", note: "" });
  });
  // Nothing has been in this library long enough yet.
  await page.getByRole("checkbox", { name: words.de.unused }).check();
  assert.equal(await page.locator(".empty").textContent(), words.de.empty);
  await close();

  const added = { "MB-00142": monthsAgo(120), "MB-00096": monthsAgo(72), "MB-001": monthsAgo(96), "MB-00119": monthsAgo(48), "MB-00127": monthsAgo(120), "MB-002": monthsAgo(96) };
  const lent = { "MB-001": monthsAgo(54), "MB-00127": monthsAgo(30), "MB-002": monthsAgo(18) };
  database(db => {
    const rename = db.prepare("UPDATE parity_catalog_items SET catalog_id=? WHERE title=?");
    rename.run("MB-001", "Alt verliehen");
    rename.run("MB-002", "Vor anderthalb Jahren");
    // On loan and retired copies are old too, so that only their state keeps them out.
    db.prepare("UPDATE parity_catalog_items SET created_at=? WHERE title<>'Neu erfasst'").run(monthsAgo(120).toISOString());
    const create = db.prepare("UPDATE parity_catalog_items SET created_at=? WHERE catalog_id=?");
    for (const [number, date] of Object.entries(added)) create.run(date.toISOString(), number);
    const lend = db.prepare("UPDATE parity_loans SET checkout_date=? WHERE catalog_item_id=(SELECT id FROM parity_catalog_items WHERE catalog_id=?)");
    for (const [number, date] of Object.entries(lent)) lend.run(date.toISOString(), number);
    db.prepare("UPDATE parity_catalog_items SET status='damaged' WHERE catalog_id='MB-00096'").run();
  });
  const stored = () => database(db => JSON.stringify([db.prepare("SELECT * FROM parity_catalog_items ORDER BY rowid").all(), db.prepare("SELECT * FROM acq_retirements ORDER BY rowid").all()]));
  const before = stored();
  await open();
  const newest = (await books()).find(book => book.title === "Neu erfasst").catalogId;

  const expected = {
    1: ["MB-00142", "MB-00096", "MB-001", "MB-00119", "MB-00127", "MB-002"],
    2: ["MB-00142", "MB-00096", "MB-001", "MB-00119", "MB-00127"],
    3: ["MB-00142", "MB-00096", "MB-001", "MB-00119"],
    5: ["MB-00142", "MB-00096"]
  };
  for (const language of ["de", "en"]) {
    const text = words[language];
    if (language === "en") await button("English").click();
    await nav(text.catalog);
    const toggle = page.getByRole("checkbox", { name: text.unused }), period = page.getByRole("combobox", { name: text.period }), search = page.getByLabel(text.search);

    assert.equal(await toggle.isChecked(), false, "off at first");
    assert.equal(await period.count(), 0);
    const usual = await listed(), plain = await headings();
    await toggle.check();
    assert.equal(await period.inputValue(), language === "de" ? "3" : "2", "3 years preselected, then the period stays as chosen");
    assert.deepEqual(await period.locator("option").allTextContents(), text.periods);
    for (const years of [1, 2, 3, 5]) {
      await period.selectOption(String(years));
      assert.deepEqual(await listed(), expected[years], `${language}: ${years} years`);
      assert.ok((await header()).includes(text.hint(boundary(years))), await header());
    }
    await period.selectOption("3");
    assert.deepEqual((await headings()).slice(-3, -1), text.columns);
    assert.deepEqual(await dates("MB-00142"), [text.never, day(added["MB-00142"])]);
    assert.deepEqual(await dates("MB-001"), [day(lent["MB-001"]), day(added["MB-001"])]);

    await search.fill("MB-001");
    assert.deepEqual(await listed(), ["MB-001", "MB-00142", "MB-00119"], "the exact number first, then longest unused");
    await search.fill("zzz");
    assert.equal(await page.locator(".empty").textContent(), text.empty);
    await search.fill("");
    await page.getByRole("checkbox", { name: text.available }).check();
    assert.deepEqual(await listed(), ["MB-00142", "MB-001", "MB-00119"], "available only");
    await page.getByRole("checkbox", { name: text.available }).uncheck();

    await view(text.retired);
    assert.equal(await toggle.count(), 0, "not in the retired view");
    assert.deepEqual((await headings()).filter(heading => text.columns.includes(heading)), []);
    await view(text.all);

    await toggle.uncheck();
    assert.deepEqual(await listed(), usual, "usual order");
    assert.deepEqual(await headings(), plain);
    await toggle.check();
    await nav(text.catalog);
    assert.equal(await toggle.isChecked(), false, "off after choosing Catalog");

    // A short window, so that the list scrolls.
    await page.setViewportSize({ width: 1366, height: 320 });
    await toggle.check();
    await period.selectOption("2");
    const main = page.locator("#main");
    await main.evaluate(element => { element.scrollTop = element.scrollHeight; });
    const position = await main.evaluate(element => element.scrollTop);
    assert.ok(position > 0);
    const last = (await books()).find(book => book.catalogId === "MB-00127").title;
    await button(`${last} ${text.view}`).click();
    await page.locator(".detail-head").waitFor();
    await button(text.back).click();
    assert.equal(await period.inputValue(), "2");
    assert.deepEqual(await listed(), expected[2]);
    assert.equal(await main.evaluate(element => element.scrollTop), position, "scroll position");
    await page.setViewportSize({ width: 1366, height: 688 });
    await nav(text.catalog);
  }
  await button("Deutsch").click();
  await close();
  assert.equal(stored(), before, "looking changes nothing");
  await open();

  // A selected copy that the filter hides stays selected and counts as not displayed.
  const select = number => row(number).getByRole("checkbox");
  const bar = page.getByRole("group", { name: "Auswahl" });
  const toggle = page.getByRole("checkbox", { name: words.de.unused });
  const period = page.getByRole("combobox", { name: words.de.period });
  await select(newest).check();
  await toggle.check();
  assert.equal(await bar.getByRole("status").textContent(), "1 ausgewählt · 1 davon nicht angezeigt");
  await period.selectOption("5");
  await toggle.uncheck();
  assert.equal(await select(newest).isChecked(), true);
  await toggle.check();
  assert.equal(await bar.getByRole("status").textContent(), "1 ausgewählt · 1 davon nicht angezeigt");
  await bar.getByRole("button", { name: "Auswahl aufheben" }).click();
  await period.selectOption("3");

  await select("MB-00142").check();
  await select("MB-00119").check();
  await bar.getByRole("button", { name: "Aussondern" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.locator(".retire-list li").count(), 2);
  await dialog.getByLabel("Grund").selectOption("outdated");
  await dialog.getByRole("button", { name: "Aussonderung bestätigen" }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await listed(), ["MB-00096", "MB-001"], "retired copies leave the list");
  const retired = (await books()).filter(book => book.retirement?.reason === "outdated");
  assert.deepEqual(retired.map(book => book.catalogId).sort(), ["MB-00119", "MB-00142"]);

  // On 29 February the list names 1 March as the first day of the period.
  await page.clock.setFixedTime(new Date(2028, 1, 29, 12));
  await period.selectOption("1");
  assert.ok((await header()).includes(words.de.hint("2027-03-01")), await header());
  console.log("Collection review UI passed. Disposable profile:", directory);
} finally { await close().catch(() => {}); }
