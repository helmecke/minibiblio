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

  // Lending without a pointer.
  await type("toni");
  await options.first().waitFor();
  await press("ArrowDown", "Enter");
  await confirm.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(storedLoans("MB-00127").at(-1).patron_id, namesakes.find(person => shown[1].includes(person.membershipId)).id);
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

try {
  await bridgeCalls();
  await borrowerField();
  await returnOnItemPage();
} finally { await close(); }
