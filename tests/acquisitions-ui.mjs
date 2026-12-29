import { _electron as electron } from "playwright";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

// Manual Electron run on an isolated profile with fictional data. Native dialogs are replaced.
const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const screenshots = process.env.MINIBIBLIO_SCREENSHOTS ?? join(dir, "screenshots");
await mkdir(screenshots, { recursive: true });
// Recorded answers take the place of the internet.
const launch = (profile = dir, recordings = "tests/fixtures/lookup") => electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: profile, MINIBIBLIO_TEST_LOOKUP: recordings } });
let app = await launch();
let page, ui, accept;
async function connect() {
  page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1400, 1000));
  ui = page.locator(".parity");
  accept = true;
  page.on("dialog", dialog => void (accept ? dialog.accept() : dialog.dismiss()));
}
const shot = name => page.screenshot({ path: join(screenshots, `${name}.png`) });
const sidebar = () => page.locator(".sidebar nav");
const openTool = tool => sidebar().getByRole("button", { name: tool, exact: true }).click();
const acquisitions = () => openTool("Erwerbung");
const panel = name => ui.getByRole("region", { name, exact: true });
const field = (scope, label) => scope.getByLabel(label, { exact: true });
/** A select's label text also holds its options, so it is found by how it starts. */
const choose = (scope, label, option) => scope.locator("label").filter({ hasText: new RegExp(`^${label}`) }).locator("select").selectOption({ label: option });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const balance = () => ui.locator("dd.balance").innerText().then(text => text.replaceAll("\u00a0", " "));
async function addMoney(kind, date, amount, donor) {
  const money = panel("Geldbuchungen");
  await button(money, "Hinzufügen").click();
  await choose(money, "Art", kind);
  await field(money, "Datum").fill(date);
  await field(money, "Betrag (€)").fill(amount);
  if (donor) await field(money, "Spender/in (optional)").fill(donor);
  await button(money, "Speichern").click();
  await money.locator("form").waitFor({ state: "hidden" });
}
const thisYear = new Date().getFullYear();
const seedLimit = new Date().toLocaleDateString("sv-SE");
/** A day of this year, but not after today: the application refuses future dates. */
const day = monthDay => [`${thisYear}-${monthDay}`, seedLimit].sort()[0];

/** Budget: opening balance and money entries, the warning, both languages. */
async function budget() {
  await acquisitions();
  assert.deepEqual((await sidebar().locator("button").allTextContents()).map(text => text.trim()), ["Katalog", "Ausleihe", "Personen", "Erwerbung", "Berichte", "Inventur", "CSV-Dateien", "Einstellungen", "Migration"]);
  assert.equal(await sidebar().getByRole("button", { name: "Erwerbung" }).getAttribute("aria-current"), "page");
  await addMoney("Anfangsbestand", `${day("01-01")}`, "-5,00");
  await ui.locator(".budget-warning", { hasText: "Der Kontostand ist negativ" }).waitFor();
  assert.equal(await balance(), "-5,00 €");
  await addMoney("Geldspende", `${day("01-02")}`, "2,50", "Fiktive Spenderin");
  assert.equal(await balance(), "-2,50 €");
  const headers = name => panel(name).locator("thead th").allTextContents();
  assert.ok((await headers("Geldbuchungen")).includes("Spender/in"));
  await addMoney("Feste Mittel", `${thisYear - 1}-12-31`, "100");
  const money = panel("Geldbuchungen");
  const oldRow = money.locator("tbody tr", { hasText: `${thisYear - 1}-12-31` });
  await oldRow.getByText("Nicht im Kontostand enthalten").waitFor();
  assert.equal(await balance(), "-2,50 €");
  await button(oldRow, "Bearbeiten").click();
  await field(money, "Datum").fill(`${day("01-03")}`);
  await button(money, "Speichern").click();
  await money.locator("form").waitFor({ state: "hidden" });
  assert.equal(await balance(), "97,50 €");
  assert.equal(await ui.locator(".budget-warning").count(), 0);
  accept = false;
  await button(money.locator("tbody tr", { hasText: "Feste Mittel" }), "Löschen").click();
  assert.equal(await money.locator("tbody tr").count(), 3);
  accept = true;
  await button(money.locator("tbody tr", { hasText: "Feste Mittel" }), "Löschen").click();
  await money.locator("tbody tr", { hasText: "Feste Mittel" }).waitFor({ state: "hidden" });
  await button(money, "Hinzufügen").click();
  await field(money, "Betrag (€)").fill("1,234");
  await button(money, "Speichern").click();
  await ui.getByRole("alert").getByText("höchstens zwei Nachkommastellen", { exact: false }).waitFor();
  await choose(money, "Art", "Anfangsbestand");
  await field(money, "Betrag (€)").fill("1");
  await button(money, "Speichern").click();
  await ui.getByRole("alert").getByText("Es gibt bereits einen Anfangsbestand", { exact: false }).waitFor();
  await button(money, "Abbrechen").click();
  // Leaving and returning clears the notice of the refused entry.
  await section("Rechnungen").click();
  await section("Budget").click();
  await shot("budget-de");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await panel("Money entries").locator("tbody tr", { hasText: "Money donation" }).waitFor();
  await panel("Budget").getByText("Invoices including shipping").waitFor();
  assert.equal((await ui.locator("dd.balance").innerText()).trim(), "-€2.50");
  await ui.locator(".budget-warning", { hasText: "the balance is negative" }).waitFor();
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  // Start the following parts from a positive balance.
  await addMoney("Feste Mittel", `${day("01-03")}`, "102,50");
  assert.equal(await balance(), "100,00 €");
}

const section = name => button(ui.getByRole("group", { name: "Bereiche der Erwerbung" }), name);
const books = () => page.evaluate(() => window.library.listBooks());
const book = async title => (await books()).find(entry => entry.title === title);
async function showCatalog() { await sidebar().getByRole("button", { name: /Katalog|Catalog/ }).click(); }
/** The catalog record of one copy, from the list of all media. */
async function openRecord(title) {
  await showCatalog();
  await button(page, `${title} ansehen`).click();
  await page.locator(".detail-head").waitFor();
}
const origin = () => page.locator(".facts div", { hasText: "Herkunft" }).locator("strong").innerText().then(text => text.replaceAll("\u00a0", " "));
async function pick(form, query, title) {
  await field(form, "Vorhandenes Exemplar suchen").fill(query);
  await button(form, `${title} hinzufügen`).click();
}

