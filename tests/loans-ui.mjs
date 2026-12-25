import { _electron as electron } from "playwright";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Lending, returning and undoing in disposable profiles with fictional data. Requires a current build.
let app, page, directory;
/** Starts on a new profile with the fictional fixtures. */
async function open() {
  directory = await mkdtemp(join(tmpdir(), "minibiblio-test-loans-"));
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.locator("tbody tr").first().waitFor();
}
async function close() {
  const running = app;
  app = undefined;
  if (running) await running.close();
}
/** Read while the application runs; it commits every change. */
function read(work) {
  const db = new DatabaseSync(join(directory, "MiniBiblio.sqlite"), { readOnly: true });
  try { return work(db); } finally { db.close(); }
}
const storedLoans = itemId => read(db => db.prepare("SELECT * FROM parity_loans WHERE catalog_item_id=? ORDER BY rowid").all(itemId)).map(row => ({ ...row }));
const storedStatus = itemId => read(db => db.prepare("SELECT status FROM parity_catalog_items WHERE id=?").get(itemId).status);

/** The native file dialogs answer with this path; without one they are cancelled. */
const chooseFile = path => app.evaluate(({ dialog }, chosen) => {
  const answer = chosen ? { canceled: false, filePath: chosen, filePaths: [chosen] } : { canceled: true, filePaths: [] };
  dialog.showSaveDialog = dialog.showOpenDialog = async () => answer;
}, path);
/** One bridge call, giving its result or the code it was rejected with. */
const bridge = (method, ...args) => page.evaluate(async ([name, values]) => {
  const target = name.startsWith("parity.") ? window.library.parity : window.library;
  try { return { value: await target[name.replace("parity.", "")](...values) }; }
  catch (error) { return { code: /ERR_\w+/.exec(error.message)?.[0] }; }
}, [method, args]);
const offered = async itemId => (await bridge("listBooks")).value.find(book => book.id === itemId).undoReturn;

async function bridgeCalls() {
  await open();
  const [a, b, c] = ["MB-00142", "MB-00119", "MB-00096"];
  const borrowers = (await bridge("listPatrons")).value;
  assert.deepEqual(borrowers.map(person => [person.name, person.membershipId]), [["Anna Beispiel", "p1"], ["Lea Fantasie", "p3"], ["Max Muster", "p2"]]);
  const options = { dueDays: 21, notes: "Together" };

  assert.deepEqual(await bridge("checkoutMany", [a, b], "p3", options), { value: undefined });
  assert.equal(storedLoans(a)[0].notes, "Together");
  assert.deepEqual(await bridge("checkoutMany", [c, a], "p3", options), { value: { itemId: a, code: "ERR_UNAVAILABLE" } });
  assert.deepEqual(storedLoans(c), []);
  const report = (await bridge("listPatronLoans", "p3")).value;
  assert.deepEqual(report.filter(loan => loan.status === "active").map(loan => loan.itemId).sort(), [b, a].sort());

  const returned = (await bridge("returnBook", a, "Back")).value;
  assert.ok(typeof returned === "string" && returned);
  assert.equal(await offered(a), returned);
  assert.deepEqual(await bridge("undoReturn", returned), { value: undefined });
  assert.equal(storedLoans(a)[0].status, "active");
  assert.equal(storedLoans(a)[0].notes, "Together");
  assert.equal(storedStatus(a), "borrowed");
  assert.deepEqual(await bridge("undoReturn", returned), { code: "ERR_UNDO" });

  for (const [method, args, code] of [
    ["undoReturn", [5], "ERR_INPUT"], ["undoReturn", [""], "ERR_INPUT"],
    ["listPatronLoans", [null], "ERR_INPUT"], ["listPatronLoans", ["missing"], "ERR_NOT_FOUND"],
    ["checkoutMany", [c, "p3", options], "ERR_INPUT"], ["checkoutMany", [[], "p3", options], "ERR_INPUT"],
    ["checkoutMany", [[c, 5], "p3", options], "ERR_INPUT"], ["checkoutMany", [[c, c], "p3", options], "ERR_INPUT"],
    ["checkoutMany", [Array.from({ length: 501 }, (_, n) => `id-${n}`), "p3", options], "ERR_INPUT"],
    ["checkoutMany", [[c], 5, options], "ERR_INPUT"], ["checkoutMany", [[c], "p3", null], "ERR_INPUT"],
    ["checkoutMany", [[c], "p3", { ...options, extra: 1 }], "ERR_INPUT"], ["checkoutMany", [[c], "p3", { ...options, dueDays: 0 }], "ERR_PERIOD"]
  ]) assert.deepEqual(await bridge(method, ...args), { code }, `${method} ${JSON.stringify(args).slice(0, 80)}`);
  assert.deepEqual(storedLoans(c), []);

  // A cancelled restore keeps the Undo. A restore drops it, even to a state that would still allow it.
  const kept = (await bridge("returnBook", a)).value;
  const backup = join(directory, "after-return.sqlite");
  await chooseFile(backup);
  assert.deepEqual(await bridge("parity.backup"), { value: true });
  await chooseFile(null);
  assert.deepEqual(await bridge("parity.restore"), { value: false });
  assert.equal(await offered(a), kept);
  await chooseFile(backup);
  assert.deepEqual(await bridge("parity.restore"), { value: true });
  assert.equal(await offered(a), undefined);
  assert.deepEqual(await bridge("undoReturn", kept), { code: "ERR_UNDO" });
  assert.equal(storedLoans(a)[0].status, "returned");
  await close();
  console.log("Loans UI: bridge calls, argument checks and receipts across restore passed");
}

const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true }).click();
const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
const type = text => page.keyboard.type(text);
const focused = locator => locator.evaluate(element => element === document.activeElement);
/** Opens a medium from the list of all media by keyboard. */
async function openItem(title) {
  await press("Control+f");
  await type(title);
  await page.getByRole("button", { name: `${title} ansehen`, exact: true }).press("Enter");
  await page.getByRole("heading", { name: title }).waitFor();
}

