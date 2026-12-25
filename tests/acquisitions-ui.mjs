import { _electron as electron } from "playwright";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// Manual Electron run on an isolated profile with fictional data. Native dialogs are replaced.
const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const screenshots = process.env.MINIBIBLIO_SCREENSHOTS ?? join(dir, "screenshots");
await mkdir(screenshots, { recursive: true });
const launch = () => electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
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
async function openTool(management, tool) {
  await sidebar().getByRole("button", { name: management }).click();
  await page.locator(".management-overview").getByRole("button", { name: tool, exact: true }).click();
}
const acquisitions = () => openTool(/Verwaltung/, "Erwerbung");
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

/** Budget: opening balance and money entries, the warning, both languages. */
async function budget() {
  await acquisitions();
  assert.deepEqual((await sidebar().locator("button").allTextContents()).map(text => text.replace("›", "").trim()), ["Katalog", "Personen", "Verwaltung"]);
  assert.equal(await sidebar().getByRole("button", { name: /Verwaltung/ }).getAttribute("aria-current"), "page");
  await addMoney("Anfangsbestand", `${thisYear}-01-01`, "-5,00");
  await ui.locator(".budget-warning", { hasText: "Der Kontostand ist negativ" }).waitFor();
  assert.equal(await balance(), "-5,00 €");
  await addMoney("Geldspende", `${thisYear}-01-02`, "2,50", "Fiktive Spenderin");
  assert.equal(await balance(), "-2,50 €");
  await addMoney("Feste Mittel", `${thisYear - 1}-12-31`, "100");
  const money = panel("Geldbuchungen");
  const oldRow = money.locator("tbody tr", { hasText: `${thisYear - 1}-12-31` });
  await oldRow.getByText("Nicht im Kontostand enthalten").waitFor();
  assert.equal(await balance(), "-2,50 €");
  await button(oldRow, "Bearbeiten").click();
  await field(money, "Datum").fill(`${thisYear}-01-03`);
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
  await shot("budget-de");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await panel("Money entries").locator("tbody tr", { hasText: "Money donation" }).waitFor();
  await panel("Budget").getByText("Invoices including shipping").waitFor();
  assert.equal((await ui.locator("dd.balance").innerText()).trim(), "-€2.50");
  await ui.locator(".budget-warning", { hasText: "the balance is negative" }).waitFor();
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  // Start the following parts from a positive balance.
  await addMoney("Feste Mittel", `${thisYear}-01-03`, "102,50");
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
  await field(form, "Vorhandenes Medium suchen").fill(query);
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
  await field(form, "Rechnungsdatum").fill(`${thisYear}-02-01`);
  await field(form, "Versandkosten (€)").fill("3,95");
  await pick(form, "Wildes", "Wildes Grün");
  await field(form.getByRole("group", { name: "Medium 1" }), "Preis inkl. MwSt. (€)").fill("7,50");
  await button(form, "Neues Medium").click();
  const added = form.getByRole("group", { name: "Medium 2" });
  await field(added, "Titel").fill("Fiktive Neuerwerbung");
  await field(added, "Preis inkl. MwSt. (€)").fill("12,99");
  await button(form, "Rechnung speichern").click();
  const saved = panel(`Rechnung: Fiktive Buchhandlung · ${thisYear}-02-01`);
  await saved.getByText("24,44", { exact: false }).waitFor();
  assert.equal((await books()).length, before + 1);
  assert.equal((await book("Fiktive Neuerwerbung")).status, "available");
  await openRecord("Wildes Grün");
  assert.equal(await origin(), `Gekauft bei Fiktive Buchhandlung, Rechnung vom ${thisYear}-02-01, 7,50 €`);

  await acquisitions();
  await section("Rechnungen").click();
  await button(ui, `Fiktive Buchhandlung ${thisYear}-02-01 ansehen`).click();
  await button(saved, "Bearbeiten").click();
  const correction = panel("Rechnung bearbeiten");
  await field(correction, "Versandkosten (€)").fill("5");
  await field(correction, "Vorhandenes Medium suchen").fill("Wildes");
  await correction.getByText("Kein passendes Medium", { exact: false }).waitFor();
  await field(correction, "Vorhandenes Medium suchen").fill("");
  await button(correction, "Rechnung speichern").click();
  await saved.getByText("25,49", { exact: false }).waitFor();
  await shot("invoice-de");

  await button(panel("Rechnungen"), "Neue Rechnung").click();
  await field(form, "Lieferant").fill("Fiktiver Versand");
  await button(form, "Neues Medium").click();
  await field(form.getByRole("group", { name: "Medium 1" }), "Titel").fill("Kurz erworben");
  await field(form.getByRole("group", { name: "Medium 1" }), "Preis inkl. MwSt. (€)").fill("150");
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
  await field(form, "Spendendatum").fill(`${thisYear}-02-02`);
  await pick(form, "Zwischen den Zeilen", "Zwischen den Zeilen");
  await button(form, "Speichern").click();
  await form.waitFor({ state: "hidden" });
  await button(list, "Spende erfassen").click();
  await field(form, "Spendendatum").fill(`${thisYear}-02-03`);
  await field(form, "Spender/in (optional)").fill("Fiktiver Spender");
  await button(form, "Neues Medium").click();
  await field(form.getByRole("group", { name: "Medium 1" }), "Titel").fill("Geschenktes Buch");
  await button(form, "Speichern").click();
  await form.waitFor({ state: "hidden" });
  assert.equal(await list.locator("tbody tr").count(), 2);
  await openRecord("Zwischen den Zeilen");
  assert.equal(await origin(), `Spende vom ${thisYear}-02-02`);
  await openRecord("Geschenktes Buch");
  assert.equal(await origin(), `Spende vom ${thisYear}-02-03 von Fiktiver Spender`);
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

  async function checkRetired({ all, loaned, retired, label, available, onlyAvailable, checkout, ready, back }) {
    await showCatalog();
    for (const name of [all, loaned]) {
      await view(name);
      await search(before.catalogId);
      assert.equal(await listed(), 0, `not in ${name}`);
      await search("");
    }
    await view(retired);
    await search(before.catalogId);
    assert.equal(await listed(), 1);
    assert.equal((await page.locator("tbody .status").innerText()).trim(), label);
    await page.getByRole("checkbox", { name: onlyAvailable }).check();
    assert.equal(await listed(), 0);
    await page.getByRole("checkbox", { name: onlyAvailable }).uncheck();
    await button(page, `Wildes Grün ${back}`).click();
    assert.equal((await page.locator(".panel-title .status").innerText()).trim(), label);
    const record = await page.locator(".details").innerText();
    assert.ok(record.includes(before.history[0].patron), "history stays on the record");
    assert.ok(!record.includes(ready) && !record.includes(available));
    assert.equal(await page.getByRole("button", { name: checkout }).count(), 0);
  }
  await checkRetired({ all: "Alle Medien", loaned: "Ausgeliehen", retired: "Ausgesondert", label: "Ausgesondert", available: "Verfügbar\n", onlyAvailable: "Nur verfügbare Medien", checkout: /ausleihen/, ready: "bereit zur Ausleihe", back: "ansehen" });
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
  await checkRetired({ all: "All media", loaned: "On loan", retired: "Retired", label: "Retired", available: "Available\n", onlyAvailable: "Only available media", checkout: /Check out/, ready: "available for checkout", back: "view" });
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

/** Selecting across searches and retiring the selection, with the keyboard only. */
async function selectionByKeyboard() {
  await showCatalog();
  await view("Alle Medien");
  const bar = page.getByRole("group", { name: "Auswahl" });
  const count = () => bar.getByRole("status").innerText();
  const box = title => page.getByRole("checkbox", { name: new RegExp(`^${title} \\(.+\\) auswählen$`) });
  const searchField = page.getByLabel("Medien suchen");
  const onLoan = (await books()).find(entry => entry.patron);
  assert.equal(await box(onLoan.title).isDisabled(), true);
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
  await press(button(views(), "Ausgeliehen"));
  await press(button(views(), "Alle Medien"));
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
  await button(ui, `${supplier} ${thisYear}-02-01 ansehen`).click();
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
  const saved = join(dir, "saved.bin");
  await chooseTarget(saved);
  await button(ui, "werkzeug.exe speichern").click();
  await ui.getByText("Gespeichert.").waitFor();
  assert.deepEqual(await readFile(saved), tool);
  assert.equal(await app.evaluate(() => globalThis.suggested), "werkzeug.exe");
  assert.deepEqual(await app.evaluate(() => globalThis.opened), []);
  await chooseTarget(join(dir, "MiniBiblio.sqlite"));
  await button(ui, "werkzeug.exe speichern").click();
  await ui.getByRole("alert").getByText("darf die Bibliothek nicht überschreiben", { exact: false }).waitFor();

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

try {
  await connect();
  await budget();
  await invoices();
  await files();
  await donations();
  await retirement();
  await selectionByKeyboard();
  console.log("Acquisitions UI passed");
  console.log("Disposable profile:", dir);
  console.log("Screenshots:", screenshots);
} finally { await app.close(); }