/** Invoices: one save creates a new copy and links an existing one; corrections and deletion. */
async function invoices() {
  await openRecord("Wildes Grün");
  assert.equal(await origin(), "Nicht erfasst");
  await acquisitions();
  await section("Rechnungen").click();
  const before = (await books()).length;
  await button(panel("Rechnungen"), "Neue Rechnung").click();
  const form = panel("Neue Rechnung");
  await field(form, "Lieferant").fill("Fiktive Buchhandlung");
  await field(form, "Rechnungsdatum").fill(`${day("02-01")}`);
  await field(form, "Versandkosten (€)").fill("3,95");
  await pick(form, "Wildes", "Wildes Grün");
  await field(form.getByRole("group", { name: "Exemplar 1" }), "Preis inkl. MwSt. (€)").fill("7,50");
  await button(form, "Neues Exemplar").click();
  const added = form.getByRole("group", { name: "Exemplar 2" });
  await field(added, "Titel").fill("Fiktive Neuerwerbung");
  await field(added, "Preis inkl. MwSt. (€)").fill("12,99");
  await section("Budget").click();
  await button(panel("Geldbuchungen"), "Hinzufügen").click();
  await field(panel("Geldbuchungen"), "Betrag (€)").fill("77");
  await section("Rechnungen").click();
  assert.equal(await field(form, "Lieferant").inputValue(), "Fiktive Buchhandlung");
  assert.equal(await field(form.getByRole("group", { name: "Exemplar 2" }), "Titel").inputValue(), "Fiktive Neuerwerbung");
  for (const [price, shipping] of [["-1", "3,95"], ["12,99", "-1"]]) {
    await field(added, "Preis inkl. MwSt. (€)").fill(price);
    await field(form, "Versandkosten (€)").fill(shipping);
    await button(form, "Rechnung speichern").click();
    await ui.getByRole("alert").getByText("von 0 bis 10.000.000 €", { exact: false }).waitFor();
    assert.ok(!(await ui.getByRole("alert").innerText()).includes("größer als null"));
  }
  await field(added, "Preis inkl. MwSt. (€)").fill("12,99");
  await field(form, "Versandkosten (€)").fill("3,95");
  await button(form, "Rechnung speichern").click();
  const saved = panel(`Rechnung: Fiktive Buchhandlung · ${day("02-01")}`);
  await saved.getByText("24,44", { exact: false }).waitFor();
  assert.equal((await books()).length, before + 1);
  assert.equal((await book("Fiktive Neuerwerbung")).status, "available");
  await section("Budget").click();
  await panel("Budget").getByText("24,44", { exact: false }).waitFor();
  assert.equal(await field(panel("Geldbuchungen"), "Betrag (€)").inputValue(), "77");
  await button(panel("Geldbuchungen"), "Abbrechen").click();
  await openRecord("Wildes Grün");
  assert.equal(await origin(), `Gekauft bei Fiktive Buchhandlung, Rechnung vom ${day("02-01")}, 7,50 €`);

  await acquisitions();
  await section("Rechnungen").click();
  await button(ui, `Fiktive Buchhandlung ${day("02-01")} ansehen`).click();
  await button(saved, "Bearbeiten").click();
  const correction = panel("Rechnung bearbeiten");
  await field(correction, "Versandkosten (€)").fill("5");
  await field(correction, "Vorhandenes Exemplar suchen").fill("Wildes");
  await correction.getByText("Kein passendes Exemplar", { exact: false }).waitFor();
  await field(correction, "Vorhandenes Exemplar suchen").fill("");
  await button(correction, "Rechnung speichern").click();
  await saved.getByText("25,49", { exact: false }).waitFor();
  await shot("invoice-de");

  await button(panel("Rechnungen"), "Neue Rechnung").click();
  await field(form, "Lieferant").fill("Fiktiver Versand");
  await button(form, "Neues Exemplar").click();
  await field(form.getByRole("group", { name: "Exemplar 1" }), "Titel").fill("Kurz erworben");
  await field(form.getByRole("group", { name: "Exemplar 1" }), "Preis inkl. MwSt. (€)").fill("150");
  await button(form, "Rechnung speichern").click();
  await ui.locator(".budget-warning").waitFor();
  const doomed = panel(`Rechnung: Fiktiver Versand · ${await today()}`);
  await button(doomed, "Löschen").click();
  await doomed.waitFor({ state: "hidden" });
  assert.equal(await ui.locator(".budget-warning").count(), 0);
  assert.equal((await book("Kurz erworben")).origin, undefined);
}
const today = () => page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });

/** Donated media with and without a donor name. */
async function donations() {
  await acquisitions();
  await section("Gespendete Medien").click();
  const list = panel("Gespendete Medien");
  const form = panel("Spende erfassen");
  await section("Budget").click();
  const before = await balance();
  await section("Gespendete Medien").click();
  await button(list, "Spende erfassen").click();
  await field(form, "Spendendatum").fill(`${day("02-02")}`);
  await pick(form, "Zwischen den Zeilen", "Zwischen den Zeilen");
  await button(form, "Speichern").click();
  await form.waitFor({ state: "hidden" });
  await button(list, "Spende erfassen").click();
  await field(form, "Spendendatum").fill(`${day("02-03")}`);
  await field(form, "Spender/in (optional)").fill("Fiktiver Spender");
  await button(form, "Neues Exemplar").click();
  await field(form.getByRole("group", { name: "Exemplar 1" }), "Titel").fill("Geschenktes Buch");
  await button(form, "Speichern").click();
  await form.waitFor({ state: "hidden" });
  assert.equal(await list.locator("tbody tr").count(), 2);
  const columns = await list.locator("thead th").allTextContents();
  assert.ok(columns.includes("Spender/in") && !columns.join().includes("optional"));
  await openRecord("Zwischen den Zeilen");
  assert.equal(await origin(), `Spende vom ${day("02-02")}`);
  await openRecord("Geschenktes Buch");
  assert.equal(await origin(), `Spende vom ${day("02-03")} von Fiktiver Spender`);
  await acquisitions();
  await section("Budget").click();
  assert.equal(await balance(), before);
  await section("Gespendete Medien").click();
  await button(list.locator("tbody tr", { hasText: "Zwischen den Zeilen" }), "Bearbeiten").click();
  const change = ui.getByRole("region", { name: /^Spende bearbeiten/ });
  await field(change, "Spender/in (optional)").fill("Fiktive Leserin");
  await button(change, "Speichern").click();
  await list.getByText("Fiktive Leserin").waitFor();
  await button(list.locator("tbody tr", { hasText: "Zwischen den Zeilen" }), "Löschen").click();
  await list.getByText("Fiktive Leserin").waitFor({ state: "hidden" });
  assert.equal((await book("Zwischen den Zeilen")).origin, undefined);
}