async function borrowerField() {
  await open();
  // Two persons with one name, and one who may not borrow.
  for (const [first_name, status] of [["Toni", "active"], ["Toni", "active"], ["Ina", "inactive"]]) {
    await bridge("parity.savePatron", { first_name, last_name: "Doppel", email: "", phone: "", address: "", birthdate: "", status });
  }
  const namesakes = (await bridge("listPatrons")).value.filter(person => person.name === "Toni Doppel");
  await nav("Katalog");
  const dialog = page.getByRole("dialog"), field = page.getByRole("combobox", { name: "Person" }), options = page.locator(".suggestion");
  // By class: open suggestions hide the rest of the dialog from assistive technology.
  const confirm = page.locator(".dialog-actions .primary"), checkOut = page.getByRole("button", { name: "Medium ausleihen" });
  async function openCheckout() {
    await checkOut.press("Enter");
    await field.waitFor();
    assert.equal(await field.inputValue(), "", "empty on opening");
    await page.locator("input[role=combobox]:focus").waitFor();
    assert.equal(await confirm.isDisabled(), true, "nobody is preselected");
    assert.equal(await options.count(), 0);
  }
  /** Each step closes one layer: the suggestions, then the dialog. */
  async function escapeTwice(gone) {
    await press("Escape");
    await gone.waitFor({ state: "hidden" });
    assert.equal(await dialog.count(), 1, "the first Escape keeps the dialog");
    await press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
  await openItem("Wildes Grün");
  await openCheckout();

  await type("max");
  await options.first().waitFor();
  assert.deepEqual((await options.allInnerTexts()).map(text => text.split(/\s+/)), [["Max", "Muster", "p2"]]);
  await press("Enter");
  await options.first().waitFor({ state: "hidden" });
  assert.equal(await field.inputValue(), "Max Muster · p2");
  assert.equal(await confirm.isDisabled(), false);
  await press("Backspace");
  assert.equal(await field.inputValue(), "Max Muster · p", "editing keeps the typed text");
  assert.equal(await confirm.isDisabled(), true, "editing withdraws the choice");

  // Found by membership number; the arrow keys reach the second namesake.
  await press("Control+a");
  await type("p3");
  await options.filter({ hasText: "Lea Fantasie" }).waitFor();
  assert.equal(await options.count(), 1);
  await press("Control+a");
  await type("toni dop");
  await options.filter({ hasText: "Toni Doppel" }).first().waitFor();
  const shown = await options.allInnerTexts();
  assert.equal(shown.length, 2);
  for (const person of namesakes) assert.equal(shown.filter(text => text.includes(person.membershipId)).length, 1, "namesakes are told apart");
  await press("ArrowDown", "Enter");
  const second = shown[1].split(/\s+/).at(-1);
  assert.equal(await field.inputValue(), `Toni Doppel · ${second}`);
  assert.equal(await confirm.isDisabled(), false);

  await press("Control+a");
  await type("ina doppel");
  const unmatched = page.getByText("Keine passende aktive Person.");
  await unmatched.waitFor();
  assert.equal(await options.count(), 0);
  assert.equal(await confirm.isDisabled(), true);
  await escapeTwice(unmatched);
  assert.equal(await focused(checkOut), true);

  // With suggestions shown, and after a choice: nothing is kept for the next opening.
  await openCheckout();
  await type("anna");
  await options.first().waitFor();
  await escapeTwice(options.first());
  await openCheckout();
  await type("anna");
  await press("Enter");
  await options.first().waitFor({ state: "hidden" });
  await press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await openCheckout();

  // Nor after Cancel or the close button.
  for (const button of [page.locator(".dialog-actions .secondary"), page.getByRole("button", { name: "Dialog schließen" })]) {
    await type("anna");
    await press("Enter");
    await options.first().waitFor({ state: "hidden" });
    assert.equal(await field.inputValue(), "Anna Beispiel · p1");
    await button.click();
    await dialog.waitFor({ state: "hidden" });
    await openCheckout();
  }

  // Lending without a pointer.
  await type("toni");
  await options.first().waitFor();
  await press("ArrowDown", "Enter");
  await confirm.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(storedLoans("MB-00127").at(-1).patron_id, namesakes.find(person => shown[1].includes(person.membershipId)).id);
  // Nor for the next medium after a completed lending.
  await openItem("Das Haus am Meer");
  await openCheckout();
  await close();
  console.log("Loans UI: borrower chosen by typing passed");
}

async function returnOnItemPage() {
  await open();
  const [wild, between, card] = ["MB-00127", "MB-00138", "MB-00105"];
  // Checkout notes, so that Undo has something to restore.
  await bridge("checkout", wild, "p1", { dueDays: 21, notes: "Out" });
  await nav("Katalog");
  const notice = page.locator(".return-notice"), undo = notice.getByRole("button", { name: /^(Rückgängig|Undo)$/ });
  const returnButton = page.getByRole("button", { name: "Rückgabe erfassen" }), note = page.getByLabel("Rückgabenotiz");
  const undoItem = page.getByRole("button", { name: "Rückgabe zurücknehmen" });
  const undoHasFocus = () => undo.and(page.locator(":focus")).waitFor();
  const status = itemId => storedLoans(itemId).at(-1).status;
  const snapshot = () => [wild, between, card].map(storedLoans);
  async function until(check, label) {
    for (let tries = 0; !check(); tries++) {
      assert.ok(tries < 100, label);
      await page.waitForTimeout(50);
    }
  }

  await openItem("Wildes Grün");
  const open1 = storedLoans(wild).at(-1);
  await note.fill("Fictional return note");
  await press("Control+f");
  await page.getByRole("button", { name: "Weiter bearbeiten" }).press("Enter");
  assert.equal(await note.inputValue(), "Fictional return note", "Ctrl+F asked and kept the note");

  // A held Enter returns once; its repeats, also after half a second, undo nothing.
  await returnButton.focus();
  await page.keyboard.down("Enter");
  await undoHasFocus();
  await page.waitForTimeout(700);
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.waitForTimeout(300);
  assert.equal(status(wild), "returned");
  assert.equal(storedLoans(wild).at(-1).notes, "Out\nReturn note: Fictional return note");
  assert.ok(await notice.isVisible());
  assert.match(await notice.innerText(), /„Wildes Grün“ wurde zurückgegeben\./);
  assert.equal(await note.count(), 0);

  // Enter after half a second is deliberate: due date and notes come back, focus goes to the title.
  await press("Enter");
  await notice.waitFor({ state: "hidden" });
  const unstamped = ({ updated_at, ...row }) => row;
  assert.deepEqual(unstamped(storedLoans(wild).at(-1)), unstamped(open1));
  assert.equal(storedStatus(wild), "borrowed");
  await page.locator(".detail-head h1:focus").waitFor();
  assert.equal(await note.inputValue(), "");

  // A second Enter or Space at once is part of the first press.
  for (const key of ["Enter", "Space"]) {
    // Enabled again: a key press does not wait for that by itself.
    await page.locator(".detail-head .primary:enabled").press("Enter");
    await undoHasFocus();
    await press(key);
    await page.waitForTimeout(300);
    assert.equal(status(wild), "returned", `${key} at once`);
    await page.waitForTimeout(300);
    await press(key);
    await notice.waitFor({ state: "hidden" });
    assert.equal(status(wild), "active", `${key} later`);
  }

  // A double click returns, and does not go on to the checkout button that replaces Return.
  // At a human pace: by the second click the return is done and the checkout button is in Return's place.
  const spot = await returnButton.boundingBox();
  const click = async clickCount => { await page.mouse.down({ clickCount }); await page.mouse.up({ clickCount }); };
  await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await click(1);
  await notice.waitFor();
  await page.getByRole("button", { name: "Medium ausleihen" }).waitFor();
  await click(2);
  await page.waitForTimeout(300);
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(status(wild), "returned");
  // A pointer is not delayed.
  await undo.click();
  await notice.waitFor({ state: "hidden" });
  assert.equal(status(wild), "active");

  // Undo still works on another screen and in another language.
  await returnButton.click();
  await nav("Personen");
  await page.getByRole("button", { name: "English", exact: true }).click();
  assert.match(await notice.innerText(), /“Wildes Grün” was returned\./);
  await undo.click();
  await notice.waitFor({ state: "hidden" });
  assert.equal(status(wild), "active");
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  await nav("Katalog");

  // Return A, then B: the notice names B, A is undone on its page and B stays returned.
  await openItem("Zwischen den Zeilen");
  await returnButton.click();
  await openItem("Eine Karte für morgen");
  await returnButton.click();
  await until(() => status(card) === "returned", "B returned");
  assert.match(await notice.innerText(), /Eine Karte für morgen/);
  await openItem("Zwischen den Zeilen");
  await undoItem.click();
  await undoItem.waitFor({ state: "hidden" });
  assert.equal(status(between), "active");
  assert.equal(status(card), "returned");
  assert.ok(await notice.isVisible(), "the notice still offers B");

  // Undone from the item page: the notice no longer offers it.
  await returnButton.click();
  await until(() => status(between) === "returned", "returned again");
  await undoItem.click();
  await notice.waitFor({ state: "hidden" });
  assert.equal(status(between), "active");

  // A dismissed notice leaves the return, and the item page still offers Undo.
  await returnButton.click();
  await notice.getByRole("button", { name: "Meldung schließen" }).click();
  await notice.waitFor({ state: "hidden" });
  assert.equal(status(between), "returned");
  await undoItem.click();
  await undoItem.waitFor({ state: "hidden" });
  assert.equal(status(between), "active");

  // A refused Undo names the medium and changes nothing.
  await returnButton.click();
  await undo.waitFor();
  const person = (await bridge("parity.listPatrons")).value.find(entry => entry.id === "p1");
  await bridge("parity.savePatron", { ...person, status: "inactive" });
  const refused = snapshot();
  await undo.click();
  await page.getByRole("alert").filter({ hasText: "Die Rückgabe von „Zwischen den Zeilen“ kann nicht mehr rückgängig gemacht werden." }).waitFor();
  assert.deepEqual(snapshot(), refused);
  assert.equal(await undo.count(), 0);
  await page.locator(".detail-head h1:focus").waitFor();
  await undoItem.waitFor({ state: "hidden" });
  await bridge("parity.savePatron", { ...person, status: "active" });

  // A declined or cancelled restore keeps notice and button, a completed one removes both.
  await openItem("Wildes Grün");
  await returnButton.click();
  await undo.waitFor();
  const backup = join(directory, "after-return.sqlite");
  await chooseFile(backup);
  await nav("Einstellungen");
  await page.getByRole("button", { name: "Sicherung erstellen" }).click();
  await page.getByText("Sicherung erstellt.").waitFor();
  const restore = page.getByRole("button", { name: "Sicherung wiederherstellen" });
  page.once("dialog", dialog => void dialog.dismiss());
  await restore.click();
  await chooseFile(null);
  page.once("dialog", dialog => void dialog.accept());
  await restore.click();
  await page.waitForTimeout(300);
  assert.ok(await undo.isVisible());
  await openItem("Wildes Grün");
  assert.ok(await undoItem.isVisible());
  await chooseFile(backup);
  await nav("Einstellungen");
  page.once("dialog", dialog => void dialog.accept());
  await restore.click();
  await page.getByText("Sicherung wiederhergestellt.").waitFor();
  assert.equal(await notice.count(), 0);
  await openItem("Wildes Grün");
  assert.equal(await undoItem.count(), 0);

  // A legacy import removes the notice too.
  await bridge("checkout", card, "p2");
  await nav("Katalog");
  await openItem("Eine Karte für morgen");
  await returnButton.click();
  await undo.waitFor();
  const stamp = "2026-01-02T03:04:05Z", exportFile = join(directory, "fiction-export.json");
  await writeFile(exportFile, JSON.stringify({
    format: "minibiblio-legacy", version: 1, source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" },
    counts: { catalog_items: 1, patrons: 0, loans: 0, app_settings: 0 },
    data: { catalog_items: [{ id: "11111111-1111-4111-8111-111111111111", catalog_id: "1/26", type: "book", title: "Fiktives Altbuch", author: "Test", isbn: null, publisher: null, year: 2020, description: null, genre: null, language: "German", location: null, status: "available", created_at: stamp, updated_at: stamp }], patrons: [], loans: [], app_settings: [] }
  }));
  await chooseFile(exportFile);
  await nav("Migration");
  await page.getByRole("button", { name: "Exportdatei auswählen" }).click();
  await page.getByLabel(/Ich habe die Vorschau geprüft/).check();
  assert.ok(await undo.isVisible());
  await page.getByRole("button", { name: "Import verbindlich durchführen" }).click();
  await page.getByText("Die Bibliothek wurde importiert.", { exact: false }).waitFor();
  await notice.waitFor({ state: "hidden" });
  await close();
  console.log("Loans UI: immediate return, note, key guards, Undo and its refusal, restore and import passed");
}

/** Lends new media to the fixture persons and gives each loan a number and due date of the test's choice. */
async function lendDated(entries) {
  const people = (await bridge("parity.listPatrons")).value.map(person => person.id);
  for (const [index, entry] of entries.entries()) {
    await bridge("parity.saveCatalog", { title: entry.title, author: entry.author ?? "Test", isbn: "", publisher: "", year: "2024", description: "", genre: "Roman", language: "German", location: "", type: "book", status: "available" });
    entry.id = (await bridge("listBooks")).value.find(book => book.title === entry.title).id;
    await bridge("checkout", entry.id, people[index % people.length]);
  }
  await app.close();
  const db = new DatabaseSync(join(directory, "MiniBiblio.sqlite"));
  for (const entry of entries) {
    db.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id=?").run(entry.due, entry.id);
    if (entry.number) db.prepare("UPDATE parity_catalog_items SET catalog_id=? WHERE id=?").run(entry.number, entry.id);
  }
  db.close();
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.locator("tbody tr").first().waitFor();
}
const dayFromNow = (days, hours = 12) => { const date = new Date(); date.setDate(date.getDate() + days); date.setHours(hours, 0, 0, 0); return date; };
const localDay = value => { const date = new Date(value), pad = part => String(part).padStart(2, "0"); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
/** The same moment written with another time zone offset. */
const withOffset = (date, hours) => `${new Date(date.getTime() + hours * 3600000).toISOString().slice(0, 19)}${hours < 0 ? "-" : "+"}${String(Math.abs(hours)).padStart(2, "0")}:00`;
/** Returns the loans the fixtures start with. */
async function returnFixtureLoans() {
  for (const book of (await bridge("listBooks")).value.filter(item => item.patron)) await bridge("returnBook", book.id);
}
const row = title => page.locator("tbody tr").filter({ has: page.locator(".book-link strong", { hasText: title }) });
const titles = async () => (await page.locator("tbody .book-link strong").allTextContents()).map(text => text.replaceAll("\n", ""));
/** A double click at a human pace: by the second click the list has moved up under the pointer. */
async function doubleClick(button, between) {
  await button.scrollIntoViewIfNeeded();
  const spot = await button.boundingBox();
  const click = async clickCount => { await page.mouse.down({ clickCount }); await page.mouse.up({ clickCount }); };
  await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await click(1);
  await between();
  await click(2);
  await page.waitForTimeout(300);
}
/** No list pushes its buttons out of view, and the window itself never scrolls. */
async function nothingClipped(label) {
  const overflow = await page.evaluate(() => ({
    tables: [...document.querySelectorAll(".table-wrap")].map(wrap => wrap.scrollWidth - wrap.clientWidth),
    page: [document.documentElement.scrollWidth - document.documentElement.clientWidth, document.documentElement.scrollHeight - document.documentElement.clientHeight]
  }));
  assert.ok(overflow.tables.every(extra => extra <= 0), `${label}: tables ${overflow.tables}`);
  assert.deepEqual(overflow.page, [0, 0], `${label}: page`);
}
const longTitle = "Die außerordentlich ausführliche Geschichte der Donaudampfschifffahrtsgesellschaftskapitänswitwe";
const longAuthor = "Prof. Dr. Konstantin Alexander Freiherr von Überlingen-Bodensee und Mitwirkende";
const longName = ["Maximiliane-Friederike Theodora", "Freifrau von und zu Hohenlohe-Schillingsfürst-Waldenburg"];
async function longContent() {
  await open();
  await returnFixtureLoans();
  const person = await addPerson(...longName);
  await bridge("checkout", await addMedium(longTitle, longAuthor), person);
  await page.setViewportSize({ width: 1366, height: 688 });
  await nav("Ausleihen");
  await row("Die außerordentlich").waitFor();
  await nothingClipped("Loans");
  await nav("Personen");
  await page.getByRole("button", { name: longName.join(" "), exact: true }).press("Enter");
  await row("Die außerordentlich").waitFor();
  await nothingClipped("person page");
  const [field, heading] = await Promise.all([page.locator(".lending .search").boundingBox(), page.locator(".lending > h2").boundingBox()]);
  assert.ok(Math.abs(field.x - heading.x - 24) < 2, "the lending search starts under its heading");
  await close();
  console.log("Loans UI: long titles and names keep every button in view");
}

const openCount = () => read(db => db.prepare("SELECT COUNT(*) AS n FROM parity_loans WHERE return_date IS NULL").get().n);

async function loansList() {
  await open();
  await returnFixtureLoans();
  await nav("Ausleihen");
  await page.getByText("Zurzeit ist nichts ausgeliehen.").waitFor();
  // Anton is due later in the day than Berta, so only the local date and the title can order them.
  const entries = [
    { title: "Nächste Woche", number: "X-1", due: dayFromNow(7).toISOString() },
    { title: "Berta", due: withOffset(dayFromNow(5, 1), 10) },
    { title: "Anton", due: withOffset(dayFromNow(5, 22), -10) },
    { title: "Heute fällig", due: dayFromNow(0).toISOString() },
    { title: "Lange überfällig", number: "X-12", due: new Date(2026, 0, 15, 12).toISOString() }
  ];
  await lendDated(entries);
  await page.setViewportSize({ width: 1366, height: 688 });
  const order = ["Lange überfällig", "Heute fällig", "Anton", "Berta", "Nächste Woche"];
  const search = () => page.locator(".loans .search input");
  const header = () => page.locator(".catalog-top").innerText();
  const colour = locator => locator.evaluate(element => getComputedStyle(element).color);
  for (const [language, loans, overdue, onLoan, counted, one, none] of [
    ["de", "Ausleihen", "Überfällig", "Ausgeliehen", "5 Ausleihen angezeigt", "1 Ausleihe angezeigt", "Keine passenden Ausleihen gefunden."],
    ["en", "Loans", "Overdue", "On loan", "5 loans shown", "1 loan shown", "No matching loans."]
  ]) {
    await nav(loans);
    assert.deepEqual(await titles(), order, language);
    assert.match(await header(), new RegExp(counted));
    assert.equal((await row("Lange überfällig").locator(".status").innerText()).trim(), overdue);
    assert.equal((await row("Heute fällig").locator(".status").innerText()).trim(), onLoan);
    assert.equal(await row("Anton").locator(".due").innerText(), localDay(dayFromNow(5)));
    assert.equal(await row("Berta").locator(".due").innerText(), localDay(dayFromNow(5)));
    const people = (await bridge("listBooks")).value;
    assert.equal(await row("Anton").locator(".borrower").innerText(), people.find(book => book.title === "Anton").patron);
    for (const theme of ["light", "dark"]) {
      if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
      assert.notEqual(await colour(row("Lange überfällig").locator(".status")), await colour(row("Heute fällig").locator(".status")), theme);
    }
    await page.locator("button.theme").first().click();
    // The exact number of one and a part of another: still by due date, not the exact hit first.
    await search().fill("X-1");
    assert.deepEqual(await titles(), ["Lange überfällig", "Nächste Woche"]);
    await search().fill("X-12");
    assert.deepEqual(await titles(), ["Lange überfällig"]);
    assert.match(await header(), new RegExp(one));
    await search().fill(people.find(book => book.title === "Anton").patron);
    assert.ok((await titles()).includes("Anton"), "found by borrower");
    await search().fill("gibt es nicht");
    await page.getByText(none).waitFor();
    await search().fill("");
    if (language === "de") await page.getByRole("button", { name: "English", exact: true }).click();
  }
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();

  // Extend: the new date, at its new place, with the focus still on that row's button.
  await nav("Ausleihen");
  const today = entries[3];
  const extend = page.getByRole("button", { name: "Verlängern: Heute fällig" });
  await extend.press("Enter");
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  await extend.and(page.locator(":focus")).waitFor();
  const due = storedLoans(today.id).at(-1).due_date;
  assert.equal(await row("Heute fällig").locator(".due").innerText(), localDay(due));
  assert.deepEqual(await titles(), ["Lange überfällig", "Anton", "Berta", "Heute fällig", "Nächste Woche"].sort((a, b) => {
    const days = { "Lange überfällig": "2026-01-15", Anton: localDay(dayFromNow(5)), Berta: localDay(dayFromNow(5)), "Heute fällig": localDay(due), "Nächste Woche": localDay(dayFromNow(7)) };
    return days[a].localeCompare(days[b]) || a.localeCompare(b, "de");
  }));

  // A double click returns one loan, not the one that moves up.
  const before = await titles();
  await doubleClick(page.getByRole("button", { name: `Rückgabe: ${before[0]}` }), () => row(before[0]).waitFor({ state: "detached" }));
  assert.equal(openCount(), 4);
  assert.deepEqual(await titles(), before.slice(1));
  await page.locator(".return-notice").getByRole("button", { name: "Rückgängig" }).click();
  await row(before[0]).waitFor();
  assert.deepEqual(await titles(), before, "Undo brings the row back to its place");
  assert.equal(openCount(), 5);

  // A held Enter on a row returns once: its repeats neither return the next loan nor undo.
  await page.getByRole("button", { name: `Rückgabe: ${before[0]}` }).focus();
  await page.keyboard.down("Enter");
  await page.locator(".return-notice").getByRole("button", { name: "Rückgängig" }).and(page.locator(":focus")).waitFor();
  await page.waitForTimeout(700);
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.waitForTimeout(300);
  assert.equal(openCount(), 4);
  assert.deepEqual(await titles(), before.slice(1));
  await close();

  // A long list: keyboard Return, Back, scroll position and the shortcut.
  await open();
  await returnFixtureLoans();
  await lendDated(Array.from({ length: 18 }, (_, n) => ({ title: `Reihe ${String(n + 1).padStart(2, "0")}`, due: dayFromNow(n + 1).toISOString() })));
  await page.setViewportSize({ width: 1366, height: 688 });
  const main = page.locator("#main");
  const position = () => main.evaluate(element => Math.round(element.scrollTop));
  await page.getByLabel("Medien suchen").fill("Reihe 05");
  await nav("Ausleihen");
  await search().fill("Reihe");
  await main.evaluate(element => { element.scrollTop = element.scrollHeight; });
  const low = await position();
  assert.ok(low > 0, "the list is long enough to scroll");
  const undo = page.locator(".return-notice").getByRole("button", { name: "Rückgängig" });
  await page.getByRole("button", { name: "Rückgabe: Reihe 17" }).press("Enter");
  await undo.and(page.locator(":focus")).waitFor();
  const shown = await undo.boundingBox();
  assert.ok(shown.y >= 0 && shown.y + shown.height <= 688, "Undo is in view");
  assert.equal(await row("Reihe 17").count(), 0);
  await page.waitForTimeout(600);
  await press("Enter");
  await row("Reihe 17").waitFor();

  await main.evaluate(element => { element.scrollTop = 200; });
  await page.locator("tbody .book-link").nth(6).evaluate(link => link.click());
  await page.locator(".detail-head").waitFor();
  assert.equal(await position(), 0, "the item page starts at its top");
  assert.ok(await page.getByRole("button", { name: "Rückgabe erfassen" }).isVisible());
  assert.ok(await page.getByRole("button", { name: "Ausleihe verlängern" }).isVisible());
  assert.equal(await page.getByRole("button", { name: /^(Bearbeiten|Löschen|Aussondern|Aussonderung zurücknehmen)$/ }).count(), 0);
  await page.getByRole("button", { name: "Zurück zu Ausleihen" }).click();
  assert.equal(await search().inputValue(), "Reihe");
  assert.equal(await position(), 200);

  for (const from of ["list", "medium"]) {
    await nav("Ausleihen");
    await search().fill("Reihe 0");
    if (from === "medium") await page.locator("tbody .book-link").first().click();
    await press("Control+f");
    const catalogSearch = page.getByLabel("Medien suchen");
    await catalogSearch.and(page.locator(":focus")).waitFor();
    assert.equal(await catalogSearch.inputValue(), "", `Ctrl+F from the Loans ${from}`);
    assert.equal(await page.getByRole("button", { name: "Alle Medien", exact: true }).getAttribute("aria-pressed"), "true");
  }
  await close();
  console.log("Loans UI: order, search, overdue mark, Extend, guarded Return, Undo, Back and Ctrl+F in Loans passed");
}

const addPerson = async (first_name, last_name, status = "active") => {
  await bridge("parity.savePatron", { first_name, last_name, email: "", phone: "", address: "", birthdate: "", status });
  return (await bridge("parity.listPatrons")).value.find(person => person.first_name === first_name && person.last_name === last_name).id;
};
const addMedium = async (title, author = "Test") => {
  await bridge("parity.saveCatalog", { title, author, isbn: "", publisher: "", year: "2024", description: "", genre: "Roman", language: "German", location: "", type: "book", status: "available" });
  return (await bridge("listBooks")).value.find(book => book.title === title).id;
};
/** Changes the database while the application is closed. */
async function whileClosed(work) {
  await app.close();
  const db = new DatabaseSync(join(directory, "MiniBiblio.sqlite"));
  work(db);
  db.close();
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.locator("tbody tr").first().waitFor();
}
/** The list of current or of past loans on a person page. */
const personList = name => page.locator(".person > .catalog-panel").filter({ has: page.getByRole("heading", { name, exact: true }) });
const listTitles = async name => (await personList(name).locator(".book-link strong").allTextContents()).map(text => text.replaceAll("\n", ""));

async function personPage() {
  await open();
  await returnFixtureLoans();
  for (let n = 1; n <= 20; n++) await addPerson("Liste", `Person ${String(n).padStart(2, "0")}`);
  const pia = await addPerson("Pia", "Prüfer");
  await addPerson("Pia", "Prüfer");
  const namesake = (await bridge("parity.listPatrons")).value.find(entry => entry.last_name === "Prüfer" && entry.id !== pia).id;
  await addPerson("Neu", "Ohne");
  const ids = {};
  for (const title of ["Altes Buch", "Verschwunden", "Zurückgebracht", "Überzogen", ...Array.from({ length: 12 }, (_, n) => `Laufend ${String(n + 1).padStart(2, "0")}`)]) ids[title] = await addMedium(title);
  for (const title of Object.keys(ids)) await bridge("checkout", ids[title], pia);
  for (const title of ["Altes Buch", "Zurückgebracht"]) await bridge("returnBook", ids[title]);
  const today = localDay(new Date());
  await bridge("parity.savePatron", { id: pia, first_name: "Pia", last_name: "Prüfer", email: "pia@example.invalid", phone: "0123", address: "Fiktiver Weg 1", birthdate: "2000-02-03", status: "active" });
  await page.evaluate(([id, date]) => window.library.acquisitions.retire({ itemIds: [id], date, reason: "worn_out", note: "" }), [ids["Altes Buch"], today]);
  await whileClosed(db => {
    db.prepare("UPDATE parity_loans SET status='lost' WHERE catalog_item_id=?").run(ids.Verschwunden);
    db.prepare("UPDATE parity_catalog_items SET status='lost' WHERE id=?").run(ids.Verschwunden);
    db.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id=?").run(new Date(2026, 0, 15, 12).toISOString(), ids["Überzogen"]);
    for (let n = 1; n <= 12; n++) db.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id=?").run(dayFromNow(n).toISOString(), ids[`Laufend ${String(n).padStart(2, "0")}`]);
  });
  await page.setViewportSize({ width: 1366, height: 688 });
  const main = page.locator("#main");
  const position = () => main.evaluate(element => Math.round(element.scrollTop));
  const listSearch = page.locator(".parity label.search input");
  /** By membership number, which alone tells equal names apart. */
  const openPerson = async (name, id) => {
    const number = id && (await bridge("parity.listPatrons")).value.find(entry => entry.id === id).membership_id;
    await page.locator(".parity-table tbody tr").filter(number ? { hasText: number } : {}).getByRole("button", { name, exact: true }).press("Enter");
    await page.getByRole("heading", { name, exact: true }).waitFor();
  };
  const backToPatrons = page.getByRole("button", { name: "Zurück zu Personen" });

  // From a searched and scrolled list to a person and back.
  await nav("Personen");
  await listSearch.fill("Liste");
  await main.evaluate(element => { element.scrollTop = 250; });
  assert.equal(await position(), 250, "the list is long enough to scroll");
  await page.getByRole("button", { name: "Liste Person 12", exact: true }).evaluate(button => button.click());
  await page.getByRole("heading", { name: "Liste Person 12" }).waitFor();
  assert.equal(await position(), 0);
  await page.getByText("Keine aktuellen Ausleihen.").waitFor();
  await page.getByText("Keine früheren Ausleihen.").waitFor();
  await backToPatrons.click();
  assert.equal(await listSearch.inputValue(), "Liste");
  assert.equal(await position(), 250);

  // A name opens its page also while a form is open above the list.
  await page.locator(".parity-toolbar > button").click();
  await openPerson("Liste Person 01");
  assert.equal(await page.locator(".parity form").count(), 0);
  await backToPatrons.click();
  assert.equal(await page.locator(".parity form").count(), 0);

  // Details, current loans by due date, past loans newest first; only this person's.
  await listSearch.fill("Pia");
  await openPerson("Pia Prüfer", pia);
  const head = await page.locator(".person-head").innerText();
  for (const text of ["pia@example.invalid", "0123", "Fiktiver Weg 1", "2000-02-03", "Aktiv"]) assert.ok(head.includes(text), text);
  assert.ok(head.includes((await bridge("parity.listPatrons")).value.find(entry => entry.id === pia).membership_id));
  const current = "Aktuelle Ausleihen", past = "Frühere Ausleihen";
  await personList(past).locator("tbody tr").first().waitFor();
  const running = Array.from({ length: 12 }, (_, n) => `Laufend ${String(n + 1).padStart(2, "0")}`);
  assert.deepEqual(await listTitles(current), ["Überzogen", ...running]);
  assert.deepEqual(await listTitles(past), ["Zurückgebracht", "Verschwunden", "Altes Buch"]);
  assert.equal((await row("Überzogen").locator(".status").innerText()).trim(), "Überfällig");
  assert.match(await row("Verschwunden").innerText(), /Verloren/);
  assert.ok((await row("Zurückgebracht").innerText()).includes(today), "return date");
  await backToPatrons.click();
  await openPerson("Pia Prüfer", namesake);
  await page.getByText("Keine aktuellen Ausleihen.").waitFor();
  await backToPatrons.click();
  await openPerson("Pia Prüfer", pia);
  await personList(past).locator("tbody tr").first().waitFor();

  const extend = page.getByRole("button", { name: "Verlängern: Überzogen" });
  await extend.press("Enter");
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  await extend.and(page.locator(":focus")).waitFor();
  const extended = localDay(storedLoans(ids["Überzogen"]).at(-1).due_date);
  assert.equal(await row("Überzogen").locator(".due").innerText(), extended);
  assert.equal((await row("Überzogen").locator(".status").innerText()).trim(), "Ausgeliehen");

  // The message stays where it was caused: not on a medium, the list or another person.
  const extendedNotice = page.getByText("Die Ausleihe wurde verlängert.");
  await backToPatrons.click();
  await listSearch.waitFor();
  assert.equal(await extendedNotice.count(), 0, "back to the list");
  await openPerson("Pia Prüfer", pia);
  await personList(current).locator(".book-link", { hasText: "Laufend 01" }).click();
  await page.getByRole("button", { name: "Ausleihe verlängern" }).click();
  await extendedNotice.waitFor();
  await page.getByRole("button", { name: "Zurück zu Pia Prüfer" }).click();
  await page.getByRole("heading", { name: "Pia Prüfer" }).waitFor();
  assert.equal(await extendedNotice.count(), 0, "back from a medium");
  await personList(past).locator("tbody tr").first().waitFor();

  // A double click returns one loan.
  const before = await listTitles(current);
  await doubleClick(page.getByRole("button", { name: `Rückgabe: ${before[0]}` }), () => personList(current).locator("tr", { hasText: before[0] }).waitFor({ state: "detached" }));
  assert.deepEqual(await listTitles(current), before.slice(1));
  await personList(past).locator("tr", { hasText: before[0] }).waitFor();
  assert.equal(storedLoans(ids[before[1]]).at(-1).return_date, null);
  const undo = page.locator(".return-notice").getByRole("button", { name: "Rückgängig" });
  await undo.click();
  await personList(current).locator("tr", { hasText: before[0] }).waitFor();
  await personList(past).locator("tr", { hasText: before[0] }).waitFor({ state: "detached" });
  assert.deepEqual(await listTitles(current), before);

  // Keyboard Return far down the page.
  await main.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await page.getByRole("button", { name: "Rückgabe: Laufend 12" }).press("Enter");
  await undo.and(page.locator(":focus")).waitFor();
  const shown = await undo.boundingBox();
  assert.ok(shown.y >= 0 && shown.y + shown.height <= 688, "Undo is in view");
  await page.waitForTimeout(600);
  await press("Enter");
  await personList(current).locator("tr", { hasText: "Laufend 12" }).waitFor();

  // A past loan opens the medium, also a retired one, which cannot be taken back from here.
  await main.evaluate(element => { element.scrollTop = element.scrollHeight; });
  const low = await position();
  await personList(past).locator(".book-link", { hasText: "Altes Buch" }).click();
  await page.getByRole("heading", { name: "Altes Buch" }).waitFor();
  assert.ok(await page.getByRole("heading", { name: "Aussonderung" }).isVisible());
  assert.equal(await page.getByRole("button", { name: /^(Bearbeiten|Löschen|Aussondern|Aussonderung zurücknehmen)$/ }).count(), 0);
  await page.getByRole("button", { name: "Zurück zu Pia Prüfer" }).click();
  await page.getByRole("heading", { name: "Pia Prüfer" }).waitFor();
  assert.equal(await position(), low, "back at the same place");

  // Editing returns to the page, saved or not.
  await main.evaluate(element => { element.scrollTop = 0; });
  const edit = page.locator(".person-head").getByRole("button", { name: "Bearbeiten" });
  await edit.click();
  await page.getByLabel("Telefon").fill("999");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("heading", { name: "Pia Prüfer" }).waitFor();
  assert.ok((await page.locator(".person-head").innerText()).includes("0123"));
  await edit.click();
  await page.getByLabel("Telefon").fill("4567");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByText("Gespeichert.").waitFor();
  assert.ok((await page.locator(".person-head").innerText()).includes("4567"));
  await backToPatrons.click();
  await listSearch.waitFor();
  assert.equal(await page.getByText("Gespeichert.").count(), 0, "saved: back to the list");
  await openPerson("Pia Prüfer", pia);
  await edit.click();
  await page.getByLabel("Telefon").fill("unsaved");
  await press("Control+f");
  await page.getByRole("button", { name: "Weiter bearbeiten" }).press("Enter");
  assert.equal(await page.getByLabel("Telefon").inputValue(), "unsaved");
  await page.getByRole("button", { name: "Abbrechen" }).click();

  // Delete is refused with loan history, and otherwise leads back to the list.
  const remove = page.locator(".person-head").getByRole("button", { name: "Löschen" });
  page.once("dialog", dialog => void dialog.accept());
  await remove.click();
  await page.getByRole("alert").filter({ hasText: "Ausleihverlauf" }).waitFor();
  await page.getByRole("heading", { name: "Pia Prüfer" }).waitFor();
  await backToPatrons.click();
  await listSearch.fill("Ohne");
  await openPerson("Neu Ohne");
  page.once("dialog", dialog => void dialog.accept());
  await remove.click();
  await listSearch.waitFor();
  await page.getByText("Keine Einträge gefunden.").waitFor();

  for (const from of ["page", "medium"]) {
    await nav("Katalog");
    await page.getByLabel("Medien suchen").fill("Laufend");
    await nav("Personen");
    await listSearch.fill("Pia");
    await openPerson("Pia Prüfer", pia);
    if (from === "medium") await personList(current).locator(".book-link").first().click();
    await press("Control+f");
    const catalogSearch = page.getByLabel("Medien suchen");
    await catalogSearch.and(page.locator(":focus")).waitFor();
    assert.equal(await catalogSearch.inputValue(), "", `Ctrl+F from the person ${from}`);
    assert.equal(await page.getByRole("button", { name: "Alle Medien", exact: true }).getAttribute("aria-pressed"), "true");
  }
  await close();
  console.log("Loans UI: person page with loans, Extend, Return, Undo, Edit, Delete, Back and Ctrl+F passed");
}

async function lendSeveral() {
  await open();
  await returnFixtureLoans();
  const nina = await addPerson("Nina", "Nutzer");
  const other = await addPerson("Otto", "Anders");
  await addPerson("Ines", "Inaktiv", "inactive");
  await addPerson("Susi", "Gesperrt", "suspended");
  const ids = {};
  for (const [title, author] of [["Erstes Buch", "Ada Autorin"], ["Zweites Buch", "Ben Autor"], ["Drittes Buch", "Cleo Autorin"], ["Viertes Buch", "Dora Autorin"], ["Kaputtes Buch", "Test"], ["Altbestand", "Test"]]) ids[title] = await addMedium(title, author);
  await bridge("checkout", ids.Altbestand, nina);
  await whileClosed(db => db.prepare("UPDATE parity_catalog_items SET status='damaged' WHERE id=?").run(ids["Kaputtes Buch"]));
  await nav("Personen");
  const openPerson = async name => { await page.getByRole("button", { name, exact: true }).press("Enter"); await page.getByRole("heading", { name, exact: true }).waitFor(); };
  const backToPatrons = page.getByRole("button", { name: "Zurück zu Personen" });
  for (const name of ["Ines Inaktiv", "Susi Gesperrt"]) {
    await openPerson(name);
    await page.getByText("Nur aktive Personen können ausleihen.").waitFor();
    assert.equal(await page.locator(".lending input").count(), 0);
    await backToPatrons.click();
  }
  await openPerson("Nina Nutzer");
  const search = page.getByLabel("Medium zum Ausleihen suchen");
  const collected = async () => page.getByRole("list", { name: "Zum Ausleihen" }).locator("strong").allTextContents();
  const lendButton = page.locator(".lending .primary");
  /** Types a search and adds a medium, all by keyboard. */
  async function add(text, title) {
    await search.focus();
    await press("Control+a");
    await type(text);
    const button = page.getByRole("button", { name: `Hinzufügen: ${title}`, exact: true });
    await button.press("Enter");
    await search.and(page.locator(":focus")).waitFor();
  }
  const remove = title => page.getByRole("button", { name: `Entfernen: ${title}`, exact: true }).press("Enter");
  const niLoans = () => read(db => db.prepare("SELECT catalog_item_id AS item, due_date, checkout_date, notes FROM parity_loans WHERE patron_id=? AND return_date IS NULL").all(nina)).map(row => ({ ...row }));

  // Unavailable media are shown with their state and cannot be added.
  await search.fill("Kaputtes");
  await page.locator(".matches").getByText("Beschädigt").waitFor();
  assert.equal(await page.getByRole("button", { name: "Hinzufügen: Kaputtes Buch" }).isDisabled(), true);
  await search.fill("Altbestand");
  await page.locator(".matches").getByText("Ausgeliehen").waitFor();
  assert.equal(await page.getByRole("button", { name: "Hinzufügen: Altbestand" }).isDisabled(), true);
  await search.fill("gibt es nicht");
  await page.locator(".lending").getByText("Keine passenden Medien gefunden.", { exact: false }).waitFor();

  // By title and by author; added media cannot be added twice; removed ones are not lent.
  await add("erstes", "Erstes Buch");
  await add("ben autor", "Zweites Buch");
  await add("drittes", "Drittes Buch");
  assert.equal(await page.getByRole("button", { name: "Hinzugefügt: Drittes Buch" }).isDisabled(), true);
  assert.deepEqual(await collected(), ["Erstes Buch", "Zweites Buch", "Drittes Buch"]);
  await remove("Zweites Buch");
  assert.deepEqual(await collected(), ["Erstes Buch", "Drittes Buch"]);
  await add("zweites", "Zweites Buch");

  // A double click removes one medium, not also the one that moves up under the pointer.
  await doubleClick(page.getByRole("button", { name: "Entfernen: Erstes Buch", exact: true }),
    () => page.getByRole("button", { name: "Entfernen: Erstes Buch", exact: true }).waitFor({ state: "detached" }));
  assert.deepEqual(await collected(), ["Drittes Buch", "Zweites Buch"]);
  await remove("Drittes Buch");
  await remove("Zweites Buch");
  await add("erstes", "Erstes Buch");
  await add("drittes", "Drittes Buch");
  await add("zweites", "Zweites Buch");

  // Unsaved: Ctrl+F asks, and a current loan opened and left keeps everything.
  await page.getByLabel("Leihfrist").selectOption("21");
  await page.getByLabel("Notizen").fill("Zusammen für Fiktion");
  async function asksAndKeeps() {
    await press("Control+f");
    await page.getByRole("button", { name: "Weiter bearbeiten" }).press("Enter");
  }
  await asksAndKeeps();
  await personList("Aktuelle Ausleihen").locator(".book-link", { hasText: "Altbestand" }).click();
  await page.getByRole("heading", { name: "Altbestand" }).waitFor();
  await asksAndKeeps();
  await page.getByRole("button", { name: "Zurück zu Nina Nutzer" }).click();
  assert.deepEqual(await collected(), ["Erstes Buch", "Drittes Buch", "Zweites Buch"]);
  assert.equal(await page.getByLabel("Notizen").inputValue(), "Zusammen für Fiktion");
  // The offered periods are loaded anew with the page.
  await page.locator(".lending option").first().waitFor({ state: "attached" });
  assert.equal(await page.getByLabel("Leihfrist").inputValue(), "21");
  await page.locator(".person-head").getByRole("button", { name: "Bearbeiten" }).click();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  assert.equal((await collected()).length, 3, "editing the person keeps them");

  // Two lent elsewhere meanwhile: nothing is lent, and the first of them in the list is named.
  await bridge("checkout", ids["Zweites Buch"], other);
  await bridge("checkout", ids["Drittes Buch"], other);
  await lendButton.press("Enter");
  await page.locator(".lending").getByRole("alert").filter({ hasText: "Nichts wurde ausgeliehen: „Drittes Buch“ ist bereits ausgeliehen." }).waitFor();
  assert.deepEqual(niLoans().map(loan => loan.item), [ids.Altbestand]);
  assert.deepEqual(await collected(), ["Erstes Buch", "Drittes Buch", "Zweites Buch"]);
  await remove("Drittes Buch");
  await lendButton.press("Enter");
  await page.locator(".lending").getByRole("alert").filter({ hasText: "„Zweites Buch“ ist bereits ausgeliehen." }).waitFor();
  await remove("Zweites Buch");
  assert.equal(await page.locator(".lending").getByRole("alert").count(), 0);
  await add("viertes", "Viertes Buch");
  await bridge("parity.saveCatalog", { ...(await bridge("parity.listCatalog")).value.find(item => item.id === ids["Viertes Buch"]), status: "reserved" });
  await lendButton.press("Enter");
  await page.locator(".lending").getByRole("alert").filter({ hasText: "„Viertes Buch“ ist reserviert." }).waitFor();
  await remove("Viertes Buch");

  // Correct and retry, with three media, one period and one note.
  await bridge("returnBook", ids["Zweites Buch"]);
  await bridge("returnBook", ids["Drittes Buch"]);
  // Returned past the screen: an extension reloads it, and the collected media stay.
  await page.getByRole("button", { name: "Verlängern: Altbestand" }).press("Enter");
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  await add("zweites", "Zweites Buch");
  await add("drittes", "Drittes Buch");
  assert.equal(await lendButton.innerText(), "3 Medien ausleihen");
  await lendButton.press("Enter");
  await page.getByRole("status").filter({ hasText: "3 Medien wurden an Nina Nutzer ausgeliehen." }).waitFor();
  const lent = niLoans().filter(loan => loan.item !== ids.Altbestand);
  assert.deepEqual(lent.map(loan => loan.item).sort(), [ids["Erstes Buch"], ids["Zweites Buch"], ids["Drittes Buch"]].sort());
  assert.equal(new Set(lent.map(loan => localDay(loan.due_date))).size, 1);
  assert.equal(localDay(lent[0].due_date), localDay(dayFromNow(21)));
  assert.ok(lent.every(loan => loan.notes === "Zusammen für Fiktion"));
  await personList("Aktuelle Ausleihen").locator("tr", { hasText: "Erstes Buch" }).waitFor();
  assert.equal(await page.getByRole("list", { name: "Zum Ausleihen" }).count(), 0);
  assert.equal(await search.inputValue(), "");
  // Nothing is left to ask about.
  await bridge("parity.saveCatalog", { ...(await bridge("parity.listCatalog")).value.find(item => item.id === ids["Viertes Buch"]), status: "available" });
  await press("Control+f");
  await page.getByLabel("Medien suchen").and(page.locator(":focus")).waitFor();

  // Who was deactivated meanwhile gets the reason, and no media can be collected.
  await nav("Personen");
  await openPerson("Nina Nutzer");
  await add("viertes", "Viertes Buch");
  assert.equal(await page.getByLabel("Notizen").inputValue(), "");
  assert.equal(await page.getByLabel("Leihfrist").inputValue(), "14");
  const record = (await bridge("parity.listPatrons")).value.find(entry => entry.id === nina);
  await bridge("parity.savePatron", { ...record, status: "inactive" });
  await lendButton.press("Enter");
  await page.locator(".lending").getByRole("alert").filter({ hasText: "Die Person ist nicht aktiv" }).waitFor();
  await page.getByText("Nur aktive Personen können ausleihen.").waitFor();
  assert.equal(niLoans().length, 4);
  // The media are still collected, but not shown: nothing to ask about.
  async function searchesAtOnce(label) {
    await press("Control+f");
    assert.equal(await page.getByRole("dialog").count(), 0, label);
    await page.getByLabel("Medien suchen").and(page.locator(":focus")).waitFor();
  }
  await searchesAtOnce("a person who may not borrow");
  // Nor for the period and note left after the last medium was removed.
  await bridge("parity.savePatron", { ...record, status: "active" });
  await nav("Personen");
  await openPerson("Nina Nutzer");
  await add("viertes", "Viertes Buch");
  await page.getByLabel("Leihfrist").selectOption("21");
  await page.getByLabel("Notizen").fill("Bleibt nicht sichtbar");
  await remove("Viertes Buch");
  await searchesAtOnce("no collected media");
  await close();
  console.log("Loans UI: several media lent together by keyboard, refusals, retry and unsaved input passed");
}

try {
  await bridgeCalls();
  await borrowerField();
  await returnOnItemPage();
  await loansList();
  await personPage();
  await lendSeveral();
  await longContent();
} finally { await close(); }