/** New copies are completed by the ISBN lookup, on invoices and donations. Starts from a fresh library. */
async function lookups() {
  await app.close();
  // The same answers, with those for one edition held back long enough to type meanwhile.
  const recordings = await mkdtemp(join(tmpdir(), "minibiblio-test-answers-"));
  await cp("tests/fixtures/lookup", recordings, { recursive: true });
  const index = JSON.parse(await readFile(join(recordings, "index.json"), "utf8"));
  for (const [address, answer] of Object.entries(index)) if (address.includes("9780141439518")) answer.delay = 1500;
  await writeFile(join(recordings, "index.json"), JSON.stringify(index));
  app = await launch(await mkdtemp(join(tmpdir(), "minibiblio-test-")), recordings);
  await connect();
  await acquisitions();
  await section("Rechnungen").click();
  await button(panel("Rechnungen"), "Neue Rechnung").click();
  const form = panel("Neue Rechnung");
  const copy = number => form.getByRole("group", { name: `Exemplar ${number}` });
  const values = async group => Promise.all(["Titel", "Autor/in", "Verlag", "Jahr", "Sprache"].map(name => field(group, name).inputValue()));
  const found = ["Harry Potter und der Stein der Weisen", "J. K. Rowling", "Carlsen", "1998", "German"];
  for (const number of [1, 2]) {
    await button(form, "Neues Exemplar").click();
    await field(copy(number), "Preis inkl. MwSt. (€)").fill(number === 1 ? "9,99" : "5");
  }
  await field(copy(1), "ISBN").fill("9783551551672");
  await button(copy(1), "Angaben suchen").click();
  await copy(1).getByText("Angaben gefunden.").waitFor();
  const focused = () => page.evaluate(() => document.activeElement.closest("[role=group]")?.getAttribute("aria-label") + " " + document.activeElement.textContent);
  assert.equal(await focused(), "Exemplar 1 Angaben suchen");
  assert.deepEqual(await values(copy(1)), found);
  assert.deepEqual(await values(copy(2)), ["", "", "", "", "German"], "only the looked-up copy is filled");
  assert.deepEqual([await field(copy(1), "Preis inkl. MwSt. (€)").inputValue(), await field(copy(2), "Preis inkl. MwSt. (€)").inputValue()], ["9,99", "5"]);
  await copy(1).getByRole("img", { name: "Cover", exact: true }).waitFor();
  // A rejected invoice stores nothing and keeps what was found.
  const count = (await books()).length;
  await button(form, "Rechnung speichern").click();
  await ui.getByRole("alert").waitFor();
  assert.equal((await books()).length, count);
  assert.deepEqual(await values(copy(1)), found);
  await copy(1).getByRole("img", { name: "Cover", exact: true }).waitFor();
  // The second copy is entered by hand, is offered what differs, and loses the found cover again.
  await field(copy(2), "Titel").fill("Eigener Titel");
  await field(copy(2), "ISBN").fill("9783423282383");
  await button(copy(2), "Angaben suchen").click();
  await copy(2).getByText("Angaben gefunden.").waitFor();
  assert.equal(await field(copy(2), "Titel").inputValue(), "Eigener Titel");
  await copy(2).locator(".offer").getByText("Gefunden: Die Erfindung des Countdowns").waitFor();
  await copy(2).locator(".cover.shown").waitFor();
  await button(copy(2), "Cover entfernen").click();
  assert.equal(await copy(2).locator("img").count(), 0);
  assert.equal(await focused(), "Exemplar 2 Angaben suchen");
  // The search shortcut asks before looked-up input is discarded.
  const asksFirst = async () => {
    await page.keyboard.press("Control+f");
    await dialog().waitFor();
    await button(dialog(), "Weiter bearbeiten").click();
    await dialog().waitFor({ state: "hidden" });
  };
  await asksFirst();
  assert.deepEqual(await values(copy(1)), found);
  // What is typed while a lookup runs stays, in this line and elsewhere.
  await button(form, "Neues Exemplar").click();
  await field(copy(3), "ISBN").fill("9780141439518");
  await button(copy(3), "Angaben suchen").click();
  await copy(3).getByText("Suche läuft…").waitFor();
  await field(copy(3), "Titel").fill("Während der Suche");
  await field(copy(3), "Preis inkl. MwSt. (€)").fill("3");
  await field(copy(2), "Titel").fill("Währenddessen geändert");
  await field(form, "Lieferant").fill("Währenddessen");
  await copy(3).getByText("Angaben gefunden.").waitFor();
  assert.deepEqual([await field(copy(3), "Titel").inputValue(), await field(copy(3), "Preis inkl. MwSt. (€)").inputValue(), await field(copy(3), "Autor/in").inputValue(),
    await field(copy(2), "Titel").inputValue(), await field(form, "Lieferant").inputValue()], ["Während der Suche", "3", "Jane Austen", "Währenddessen geändert", "Währenddessen"]);
  // The preset language of a new copy gives way to the found one.
  assert.equal(await field(copy(3), "Sprache").inputValue(), "English");
  // A new copy that has a cover keeps it, and is offered the found one.
  const coverOf = () => copy(3).locator(".cover-previews > div").first().locator("img").getAttribute("src");
  await copy(3).locator(".cover-previews button").scrollIntoViewIfNeeded();
  await copy(3).locator(".cover.shown").waitFor();
  const kept = await coverOf();
  await field(copy(3), "ISBN").fill("9783423282383");
  await button(copy(3), "Angaben suchen").click();
  await button(copy(3), "Cover übernehmen").waitFor();
  assert.equal(await coverOf(), kept);
  await button(copy(3), "Entfernen").click();
  // A language that staff typed stays.
  await button(form, "Neues Exemplar").click();
  await field(copy(3), "Sprache").fill("French");
  await field(copy(3), "ISBN").fill("9783551551672");
  await button(copy(3), "Angaben suchen").click();
  await copy(3).getByText("Angaben gefunden.").waitFor();
  assert.equal(await field(copy(3), "Sprache").inputValue(), "French");
  await button(copy(3), "Entfernen").click();
  // Two answers that arrive before the form is drawn again both reach their lines. Decoded covers wait for the test.
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.held = [];
    window.createImageBitmap = async (...source) => {
      const bitmap = await decode(...source);
      await new Promise(resolve => window.held.push(resolve));
      return bitmap;
    };
    window.restoreDecode = () => { window.createImageBitmap = decode; };
  });
  for (const number of [3, 4]) {
    await button(form, "Neues Exemplar").click();
    await field(copy(number), "ISBN").fill("9783551551672");
    await button(copy(number), "Angaben suchen").click();
  }
  await page.waitForFunction(() => window.held.length === 2);
  await page.evaluate(() => { window.held.forEach(release => release()); window.restoreDecode(); });
  for (const number of [3, 4]) await copy(number).getByText("Angaben gefunden.").waitFor();
  assert.deepEqual([await values(copy(3)), await values(copy(4))], [found, found]);
  for (const number of [4, 3]) await button(copy(number), "Entfernen").click();
  await field(copy(2), "Titel").fill("Eigener Titel");
  // A removed line drops its running lookup.
  await button(form, "Neues Exemplar").click();
  await field(copy(3), "ISBN").fill("9780141439518");
  await button(copy(3), "Angaben suchen").click();
  await button(copy(3), "Entfernen").click();
  await field(form, "Lieferant").fill("Fiktive Buchhandlung");
  await button(form, "Rechnung speichern").click();
  await panel(`Rechnung: Fiktive Buchhandlung · ${await today()}`).waitFor();
  assert.equal((await books()).length, count + 2);
  const bought = await book(found[0]);
  assert.deepEqual([bought.author, bought.publisher, bought.year, bought.language, bought.isbn, bought.cover?.source], [...found.slice(1), "9783551551672", "openlibrary"]);
  const second = await book("Eigener Titel");
  assert.deepEqual([second.publisher, second.cover], ["dtv", undefined]);

  await section("Gespendete Medien").click();
  await button(panel("Gespendete Medien"), "Spende erfassen").click();
  const gift = panel("Spende erfassen");
  await button(gift, "Neues Exemplar").click();
  const line = gift.getByRole("group", { name: "Exemplar 1" });
  await field(line, "ISBN").fill("9783423282383");
  await button(line, "Angaben suchen").click();
  await line.locator(".cover.shown").waitFor();
  await asksFirst();
  assert.equal(await field(line, "Titel").inputValue(), "Die Erfindung des Countdowns");
  await button(gift, "Speichern").click();
  await gift.waitFor({ state: "hidden" });
  const given = await book("Die Erfindung des Countdowns");
  assert.deepEqual([given.author, given.publisher, given.year, given.language, given.cover?.source, given.origin?.type], ["Daniel Mellem", "dtv", "2020", "German", "dnb", "donation"]);
}

const views = () => page.getByRole("group", { name: /Medienansicht|Media view/ });
const view = name => button(views(), name).click();
const listed = () => page.locator("tbody tr").count();
const search = text => page.getByLabel(/^(Medien suchen|Search items)$/).fill(text);
const dialog = () => page.getByRole("dialog");
async function retireFromRecord(reason, note = "") {
  await button(page.locator(".detail-head"), "Aussondern").click();
  await choose(dialog(), "Grund", reason);
  await field(dialog(), "Notiz").fill(note);
  await button(dialog(), "Aussonderung bestätigen").click();
  await dialog().waitFor({ state: "hidden" });
}

/** Retiring from the record, the retired view and undo, in both languages. */
async function retirement() {
  const onLoan = (await books()).find(entry => entry.patron);
  await openRecord(onLoan.title);
  assert.equal(await button(page.locator(".detail-head"), "Aussondern").isDisabled(), true);

  const before = await book("Wildes Grün");
  assert.ok(before.history.length);
  await openRecord("Wildes Grün");
  await button(page.locator(".detail-head"), "Aussondern").click();
  await dialog().getByText(`${before.catalogId} · Wildes Grün`).waitFor();
  assert.equal(await button(dialog(), "Aussonderung bestätigen").isDisabled(), true);
  await page.keyboard.press("Escape");
  await dialog().waitFor({ state: "hidden" });
  assert.equal((await book("Wildes Grün")).retirement, undefined);
  await retireFromRecord("Verschlissen", "Fiktive Notiz zum Zustand");

  async function checkRetired({ all, loans, retired, label, available, onlyAvailable, checkout, ready, back }) {
    await button(sidebar(), loans).click();
    await page.getByLabel(/^(Ausleihen suchen|Search loans)$/).fill(before.catalogId);
    assert.equal(await listed(), 0, `not in ${loans}`);
    await showCatalog();
    await view(all);
    await search(before.catalogId);
    assert.equal(await listed(), 0, `not in ${all}`);
    await search("");
    await view(retired);
    await search(before.catalogId);
    assert.equal(await listed(), 1);
    assert.equal((await page.locator("tbody .status").innerText()).trim(), label);
    await page.getByRole("checkbox", { name: onlyAvailable }).check();
    assert.equal(await listed(), 0);
    await page.getByRole("checkbox", { name: onlyAvailable }).uncheck();
    await button(page, `Wildes Grün ${back}`).click();
    assert.equal((await page.locator(".detail-head .status").innerText()).trim(), label);
    const record = await page.locator(".details").innerText();
    assert.ok(record.includes(before.history[0].patron), "history stays on the record");
    assert.ok(!record.includes(ready) && !record.includes(available));
    assert.equal(await page.getByRole("button", { name: checkout }).count(), 0);
  }
  await checkRetired({ all: "Alle Medien", loans: "Ausleihe", retired: "Ausgesondert", label: "Ausgesondert", available: "Verfügbar\n", onlyAvailable: "Nur verfügbare Medien", checkout: /ausleihen/, ready: "bereit zur Ausleihe", back: "ansehen" });
  await page.locator(".details").getByText("Fiktive Notiz zum Zustand").waitFor();
  await page.locator(".details").getByText("Verschlissen", { exact: true }).waitFor();
  await shot("retired-record-de");
  await button(page, "Bearbeiten").click();
  assert.equal(await field(ui, "Status").inputValue(), "Ausgesondert");
  await field(ui, "Standort").fill("Fiktives Regal");
  await button(ui, "Speichern").click();
  await page.locator(".detail-head").waitFor();
  await button(page, "Zurück zu Katalog").click();
  await view("Ausgesondert");
  await shot("retired-view-de");

  await button(page, "English").click();
  await checkRetired({ all: "All media", loans: "Loans", retired: "Retired", label: "Retired", available: "Available\n", onlyAvailable: "Only available media", checkout: /Check out/, ready: "available for checkout", back: "view" });
  await page.locator(".details").getByText("Worn out", { exact: true }).waitFor();
  await button(page, "Deutsch").click();

  await button(page.locator(".details"), "Aussonderung zurücknehmen").click();
  await page.getByText("Die Aussonderung wurde zurückgenommen.").waitFor();
  await showCatalog();
  await search(before.catalogId);
  assert.equal(await listed(), 1);
  await search("");
  const after = await book("Wildes Grün");
  assert.deepEqual([after.status, after.origin, after.history, after.retirement], [before.status, before.origin, before.history, undefined]);
}

async function tabTo(target) {
  for (let i = 0; i < 400; i++) {
    if (await target.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Not keyboard reachable: ${target}`);
}
async function press(target, key = "Enter") { await tabTo(target); await page.keyboard.press(key); }
async function type(target, text) {
  await tabTo(target);
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  if (text) await page.keyboard.insertText(text);
}

async function separators() {
  await showCatalog();
  await view("Alle Medien");
  const line = title => page.locator("tbody tr", { hasText: title }).locator("small").innerText();
  assert.equal((await line("Fiktive Neuerwerbung")).trim(), "");
  assert.match(await line("Wildes Grün"), /^Johanna Feld · \d{4}$/);
  // Without an author there is no "von" line on the record.
  await openRecord("Wildes Grün");
  assert.equal(await page.locator(".detail-head .subtitle").innerText(), "von Johanna Feld");
  await showCatalog();
  await openRecord("Fiktive Neuerwerbung");
  assert.equal(await page.locator(".detail-head .subtitle").count(), 0);
  await page.locator(".detail-head button.primary").click();
  assert.equal((await dialog().locator(".dialog-book small").innerText()).trim(), (await book("Fiktive Neuerwerbung")).catalogId);
  await page.keyboard.press("Escape");
  await dialog().waitFor({ state: "hidden" });
  await showCatalog();
}

/** Selecting across searches and retiring the selection, with the keyboard only. */
async function selectionByKeyboard() {
  await showCatalog();
  await view("Alle Medien");
  const bar = page.getByRole("group", { name: "Auswahl" });
  const count = () => bar.getByRole("status").innerText();
  const box = title => page.getByRole("checkbox", { name: new RegExp(`^${title} \\(.+\\) auswählen$`) });
  const searchField = page.getByLabel("Medien suchen");
  const onLoan = (await books()).find(entry => entry.patron);
  assert.equal(await box(onLoan.title).isDisabled(), false, "a copy on loan can be selected");
  assert.equal(await count(), "0 ausgewählt");
  await page.locator("a.skip").focus();

  await type(searchField, "Wildes Grün");
  await press(box("Wildes Grün"), "Space");
  assert.equal(await count(), "1 ausgewählt");
  await type(searchField, "Geschenktes Buch");
  await press(box("Geschenktes Buch"), "Space");
  assert.equal(await count(), "2 ausgewählt · 1 davon nicht angezeigt");

  // Filtering, opening a record and returning keep the selection.
  const onlyAvailable = page.getByRole("checkbox", { name: "Nur verfügbare Medien" });
  await press(onlyAvailable, "Space");
  assert.equal(await count(), "2 ausgewählt · 1 davon nicht angezeigt");
  await press(onlyAvailable, "Space");
  await press(button(page, "Geschenktes Buch ansehen"));
  await page.locator(".detail-head").waitFor();
  await press(page.locator(".back"));
  assert.equal(await count(), "2 ausgewählt · 1 davon nicht angezeigt");
  assert.equal(await box("Geschenktes Buch").isChecked(), true);

  // The dialog lists both; Escape and Cancel change nothing and focus returns.
  const retire = button(bar, "Aussondern");
  for (const cancel of ["Escape", "Abbrechen"]) {
    await press(retire);
    assert.equal(await dialog().locator(".retire-list li").count(), 2);
    await dialog().getByText("Wildes Grün").waitFor();
    await dialog().getByText("Geschenktes Buch").waitFor();
    if (cancel === "Escape") await page.keyboard.press("Escape"); else await press(button(dialog(), "Abbrechen"));
    await dialog().waitFor({ state: "hidden" });
    assert.equal(await count(), "2 ausgewählt · 1 davon nicht angezeigt");
    await page.waitForFunction(() => document.activeElement?.textContent === "Aussondern");
  }
  assert.ok((await books()).every(entry => !entry.retirement));

  // Switching the media view or the workspace clears it.
  await press(sidebar().getByRole("button", { name: "Ausleihe", exact: true }));
  await press(sidebar().getByRole("button", { name: /Katalog/ }));
  assert.equal(await count(), "0 ausgewählt");
  await press(box("Geschenktes Buch"), "Space");
  const mediaViews = page.getByRole("group", { name: "Medienansicht" });
  await press(button(mediaViews, "Ausgesondert"));
  await press(button(mediaViews, "Alle Medien"));
  assert.equal(await count(), "0 ausgewählt");
  await press(box("Geschenktes Buch"), "Space");
  await press(sidebar().getByRole("button", { name: /Personen/ }));
  await press(sidebar().getByRole("button", { name: /Katalog/ }));
  assert.equal(await count(), "0 ausgewählt");
  await press(box("Geschenktes Buch"), "Space");
  await press(button(bar, "Auswahl aufheben"));
  assert.equal(await count(), "0 ausgewählt");

  for (const title of ["Wildes Grün", "Geschenktes Buch"]) {
    await type(searchField, title);
    await press(box(title), "Space");
  }
  await type(searchField, "");
  await shot("selection-de");
  await press(retire);
  await tabTo(dialog().locator("select"));
  // Typing the first letters picks the reason without opening the list.
  await page.keyboard.type("Veraltet");
  await shot("retire-dialog-de");
  await press(button(dialog(), "Aussonderung bestätigen"));
  await dialog().waitFor({ state: "hidden" });
  assert.equal(await count(), "0 ausgewählt");
  const retiredCopies = (await books()).filter(entry => entry.retirement);
  assert.deepEqual(retiredCopies.map(entry => [entry.title, entry.retirement.reason]).sort(), [["Geschenktes Buch", "outdated"], ["Wildes Grün", "outdated"]]);
}

const chooseFiles = paths => app.evaluate(({ dialog }, paths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths }); }, paths);
const chooseTarget = path => app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async (_window, options) => { globalThis.suggested = options.defaultPath; return { canceled: false, filePath: path }; }; }, path);
/** Replaces the system's opener; it answers with `result`. */
const stubOpener = result => app.evaluate(({ shell }, result) => { globalThis.opened = []; shell.openPath = async path => { globalThis.opened.push(path); return result; }; }, result);
async function openInvoice(supplier) {
  await acquisitions();
  await section("Rechnungen").click();
  await button(ui, `${supplier} ${day("02-01")} ansehen`).click();
}

/** Attaching, opening, saving, removing, and the temporary copies. */
async function files() {
  const sources = join(dir, "sources");
  await mkdir(sources);
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4 fictional invoice "), randomBytes(2000)]);
  const tool = Buffer.from("MZ fictional program");
  await writeFile(join(sources, "Rechnung März.pdf"), pdf);
  await writeFile(join(sources, "werkzeug.exe"), tool);
  await writeFile(join(sources, "zu-gross.bin"), Buffer.alloc(20 * 1024 * 1024 + 1));
  await openInvoice("Fiktive Buchhandlung");
  const filesTable = () => ui.getByRole("table", { name: "Dateien" });
  await chooseFiles([join(sources, "Rechnung März.pdf"), join(sources, "zu-gross.bin")]);
  await button(ui, "Dateien anhängen").click();
  await ui.getByRole("alert").getByText("höchstens 20 MB", { exact: false }).waitFor();
  await ui.getByText("Keine Dateien angehängt.").waitFor();
  await chooseFiles([join(sources, "Rechnung März.pdf"), join(sources, "werkzeug.exe")]);
  await button(ui, "Dateien anhängen").click();
  await filesTable().getByText("werkzeug.exe").waitFor();
  assert.equal(await filesTable().locator("tbody tr").count(), 2);
  await rm(sources, { recursive: true });
  assert.equal(await button(ui, "werkzeug.exe öffnen").count(), 0);

  await app.close();
  app = await launch();
  await connect();
  await openInvoice("Fiktive Buchhandlung");
  assert.equal(await filesTable().locator("tbody tr").count(), 2);
  await shot("invoice-files-de");

  await stubOpener("");
  await button(ui, "Rechnung März.pdf öffnen").click();
  await ui.getByRole("status").getByText("Wird geladen…").waitFor({ state: "hidden" });
  const [opened] = await app.evaluate(() => globalThis.opened);
  const { temp, userData } = await app.evaluate(({ app }) => ({ temp: app.getPath("temp"), userData: app.getPath("userData") }));
  const own = join(temp, `minibiblio-files-${createHash("sha256").update(userData).digest("hex").slice(0, 16)}`);
  assert.ok(opened.startsWith(own), opened);
  assert.match(opened, /attachment\.pdf$/);
  assert.deepEqual(await readFile(opened), pdf);

  await stubOpener("No application is associated.");
  await button(ui, "Rechnung März.pdf öffnen").click();
  await ui.getByRole("alert").getByText("konnte die Datei nicht öffnen", { exact: false }).waitFor();

  await stubOpener("");
  // An existing file is replaced as a whole, and nothing is left beside it.
  const saved = join(dir, "saved.bin");
  await writeFile(saved, "previous file");
  await chooseTarget(saved);
  await button(ui, "werkzeug.exe speichern").click();
  await ui.getByText("Gespeichert.").waitFor();
  assert.deepEqual(await readFile(saved), tool);
  assert.deepEqual((await readdir(dir)).filter(name => name.endsWith(".tmp")), []);
  assert.equal(await app.evaluate(() => globalThis.suggested), "werkzeug.exe");
  assert.deepEqual(await app.evaluate(() => globalThis.opened), []);
  await chooseTarget(join(dir, "MiniBiblio.sqlite"));
  await button(ui, "werkzeug.exe speichern").click();
  await ui.getByRole("alert").getByText("darf die Bibliothek nicht überschreiben", { exact: false }).waitFor();

  await chooseFiles([join(dir, "nicht-vorhanden.pdf")]);
  await button(ui, "Dateien anhängen").click();
  await ui.getByRole("alert").getByText("kann nicht gelesen werden", { exact: false }).waitFor();
  assert.equal(await filesTable().locator("tbody tr").count(), 2);
  await chooseTarget(dir);
  await button(ui, "werkzeug.exe speichern").click();
  await ui.getByRole("alert").getByText("kann dort nicht gespeichert werden", { exact: false }).waitFor();

  await button(ui, "werkzeug.exe löschen").click();
  await filesTable().getByText("werkzeug.exe").waitFor({ state: "hidden" });

  // Another profile's folder must survive this profile's cleanup.
  const other = join(temp, `minibiblio-files-${randomBytes(8).toString("hex")}`);
  await mkdir(other);
  await writeFile(join(other, "marker"), "kept");
  assert.ok((await readdir(own)).length);
  await app.close();
  app = await launch();
  await connect();
  assert.deepEqual(await readdir(own).catch(() => []), []);
  assert.equal(await readFile(join(other, "marker"), "utf8"), "kept");
  await rm(other, { recursive: true });
}

/** The text of a PDF with its line breaks and spacing flattened. Raw bytes would hide it. */
async function pdfText(path) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await readFile(path)), useSystemFonts: true });
  const document = await task.promise;
  const parts = [];
  for (let number = 1; number <= document.numPages; number++) {
    const content = await (await document.getPage(number)).getTextContent();
    parts.push(content.items.map(entry => entry.str + (entry.hasEOL ? " " : "")).join(""));
  }
  await task.destroy();
  return parts.join(" ").replace(/\s+/g, " ");
}
/** Draws the first page with pdf.js in the app's Chromium, to have a picture of the generated file. */
async function pdfPicture(path, name) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: "msedge", args: ["--allow-file-access-from-files"] });
  try {
    const viewer = await browser.newPage({ viewport: { width: 900, height: 1270 } });
    const lib = file => pathToFileURL(join(process.cwd(), "node_modules", "pdfjs-dist", "build", file)).href;
    const harness = join(dir, "pdf-page.html");
    await writeFile(harness, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><canvas></canvas><script type="module">
      const pdfjs = await import(${JSON.stringify(lib("pdf.mjs"))});
      pdfjs.GlobalWorkerOptions.workerSrc = ${JSON.stringify(lib("pdf.worker.mjs"))};
      const data = Uint8Array.from(atob("${(await readFile(path)).toString("base64")}"), c => c.charCodeAt(0));
      const page = await (await pdfjs.getDocument({ data }).promise).getPage(1);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.querySelector("canvas");
      canvas.width = viewport.width; canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      document.title = "ready";
    </script>`);
    await viewer.goto(pathToFileURL(harness).href);
    await viewer.waitForFunction(() => document.title === "ready");
    await viewer.locator("canvas").screenshot({ path: join(screenshots, `${name}.png`) });
  } finally { await browser.close(); }
}

/** The generated PDF in both languages, without donors, notes or attachments. */
async function summaries() {
  await page.evaluate(async ([moneyOn, donatedOn, retiredOn]) => {
    const api = window.library.acquisitions;
    await api.saveMoney({ kind: "donation", date: moneyOn, amount: 1234, donor: "GEHEIM-Geldspender", note: "GEHEIM-Geldnotiz" });
    await api.addDonations({ date: donatedOn, donor: "GEHEIM-Medienspender", items: [{ copy: { title: "Gespendeter Atlas", author: "", type: "book", isbn: "", publisher: "", year: "", language: "German" } }] });
    const [invoice] = (await api.overview()).invoices;
    await api.saveInvoice({ id: invoice.id, supplier: invoice.supplier, date: invoice.date, shipping: invoice.shipping, note: "GEHEIM-Rechnungsnotiz", lines: invoice.lines.map(line => ({ itemId: line.itemId, price: line.price })) });
    const lost = (await window.library.listBooks()).find(entry => entry.title === "Gespendeter Atlas");
    await api.retire({ itemIds: [lost.id], date: retiredOn, reason: "given_away", note: "GEHEIM-Aussonderungsnotiz" });
  }, [day("02-04"), day("02-05"), day("02-06")]);
  await acquisitions();
  await section("Jahresabschluss").click();
  const summary = panel("Jahresübersicht");
  const target = join(dir, "summary-de.pdf");
  await chooseTarget(target);
  await button(summary, "Als PDF speichern").click();
  await ui.getByText("Gespeichert.").waitFor();
  assert.equal(await app.evaluate(() => globalThis.suggested), `minibiblio-${thisYear}.pdf`);
  const german = await pdfText(target);
  const invoice = (await page.evaluate(() => window.library.acquisitions.overview())).invoices[0];
  for (const expected of [`Erwerbungsübersicht ${thisYear}`, "Anfangsbestand", "Endbestand", "Fiktive Buchhandlung", "Wildes Grün", "7,50", "12,99", "25,49", "12,34", invoice.lines[0].catalogId, "Gespendeter Atlas", "Geschenktes Buch", "Veraltet", "Verschenkt", day("02-06").split("-").reverse().join(".")]) assert.ok(german.includes(expected), `German PDF: ${expected}\n${german}`);
  for (const secret of ["GEHEIM", "Spenderin", "Fiktiver Spender", "Rechnung März", "fictional invoice"]) assert.ok(!german.includes(secret), secret);
  assert.doesNotMatch(german, /\d{4}-\d{2}-\d{2}/);
  await pdfPicture(target, "summary-pdf-page-de");

  await button(page, "English").click();
  const english = join(dir, "summary-en.pdf");
  await writeFile(english, "previous file");
  await chooseTarget(english);
  await button(panel("Yearly summary"), "Save as PDF").click();
  await ui.getByText("Saved.").waitFor();
  const text = await pdfText(english);
  assert.deepEqual((await readdir(dir)).filter(name => name.endsWith(".tmp")), []);
  for (const expected of [`Acquisitions summary ${thisYear}`, "Opening balance", "Closing balance", "€25.49", "€12.34", "Money donation", "Gespendeter Atlas", "Given away", "Outdated", day("02-06")]) assert.ok(text.includes(expected), `English PDF: ${expected}\n${text}`);
  for (const secret of ["GEHEIM", "Spenderin", "Fiktiver Spender", "Rechnung März"]) assert.ok(!text.includes(secret), secret);
  await chooseTarget(join(dir, "MiniBiblio.sqlite"));
  await button(panel("Yearly summary"), "Save as PDF").click();
  await ui.getByRole("alert").getByText("cannot overwrite the library", { exact: false }).waitFor();
  await button(page, "Deutsch").click();
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
}

/** Closing and reopening, and the locked state in every section. */
async function yearClosing() {
  const last = thisYear - 1;
  const source = join(dir, "beleg.pdf");
  await writeFile(source, "%PDF-1.4 fictional receipt");
  const copy = title => ({ title, author: "", type: "book", isbn: "", publisher: "", year: "", language: "German" });
  await page.evaluate(async ({ last, copy }) => {
    const api = window.library.acquisitions;
    await api.saveMoney({ kind: "funding", date: `${last}-03-01`, amount: 5000, donor: "", note: "Altes Geld" });
    await api.saveInvoice({ supplier: "Alte Buchhandlung", date: `${last}-04-01`, shipping: 0, note: "", lines: [{ copy: copy[0], price: 900 }] });
    await api.addDonations({ date: `${last}-05-01`, donor: "", items: [{ copy: copy[1] }] });
    await window.library.parity.saveCatalog({ title: "Altes Bestandsbuch", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available" });
    const old = (await window.library.listBooks()).find(entry => entry.title === "Altes Bestandsbuch");
    await api.retire({ itemIds: [old.id], date: `${last}-06-01`, reason: "worn_out", note: "" });
  }, { last, copy: [copy("Altes Kaufbuch"), copy("Altes Spendenbuch")] });
  const invoiceButton = `Alte Buchhandlung ${last}-04-01 ansehen`;
  async function openOld() {
    // The open tool is not reloaded by its own sidebar entry, so come from the catalog.
    await showCatalog();
    await acquisitions();
    await section("Rechnungen").click();
    await button(ui, invoiceButton).click();
  }
  await openOld();
  await chooseFiles([source]);
  await button(ui, "Dateien anhängen").click();
  await button(ui, "beleg.pdf löschen").waitFor();

  await section("Jahresabschluss").click();
  const closing = panel("Jahresabschluss");
  await closing.getByText("Noch ist kein Jahr abgeschlossen.").waitFor();
  accept = false;
  await button(closing, `Jahr ${last} abschließen`).click();
  await closing.getByText("Noch ist kein Jahr abgeschlossen.").waitFor();
  accept = true;
  await button(closing, `Jahr ${last} abschließen`).click();
  await closing.getByText(`Abgeschlossen bis einschließlich ${last}.`).waitFor();
  const focused = () => page.evaluate(() => document.activeElement?.textContent);
  await page.waitForFunction(text => document.activeElement?.textContent === text, `Abgeschlossen bis einschließlich ${last}.`);
  await closing.getByText("Derzeit kann kein Jahr abgeschlossen werden.", { exact: false }).waitFor();
  await shot("closing-de");

  await section("Budget").click();
  await panel("Budget").getByText("Der Anfangsbestand kann erst geändert werden", { exact: false }).waitFor();
  const money = panel("Geldbuchungen");
  for (const name of ["Anfangsbestand", "Altes Geld"]) {
    const row = money.locator("tbody tr", { hasText: name });
    assert.equal(await button(row, "Bearbeiten").isDisabled(), true, name);
    assert.equal(await button(row, "Löschen").isDisabled(), true, name);
  }
  await button(money, "Hinzufügen").click();
  assert.equal(await money.locator("option", { hasText: "Anfangsbestand" }).isDisabled(), true);
  await field(money, "Datum").fill(`${last}-07-01`);
  await field(money, "Betrag (€)").fill("1");
  await button(money, "Speichern").click();
  await ui.getByRole("alert").getByText("Das Jahr ist abgeschlossen.", { exact: false }).waitFor();
  await button(money, "Abbrechen").click();

  await openOld();
  await ui.getByText("Dieses Jahr ist abgeschlossen.", { exact: false }).waitFor();
  const detail = ui.locator(".parity-panel", { has: page.locator("#invoice-title") });
  for (const name of ["Löschen", "Bearbeiten", "Dateien anhängen", "beleg.pdf löschen"]) assert.equal(await button(detail, name).isDisabled(), true, name);
  await stubOpener("");
  await button(ui, "beleg.pdf öffnen").click();
  await page.waitForTimeout(500);
  assert.equal((await app.evaluate(() => globalThis.opened)).length, 1);
  const saved = join(dir, "beleg-kopie.pdf");
  await chooseTarget(saved);
  await button(ui, "beleg.pdf speichern").click();
  await ui.getByText("Gespeichert.").waitFor();
  assert.deepEqual(await readFile(saved), await readFile(source));

  await section("Gespendete Medien").click();
  const donation = panel("Gespendete Medien").locator("tbody tr", { hasText: "Altes Spendenbuch" });
  assert.equal(await button(donation, "Bearbeiten").isDisabled(), true);
  assert.equal(await button(donation, "Löschen").isDisabled(), true);

  await showCatalog();
  await view("Ausgesondert");
  await button(page, "Altes Bestandsbuch ansehen").click();
  assert.equal(await button(page.locator(".details"), "Aussonderung zurücknehmen").isDisabled(), true);
  await button(page, "Zurück zu Katalog").click();
  await view("Alle Medien");
  await openRecord("Altes Spendenbuch");
  await button(page.locator(".detail-head"), "Aussondern").click();
  await field(dialog(), "Ausgesondert am").fill(`${last}-08-01`);
  await choose(dialog(), "Grund", "Veraltet");
  await button(dialog(), "Aussonderung bestätigen").click();
  await dialog().getByRole("alert").getByText("Das Jahr ist abgeschlossen.", { exact: false }).waitFor();
  await page.keyboard.press("Escape");
  await dialog().waitFor({ state: "hidden" });
  assert.equal((await book("Altes Spendenbuch")).retirement, undefined);

  await button(page.locator(".detail-head"), "Löschen").click();
  await page.getByText("Um es aus dem Bestand zu nehmen, wird es ausgesondert", { exact: false }).waitFor();
  assert.ok(await book("Altes Spendenbuch"));

  // The catalog keeps the new title, the closed year's PDF the old one.
  await button(page, "Bearbeiten").click();
  await field(ui, "Titel").fill("Umbenanntes Spendenbuch");
  await button(ui, "Speichern").click();
  await page.locator(".detail-head").waitFor();
  async function exportLast(name) {
    await acquisitions();
    await section("Jahresabschluss").click();
    const target = join(dir, `${name}.pdf`);
    await chooseTarget(target);
    await field(panel("Jahresübersicht"), "Jahr").fill(String(last));
    await button(panel("Jahresübersicht"), "Als PDF speichern").click();
    await ui.getByText("Gespeichert.").waitFor();
    return pdfText(target);
  }
  const kept = await exportLast("closed");
  assert.ok(kept.includes("Altes Spendenbuch") && !kept.includes("Umbenanntes"), kept);

  await button(page, "English").click();
  await panel("Year closing").getByText(`Closed through ${last}.`).waitFor();
  await button(page, "Deutsch").click();
  await button(panel("Jahresabschluss"), `Jahr ${last} wieder öffnen`).click();
  await panel("Jahresabschluss").getByText("Noch ist kein Jahr abgeschlossen.").waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent === "Noch ist kein Jahr abgeschlossen.");
  assert.equal(await focused(), "Noch ist kein Jahr abgeschlossen.");
  assert.ok((await exportLast("reopened")).includes("Umbenanntes Spendenbuch"));
  await openOld();
  for (const name of ["Löschen", "Bearbeiten", "Dateien anhängen", "beleg.pdf löschen"]) assert.equal(await button(detail, name).isEnabled(), true, name);
  await button(ui, "beleg.pdf löschen").click();
  await ui.getByText("Keine Dateien angehängt.").waitFor();
}

/** Each section shows only itself: on screen, to assistive technology and to the Tab key. In both themes, at the default window size. */
async function sectionsShown() {
  const resize = (width, height) => app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [width, height]);
  await resize(1440, 900);
  const own = { "Budget": ["Budget", "Geldbuchungen"], "Rechnungen": ["Rechnungen"], "Gespendete Medien": ["Gespendete Medien"], "Jahresabschluss": ["Jahresabschluss", "Jahresübersicht"] };
  const names = { "Budget": "budget", "Rechnungen": "invoices", "Gespendete Medien": "donations", "Jahresabschluss": "closing" };
  await acquisitions();
  for (const theme of ["light", "dark"]) {
    for (const [name, headings] of Object.entries(own)) {
      await section(name).click();
      assert.deepEqual(await ui.locator("h2:visible").allTextContents(), headings, `on screen in ${name}`);
      assert.deepEqual(await ui.getByRole("heading", { level: 2 }).allTextContents(), headings, `in the accessibility tree in ${name}`);
      // Tab from the section buttons to the end of the tool and note which panels get focus.
      await section("Jahresabschluss").focus();
      const reached = new Set();
      for (let i = 0; i < 200; i++) {
        await page.keyboard.press("Tab");
        const heading = await page.evaluate(() => document.activeElement?.closest(".parity") ? document.activeElement.closest("section")?.querySelector("h2")?.textContent ?? "" : null);
        if (heading === null) break;
        reached.add(heading);
      }
      assert.deepEqual([...reached].filter(heading => !headings.includes(heading)), [], `Tab order in ${name}`);
      // Only the main area scrolls; a scrollbar of the page itself would be a second one.
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight), 0, `page scrollbar in ${name}`);
      await page.evaluate(() => { document.activeElement?.blur(); document.querySelector("#main").scrollTop = 0; });
      await shot(`section-${names[name]}-${theme}`);
    }
    await button(page, theme === "light" ? "Dunkles Design" : "Helles Design").click();
  }
  await resize(1400, 1000);
}

/** Module texts that are on screen without an error or confirmation. */
const screenTexts = ["acquisitions", "budget", "balance", "kindOpening", "kindFunding", "kindDonation", "kindRefund", "invoiceTotal", "moneyEntries", "moneyKind", "date", "amount", "donor", "note", "actions", "notCounted",
  "invoices", "invoice", "newInvoice", "supplier", "invoiceDate", "shipping", "price", "total", "copies", "copy", "pickCopy", "newCopy", "removeCopy", "saveInvoice", "open", "close",
  "files", "fileName", "fileSize", "attachFiles", "saveCopy", "donations", "newDonation", "donationDate",
  "yearClosing", "closedThrough", "reopenYear", "nothingToClose", "yearlySummary", "savePdf", "locked", "lockedNotice", "errorOpeningLocked",
  "origin", "originPurchase", "retired", "retiredMedia", "retire", "retireTitle", "retireDescription", "confirmRetire", "retiredOn", "reason", "reasonWornOut", "reasonOutdated", "lost", "reasonSold", "reasonGivenAway", "other",
  "retirement", "itemRetired", "undoRetirement", "selection", "selectedCount", "clearSelection"];

/** Every module screen in both languages, and the warning before a legacy import replaces the data. */
async function languages() {
  const bundle = join(dir, "i18n.mjs");
  const { build } = await import("esbuild");
  await build({ entryPoints: ["src/i18n.ts"], outfile: bundle, platform: "node", format: "esm", bundle: true });
  const { translate } = await import(pathToFileURL(bundle).href);
  const source = join(dir, "beleg.pdf");
  const last = thisYear - 1;
  await acquisitions();
  await section("Jahresabschluss").click();
  await button(panel("Jahresabschluss"), `Jahr ${last} abschließen`).click();
  await panel("Jahresabschluss").getByText(`Abgeschlossen bis einschließlich ${last}.`).waitFor();
  await section("Rechnungen").click();
  await button(ui, `Fiktive Buchhandlung ${day("02-01")} ansehen`).click();
  await chooseFiles([source]);
  await button(ui, "Dateien anhängen").click();
  await button(ui, "beleg.pdf löschen").waitFor();

  const pattern = text => new RegExp(text.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\w+\}/g, ".+?"), "i");
  for (const language of ["de", "en"]) {
    const t = key => translate(language, key), other = language === "de" ? "en" : "de";
    const seen = [];
    const collect = async () => seen.push(await page.locator("body").innerText());
    await openTool(t("acquisitions"));
    const part = key => button(ui.getByRole("group", { name: t("acquisitionSections") }), t(key)).click();
    await part("budget");
    await button(panel(t("moneyEntries")), t("add")).click();
    await choose(panel(t("moneyEntries")), t("moneyKind"), t("kindDonation"));
    await collect();
    await part("invoices");
    await button(ui, `Fiktive Buchhandlung ${day("02-01")} ${t("view")}`).click();
    await button(ui, `beleg.pdf ${t("openVerb")}`).waitFor();
    await collect();
    await button(ui, `Alte Buchhandlung ${last}-04-01 ${t("view")}`).click();
    await collect();
    await button(panel(t("invoices")), t("newInvoice")).click();
    await button(panel(t("newInvoice")), t("newCopy")).click();
    await collect();
    await part("donations");
    await button(panel(t("donations")), t("newDonation")).click();
    await collect();
    await part("yearClosing");
    await collect();
    await showCatalog();
    await button(page, `Fiktive Neuerwerbung ${t("view")}`).click();
    await page.locator(".detail-head").waitFor();
    await collect();
    await button(page.locator(".detail-head"), t("retire")).click();
    await dialog().waitFor();
    await collect();
    await page.keyboard.press("Escape");
    await dialog().waitFor({ state: "hidden" });
    await showCatalog();
    await collect();
    await button(views(), t("retired")).click();
    await collect();
    await page.locator("tbody tr", { hasText: "Wildes Grün" }).locator(".book-link").click();
    await collect();
    await showCatalog();
    await button(views(), t("allMedia")).click();
    // Without the fictional data that happens to contain German module words.
    const all = seen.join("\n").replaceAll("Fiktive Neuerwerbung", "").replaceAll("GEHEIM-Geldspender", "");
    // Table headers are shown in capitals, where "ß" becomes "SS".
    const missing = screenTexts.filter(key => !pattern(t(key).toUpperCase()).test(all.toUpperCase()));
    assert.deepEqual(missing, [], `texts missing in ${language}`);
    // Longer texts of the other language must not slip through.
    const foreign = screenTexts.map(key => translate(other, key)).filter(text => text.length >= 9 && !text.includes("{") && !screenTexts.some(key => t(key).toLowerCase().includes(text.toLowerCase())) && pattern(text.toUpperCase()).test(all.toUpperCase()));
    assert.deepEqual(foreign, [], `untranslated in ${language}`);
    await button(page, language === "de" ? "English" : "Deutsch").click();
  }

  const stamp = "2026-01-02T03:04:05Z";
  const exported = join(dir, "legacy.json");
  await writeFile(exported, JSON.stringify({
    format: "minibiblio-legacy", version: 1, source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" },
    counts: { catalog_items: 1, patrons: 0, loans: 0, app_settings: 0 },
    data: { catalog_items: [{ id: "11111111-1111-4111-8111-111111111111", catalog_id: "1/26", type: "book", title: "Fiktiver Altbestand", author: null, isbn: null, publisher: null, year: null, description: null, genre: null, language: "German", location: null, status: "available", created_at: stamp, updated_at: stamp }], patrons: [], loans: [], app_settings: [] }
  }));
  const before = (await books()).length;
  await openTool(translate("de", "migration"));
  await chooseFiles([exported]);
  await button(page, translate("de", "chooseExport")).click();
  await page.getByText(translate("de", "replacementNotice")).waitFor();
  for (const loss of ["Erwerbungsdaten", "Rechnungsdateien", "Aussonderungen", "abgeschlossenen Jahre", "Titelbilder"]) assert.ok(translate("de", "replacementNotice").includes(loss), loss);
  await shot("legacy-warning-de");
  await button(page, "English").click();
  await page.getByText(translate("en", "replacementNotice")).waitFor();
  await button(page, "Deutsch").click();
  assert.equal((await books()).length, before);
}

try {
  await connect();
  await budget();
  await invoices();
  await separators();
  await files();
  await donations();
  await retirement();
  await selectionByKeyboard();
  await summaries();
  await sectionsShown();
  await yearClosing();
  await languages();
  await lookups();
  console.log("Acquisitions UI passed");
  console.log("Disposable profile:", dir);
  console.log("Screenshots:", screenshots);
} finally { await app.close(); }
