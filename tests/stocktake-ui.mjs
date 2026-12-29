import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Stocktaking in disposable profiles with fictional data. Requires a current build.
const bundles = await mkdtemp(join(tmpdir(), "minibiblio-test-stocktake-build-"));
const bundled = join(bundles, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: bundled, bundle: true, platform: "node", format: "cjs" });
const { openLibrary } = createRequire(import.meta.url)(bundled);

/** The one moment the renderer's clock shows, so that nothing depends on the day of the run. */
const NOW = new Date(2030, 5, 15, 12);
let app, page, directory, path;
const errors = [];

async function launch() {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  page.on("pageerror", error => errors.push(error));
  await page.clock.setFixedTime(NOW);
  await page.locator(".search input").waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
}
async function close() {
  const running = app;
  app = undefined;
  if (running) await running.close();
}
/** Starts over with a new, empty library. */
async function open() {
  await close();
  directory = await mkdtemp(join(tmpdir(), "minibiblio-test-stocktake-"));
  path = join(directory, "MiniBiblio.sqlite");
  // An existing empty library, so that the profile is not seeded with other media.
  openLibrary(path).close();
  await launch();
}
const sql = work => { const db = new DatabaseSync(path, { readOnly: true }); try { return work(db); } finally { db.close(); } };
/** Every row a stocktake must not change, and its own rows. */
const records = () => sql(db => ["parity_catalog_items", "parity_loans", "acq_retirements"].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()));
const runs = () => sql(db => db.prepare("SELECT COUNT(*) AS n FROM stocktakes").get().n);

/** Adds copies over the bridge and returns their ids by title; `copies` holds what differs from a plain book. */
const add = copies => page.evaluate(async copies => {
  const ids = {};
  for (const copy of copies) ids[copy.title] = await window.library.parity.saveCatalog({ author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available", ...copy });
  return ids;
}, copies);
const person = () => page.evaluate(async () => {
  if (!(await window.library.listPatrons()).length) await window.library.parity.savePatron({ first_name: "Fiktiv", last_name: "Person", email: "", phone: "", address: "", birthdate: "", status: "active" });
});
const lend = async ids => { await person(); await page.evaluate(async ids => { const [patron] = await window.library.listPatrons(); for (const id of ids) await window.library.checkout(id, patron.id); }, ids); };
const overview = () => page.evaluate(() => window.library.stocktake.overview());
const numbers = () => page.evaluate(async () => Object.fromEntries((await window.library.parity.listCatalog()).map(entry => [entry.title, entry.catalog_id])));

const sidebar = () => page.locator(".sidebar nav");
const nav = name => sidebar().getByRole("button", { name, exact: true }).click();
const ui = () => page.locator(".parity");
const button = name => ui().getByRole("button", { name, exact: true });
const focused = () => page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200));
const rejected = async (call, code, label) => assert.rejects(page.evaluate(call[0], call[1]), error => new RegExp(`\\b${code}\\b`).test(error.message), label);

/** The question asked before a step that cannot be taken back. */
const question = () => page.getByRole("dialog");
/** A finished stocktake's list is read when it is opened. */
const read = () => page.getByText(/^(Wird geladen|Loading)…$/).waitFor({ state: "detached" });
/** Waits until the question is shown and has given the declining button the focus. */
const asked = () => page.waitForFunction(() => document.activeElement?.matches('[role="dialog"] button.primary'));
/** Reads the question, answers it with the pointer and returns what it said. */
async function answer(yes) {
  await question().waitFor();
  const text = await question().innerText();
  await question().locator(yes ? "button.secondary" : "button.primary").click();
  await question().waitFor({ state: "detached" });
  return text;
}

/** Malformed arguments are refused without a change. */
async function bridge() {
  await open();
  const ids = await add([{ title: "Eins" }]);
  const before = records();
  for (const [label, scope] of [["nothing", null], ["text", "all"], ["another key", { kind: "all", value: "", more: 1 }], ["unknown kind", { kind: "shelf", value: "" }], ["no value", { kind: "location" }], ["number value", { kind: "location", value: 1 }], ["blank value", { kind: "location", value: " " }]]) {
    await rejected([scope => window.library.stocktake.start(scope), scope], "ERR_INPUT", label);
  }
  assert.equal(runs(), 0);
  await page.evaluate(() => window.library.stocktake.start({ kind: "all", value: "" }));
  const run = (await overview()).running.id;
  await rejected([() => window.library.stocktake.start({ kind: "all", value: "" }), null], "ERR_STOCKTAKE", "a second stocktake");
  for (const args of [["", "1"], [5, "1"], [run, 5], [run, null], ["x".repeat(101), "1"]]) {
    await rejected([([id, entry]) => window.library.stocktake.scan(id, entry), args], "ERR_INPUT", JSON.stringify(args).slice(0, 40));
  }
  for (const args of [["", []], [run, "all"], [run, [1]], [run, [""]], [run, [ids.Eins, ids.Eins]]]) {
    await rejected([([id, items]) => window.library.stocktake.finish(id, items), args], "ERR_INPUT", JSON.stringify(args).slice(0, 40));
  }
  for (const args of [["", "1"], [run, 5], [run, null]]) {
    await rejected([([id, entry]) => window.library.stocktake.remove(id, entry), args], "ERR_INPUT", JSON.stringify(args));
  }
  await rejected([id => window.library.stocktake.remove(id, "1"), "other"], "ERR_STOCKTAKE", "remove from another");
  await rejected([id => window.library.stocktake.missing(id), ""], "ERR_INPUT", "list without id");
  await rejected([id => window.library.stocktake.missing(id), run], "ERR_STOCKTAKE", "list of the running one");
  await rejected([id => window.library.stocktake.cancel(id), ""], "ERR_INPUT", "cancel without id");
  await rejected([id => window.library.stocktake.cancel(id), "other"], "ERR_STOCKTAKE", "cancel another");
  await rejected([([id, items]) => window.library.stocktake.finish(id, items), ["other", []]], "ERR_STOCKTAKE", "finish another");
  await rejected([id => window.library.stocktake.scan(id, "1"), "other"], "ERR_STOCKTAKE", "scan another");
  assert.deepEqual(records(), before);
  assert.equal(runs(), 1);
  assert.equal(await page.evaluate(id => window.library.stocktake.scan(id, "   "), run), null);
}

/** Start in the chosen scope, keep it across a restart, cancel after confirmation. */
async function startAndCancel() {
  await open();
  await add([{ title: "Keller eins", location: "Keller" }, { title: "Keller zwei", location: "keller " }, { title: "Dach", location: "Dachboden", genre: "Krimi" }]);
  const before = records();
  await nav("Inventur");
  await button("Inventur starten").waitFor();
  await ui().getByLabel("Umfang").selectOption({ label: "Standort" });
  assert.deepEqual(await ui().locator("select").nth(1).locator("option").allTextContents(), ["Dachboden", "Keller"]);
  await ui().locator("select").nth(1).selectOption("Keller");
  await button("Inventur starten").click();
  await ui().getByRole("heading", { name: "Standort: Keller" }).waitFor();
  assert.match(await ui().innerText(), /0 von 2 gesehen/);
  assert.equal(await button("Inventur starten").count(), 0, "no second one can be started");
  const run = (await overview()).running;

  await close();
  await launch();
  await nav("Inventur");
  await ui().getByRole("heading", { name: "Standort: Keller" }).waitFor();
  assert.deepEqual((await overview()).running, run);

  await button("Inventur abbrechen").click();
  await asked();
  assert.deepEqual(await question().getByRole("button").allInnerTexts(), ["Inventur verwerfen", "Inventur behalten"], "the buttons name what they do");
  assert.match(await focused(), />Inventur behalten</, "declining is the default");
  assert.match(await answer(false), /^Inventur abbrechen\?\s+Alle erfassten Nummern/);
  assert.equal(runs(), 1, "declined");
  await button("Inventur abbrechen").click();
  await answer(true);
  await button("Inventur starten").waitFor();
  assert.equal(runs(), 0);
  assert.deepEqual(records(), before);
}

const field = () => ui().getByLabel("Inventarnummer", { exact: true }).or(ui().getByLabel("Inventory number", { exact: true }));
const latest = () => ui().locator(".latest-outcome").innerText().then(text => text.replace(/\s+/g, " ").trim());
const earlier = () => ui().locator(".earlier-outcomes li").allInnerTexts().then(all => all.map(text => text.replace(/\s+/g, " ").trim()));
const atField = () => field().evaluate(element => element === document.activeElement);
const progress = () => ui().locator(".stocktake-progress strong").innerText();
/** Records every entry the renderer sends with what came back, beneath the interface. */
const scans = () => sql(db => db.prepare("SELECT catalog_item_id AS id, expected FROM stocktake_items WHERE seen_at IS NOT NULL").all());
/** Types an entry and Enter as a scanner does, into whatever has the focus, and waits until it is shown. */
async function scan(entry, expected) {
  await page.keyboard.type(entry);
  await page.keyboard.press("Enter");
  await page.waitForFunction(text => document.querySelector(".latest-outcome").textContent.includes(text), expected);
  assert.equal(await field().inputValue(), "");
  assert.ok(await atField(), "the field keeps the focus");
}

/** Fast successive entries, the kept outcomes, warnings without actions, and a return made elsewhere. */
async function scanView() {
  await open();
  const ids = await add([
    ...Array.from({ length: 30 }, (_, index) => ({ title: `Medium ${index + 1}`, location: "Keller" })),
    { title: "Verliehen", location: "Keller" }, { title: "Verloren", location: "Keller", status: "lost" }, { title: "Ausgesondert", location: "Keller" }, { title: "Draussen", location: "Dachboden", genre: "Krimi" }
  ]);
  await lend([ids.Verliehen]);
  await page.evaluate(id => window.library.acquisitions.retire({ itemIds: [id], date: "2020-01-02", reason: "worn_out", note: "" }), ids.Ausgesondert);
  const n = await numbers();
  await nav("Inventur");
  await ui().getByLabel("Umfang").selectOption("location");
  await ui().locator("select").nth(1).selectOption("Keller");
  await button("Inventur starten").click();
  await field().waitFor();
  assert.ok(await atField(), "focused when the stocktake opens");
  const before = records();

  await scan(n["Medium 1"], "Gesehen");
  assert.match(await latest(), /^Gesehen Medium 1 · /);
  await scan(n["Medium 1"], "Schon gesehen");
  await scan(n.Verliehen, "Laut Ausleihe verliehen");
  await scan(n.Verloren, "Bereits als verloren geführt");
  await scan(n.Ausgesondert, "Ausgesondert");
  await scan(n.Draussen, "Gehört nicht zu dieser Inventur");
  assert.match(await latest(), /Standort: Dachboden Kategorie: Krimi/);
  await scan("99/99", "Unbekannte Nummer");
  assert.match(await latest(), /99\/99/);
  assert.equal((await earlier()).length, 6);
  assert.match((await earlier())[0], /^Gehört nicht zu dieser Inventur Draussen/, "the latest first");
  assert.equal(await progress(), "2 von 31 gesehen");

  // Three entries, one right after another, without waiting.
  await page.keyboard.type(`${n["Medium 2"]}\n${n["Medium 3"]}\n${n["Medium 4"]}\n`);
  await page.waitForFunction(() => document.querySelector(".latest-outcome").textContent.includes("Medium 4"));
  assert.deepEqual((await earlier()).slice(0, 2).map(text => text.split(" · ")[0]), ["Gesehen Medium 3", "Gesehen Medium 2"]);
  // At most twenty outcomes are shown.
  for (let index = 5; index <= 24; index++) await page.keyboard.type(`${n[`Medium ${index}`]}\n`);
  await page.waitForFunction(() => document.querySelector(".latest-outcome").textContent.includes("Medium 24"));
  assert.equal((await earlier()).length, 19);

  const warnings = ui().locator("section", { hasText: "Hinweise" }).locator(".stocktake-table:not(.open-entries) tbody tr");
  assert.deepEqual((await warnings.locator("td:first-child > strong").allInnerTexts()).sort(), ["Ausgesondert", "Draussen", "Verliehen", "Verloren"]);
  assert.equal(await warnings.locator("button, a, input, select").count(), 0, "the warnings offer no action");
  assert.deepEqual(records(), before, "entries change no copy, loan or retirement");

  // A printed label of a number with a leading space types that space, and only that copy is recorded.
  await renumber(ids["Medium 28"], " A1");
  await renumber(ids["Medium 29"], "A1");
  const seenOnly = scans().map(row => row.id);
  await page.keyboard.type(" A1\n");
  await page.waitForFunction(() => document.querySelector(".latest-outcome").textContent.includes("Medium 28"));
  assert.deepEqual(scans().map(row => row.id).filter(id => !seenOnly.includes(id)), [ids["Medium 28"]]);
  await renumber(ids["Medium 28"], "901/28");
  await renumber(ids["Medium 29"], "901/29");

  // A return made in Loans counts, and its warning is gone.
  assert.equal(await progress(), "26 von 31 gesehen");
  await nav("Ausleihe");
  await page.getByRole("button", { name: "Rückgabe: Verliehen" }).click();
  await nav("Inventur");
  await field().waitFor();
  assert.ok(await atField());
  assert.deepEqual((await warnings.locator("td:first-child > strong").allInnerTexts()).sort(), ["Ausgesondert", "Draussen", "Verloren"]);
  assert.equal(await progress(), "26 von 31 gesehen", "it was entered before");

  // Undo of that return is reflected at once: the copy is on loan again.
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await ui().locator("section", { hasText: "Hinweise" }).getByText("Verliehen", { exact: true }).waitFor();

  // Every outcome is announced in both languages: each is in the live region, as a new element.
  assert.equal(await ui().locator(".latest-outcome").getAttribute("role"), "status");
  await page.getByRole("button", { name: "English", exact: true }).click();
  assert.ok(await atField(), "a click elsewhere gives the field the focus back");
  for (const [entry, text] of [[n["Medium 25"], "Seen"], [n["Medium 25"], "Already seen"], [n.Verliehen, "On loan according to the records"], [n.Verloren, "Already lost"],
    [n.Ausgesondert, "Retired"], [n.Draussen, "Not part of this stocktake"], ["99/99", "Unknown number"]]) {
    await ui().locator(".latest-outcome .outcome").evaluate(element => { element.dataset.old = "1"; }).catch(() => {});
    await scan(entry, text);
    assert.equal(await ui().locator(".latest-outcome .outcome[data-old]").count(), 0, text);
  }
  // A number that several copies match only without case and spaces is named for all and recorded for none.
  await renumber(ids["Medium 26"], "Ab1");
  await renumber(ids["Medium 27"], "aB1");
  const seenBefore = scans().length;
  await scan("ab1", "Number matches several copies");
  assert.match(await latest(), /Medium 26 · Ab1.*Medium 27 · aB1/);
  assert.equal(scans().length, seenBefore);
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
}

/** A number of one's own, as an import can give. */
const renumber = (id, number) => {
  const db = new DatabaseSync(path);
  try { db.prepare("UPDATE parity_catalog_items SET catalog_id=? WHERE id=?").run(number, id); } finally { db.close(); }
};

/** Typed input reaches the field after the focus went elsewhere, by pointer or keyboard, and presses no button. */
async function focusKept() {
  await open();
  await add(Array.from({ length: 6 }, (_, index) => ({ title: `Medium ${index + 1}` })));
  const n = await numbers();
  await nav("Inventur");
  await button("Inventur starten").click();
  await field().waitFor();

  // Pointer clicks on buttons, on text and on empty space.
  for (const target of [page.getByRole("button", { name: "Dunkles Design" }), ui().locator("h2").first(), ui().locator(".stocktake-progress"), page.locator(".topbar")]) {
    await target.click();
    assert.ok(await atField(), "after a click");
  }
  // Declining the cancel question leaves the field focused.
  await button("Inventur abbrechen").click();
  await answer(false);
  await page.waitForFunction(() => document.activeElement?.closest(".scan-form"));
  // A code cut off by a question leaves nothing behind for the next one to join.
  await page.keyboard.type("9/");
  await button("Inventur abbrechen").click();
  assert.equal(await field().inputValue(), "", "cleared when the question opens");
  await answer(false);
  await page.waitForFunction(() => document.activeElement?.closest(".scan-form"));

  // By keyboard the focus can be on a button; what is typed then goes to the field, not to the button.
  await button("Inventur abbrechen").focus();
  await scan(n["Medium 1"], "Medium 1");
  await sidebar().getByRole("button", { name: "Berichte", exact: true }).focus();
  await scan(n["Medium 2"], "Medium 2");
  await page.locator("a.skip").focus();
  await scan(n["Medium 3"], "Medium 3");
  await page.evaluate(() => document.activeElement.blur());
  await scan(n["Medium 4"], "Medium 4");
  // Also a code that begins with a space.
  await button("Inventur abbrechen").focus();
  await scan(" " + n["Medium 4"], "Schon gesehen");
  assert.equal(await question().count(), 0, "no button was pressed");
  // Half an entry typed, a click elsewhere, the rest: one entry.
  await page.keyboard.type(n["Medium 5"].slice(0, 1));
  await ui().locator("h2").first().click();
  await scan(n["Medium 5"].slice(1), "Medium 5");
  // Pasted, as some programs that type for a scanner do.
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), n["Medium 6"]);
  await button("Inventur abbrechen").focus();
  await page.keyboard.press("Control+v");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector(".latest-outcome").textContent.includes("Medium 6"));
  assert.equal(await question().count(), 0);
  assert.equal(scans().length, 6);
}

/**
 * Keys as a keyboard sends them, through Chromium's input handling: a key down, the character and a key up for each.
 * A line feed is Ctrl+Enter, which is what Windows makes of it for programs that type a text.
 */
const type = async text => {
  await app.evaluate(({ BrowserWindow }, text) => {
    const contents = BrowserWindow.getAllWindows()[0].webContents;
    for (const character of text) {
      const key = character === "\r" || character === "\n" ? "Enter" : character === "\t" ? "Tab" : character === " " ? "Space" : character;
      const modifiers = character === "\n" ? ["control"] : [];
      contents.sendInputEvent({ type: "keyDown", keyCode: key, modifiers });
      if (key !== "Tab") contents.sendInputEvent({ type: "char", keyCode: character === "\n" ? "\r" : character, modifiers });
      contents.sendInputEvent({ type: "keyUp", keyCode: key, modifiers });
    }
  }, text);
  // The events are handled once the window has answered and painted twice.
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100)))));
};
/** What a scanner can send: codes with spaces, access letters of the buttons, Enter, CR+LF, Tab, and any after any. */
const scanned = ["MB 7\r", " A1\r", "MB-7\r\n", "ivbzdkm\r", "IVBZDKM \r", "S1\t", "MB 7\r", " \r", "\r\r", "\n", "S2\t\t MB 7\r\n"];

/** No scanned input presses a control or confirms a question; the keyboard reaches every one with Tab and Alt+Enter. */
async function scannedNeverActs() {
  await open();
  await add([{ title: "Eins" }, { title: "Zwei" }]);
  await nav("Inventur");
  await button("Inventur starten").click();
  await field().waitFor();
  await scan("99/99", "99/99");
  const before = records();
  const untouched = async label => {
    assert.deepEqual(records(), before, label);
    assert.equal(runs(), 1, label);
    assert.equal(await ui().locator(".stocktake-head").count(), 1, `still on the stocktake: ${label}`);
  };

  // With the question open, asked anew whenever a code declined it.
  async function against(open, label) {
    // Nor is anything of a code recorded, so that no part of one counts as another number.
    const taken = () => sql(db => ["stocktake_items", "stocktake_entries"].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()));
    const entered = taken();
    for (const keys of scanned) {
      if (!(await question().count())) { await open(); await asked(); }
      await type(keys);
      assert.ok(await question().count() <= 1, `one question at most: ${label} ${JSON.stringify(keys)}`);
      await untouched(`${label} ${JSON.stringify(keys)}`);
      assert.deepEqual(taken(), entered, `recorded from ${JSON.stringify(keys)}`);
    }
    // Two codes one right after the other, the first with a Tab: the focus is then on the confirming button.
    if (await question().count()) { await page.keyboard.press("Escape"); await question().waitFor({ state: "detached" }); }
    await open();
    await asked();
    await type("\t");
    assert.equal(await question().locator("button.secondary").evaluate(button => button === document.activeElement), true, "Tab reaches the other button");
    await type("MB 7\rMB 7\r\n \n");
    assert.equal(await question().count(), 1, "where a code can only be ignored");
    await untouched(label);
    await page.keyboard.press("Escape");
    await question().waitFor({ state: "detached" });
  }
  await against(() => button("Inventur abbrechen").click(), "cancel");

  // Default and cancel: Enter and Escape decline, Space does nothing.
  await button("Inventur abbrechen").click();
  await asked();
  await page.keyboard.press("Space");
  assert.equal(await question().count(), 1, "Space");
  await page.keyboard.press("Escape");
  await question().waitFor({ state: "detached" });
  for (const key of ["Enter", "Escape"]) {
    await button("Inventur abbrechen").click();
    await asked();

    assert.match(await focused(), />Inventur behalten</);
    await page.keyboard.press(key);
    await question().waitFor({ state: "detached" });
    await untouched(key);
  }
  // The confirming button takes neither Enter nor Space, nor with Ctrl or Shift.
  await button("Inventur abbrechen").click();
  await asked();
  await question().locator("button.secondary").focus();
  for (const key of ["Enter", "Space", "Control+Enter", "Shift+Enter", "Control+Space"]) await page.keyboard.press(key);
  assert.equal(await question().count(), 1);
  await untouched("keys on the confirming button");
  // Ctrl+F does not leave with the question open.
  await page.keyboard.press("Control+f");
  assert.equal(await question().count(), 1);
  // Closing the window meanwhile does no harm.
  await close();
  await launch();
  await nav("Inventur");
  await field().waitFor();
  await untouched("closed with the question open");

  // Every control, focused as after Tab or a click: nothing a code holds acts on it.
  async function inert(control, label, state) {
    const was = await state();
    for (const keys of [" \r", "MB 7\r\n", "\n", " A1\r"]) {
      await control.focus();
      await type(keys);
      assert.equal(await question().count(), 0, label);
      assert.deepEqual(await state(), was, `${label} ${JSON.stringify(keys)}`);
      await untouched(label);
    }
  }
  const view = () => ui().locator('.parity-tabs button[aria-pressed="true"]').innerText();
  const entries = () => ui().locator(".open-entries tbody tr").count();
  // In the scan view the code goes to the field instead: only the controls must stay as they are.
  for (const [label, control] of [["sidebar", sidebar().getByRole("button", { name: "Berichte", exact: true })], ["theme", page.locator("button.theme").first()],
    ["tab", tab("Ausgeliehen")], ["finish", button("Abschließen")], ["cancel", button("Inventur abbrechen")]]) {
    await inert(control, label, async () => [await view(), await page.locator(".app").getAttribute("data-theme"), await ui().locator(".parity-tabs").count()]);
  }
  await inert(ui().locator(".open-entries button").first(), "remove", async () => (await entries()) > 0);
  await inert(ui().locator(".open-entries button").first(), "remove", view);
  assert.ok((await kept()).some(([entry]) => entry === "99/99"), "nothing was removed");

  await show("Noch nicht gesehen");
  for (const [label, control] of [["sidebar", sidebar().getByRole("button", { name: "Berichte", exact: true })], ["tab", tab("Erfassen")], ["finish", button("Abschließen")],
    ["cancel", button("Inventur abbrechen")], ["sort", ui().getByRole("combobox")]]) {
    await inert(control, `list: ${label}`, view);
  }

  // By keyboard: Alt+Enter presses, ticks and confirms.
  await tab("Erfassen").focus();
  await page.keyboard.press("Alt+Enter");
  await field().waitFor();
  await button("Abschließen").focus();
  await page.keyboard.press("Alt+Enter");
  await ui().getByRole("heading", { name: "Inventur abschließen" }).waitFor();
  const ticked = () => ui().getByRole("checkbox", { checked: true }).count();
  // Held, it acts once: the three repeats would untick the box again.
  await box("Eins").focus();
  await page.keyboard.down("Alt");
  for (let repeat = 0; repeat < 4; repeat++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.keyboard.up("Alt");
  assert.equal(await ticked(), 1);
  for (const [label, control] of [["checkbox", box("Zwei")], ["ticked checkbox", box("Eins")], ["select all", button("Alle auswählen")], ["back", button("Zurück")], ["finish", button("Inventur abschließen")], ["sidebar", sidebar().getByRole("button", { name: "Berichte", exact: true })]]) {
    await inert(control, `finishing: ${label}`, async () => [await ticked(), await ui().locator("#stocktake-finish").count()]);
  }
  await button("Alle auswählen").focus();
  await page.keyboard.press("Alt+Enter");
  assert.equal(await ticked(), 2);
  const openQuestion = async () => { await button("Inventur abschließen").click(); };
  await against(openQuestion, "finish");
  assert.equal(await ticked(), 2);
  await button("Inventur abschließen").focus();
  await page.keyboard.press("Alt+Enter");
  await asked();

  assert.match(await focused(), />Zurück zur Auswahl</);
  assert.deepEqual(await question().getByRole("button").allInnerTexts(), ["2 als verloren markieren und abschließen", "Zurück zur Auswahl"]);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Alt+Enter");
  await button("Inventur starten").waitFor();
  assert.equal((await overview()).finished[0].result.marked, 2);
  // In English the buttons name the step too.
  await page.getByRole("button", { name: "English", exact: true }).click();
  await button("Start stocktake").click();
  await button("Cancel stocktake").click();
  await question().waitFor();
  assert.deepEqual(await question().getByRole("button").allInnerTexts(), ["Discard stocktake", "Keep stocktake"]);
  // Asked for one stocktake, confirmed after another took its place.
  await page.evaluate(async () => {
    const { running } = await window.library.stocktake.overview();
    await window.library.stocktake.cancel(running.id);
    await window.library.stocktake.start({ kind: "all", value: "" });
  });
  const current = (await overview()).running.id;
  await answer(true);
  await ui().getByRole("alert").filter({ hasText: "Nothing was changed" }).waitFor();
  assert.equal((await overview()).running.id, current);
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
}

/** 200 entries without pause, as single characters and in bursts, each recorded once with its outcome. */
async function rapid() {
  await open();
  const titles = Array.from({ length: 150 }, (_, index) => `Schnell ${index + 1}`);
  await add(titles.map(title => ({ title })));
  const n = await numbers();
  await nav("Inventur");
  await button("Inventur starten").click();
  await field().waitFor();
  // What the library answered to each entry, taken in the main process beneath the interface.
  await app.evaluate(({ ipcMain }) => {
    const channel = "stocktake:scan", original = ipcMain._invokeHandlers.get(channel);
    global.answers = [];
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (event, ...args) => {
      const answer = await original(event, ...args);
      global.answers.push({ entry: args[1], outcome: answer.outcome, numbers: answer.copies.map(copy => copy.number) });
      return answer;
    });
  });
  // 150 copies, 30 of them twice, and 20 unknown numbers: 200 entries.
  const entries = [...titles.map(title => [n[title], "seen"]), ...titles.slice(0, 30).map(title => [n[title], "alreadySeen"]), ...Array.from({ length: 20 }, (_, index) => [`U-${index}`, "unknown"])];
  // Half of them key by key without any delay, then in bursts of ten entries sent as fast as the window takes them.
  for (const [entry] of entries.slice(0, 100)) { await page.keyboard.type(entry); await page.keyboard.press("Enter"); }
  for (let start = 100; start < entries.length; start += 10) {
    await app.evaluate(({ BrowserWindow }, texts) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      for (const text of texts) {
        for (const character of text) contents.sendInputEvent({ type: "char", keyCode: character });
        for (const type of ["keyDown", "char", "keyUp"]) contents.sendInputEvent({ type, keyCode: type === "char" ? "\r" : "Enter" });
      }
    }, entries.slice(start, start + 10).map(([entry]) => entry));
  }
  let answers = [];
  for (const end = Date.now() + 60000; answers.length < entries.length && Date.now() < end;) answers = await app.evaluate(() => global.answers);
  assert.deepEqual(answers, entries.map(([entry, outcome]) => ({ entry, outcome, numbers: outcome === "unknown" ? [] : [entry] })), "every entry arrived once, as typed, in order, with its outcome");
  // The screen ends with the last twenty, the latest first.
  await page.waitForFunction(() => document.querySelector(".latest-outcome").textContent.includes("U-19"));
  assert.deepEqual([await latest(), ...await earlier()], Array.from({ length: 20 }, (_, index) => `Unbekannte Nummer U-${19 - index}`));
  assert.equal(scans().length, 150);
  assert.equal(await progress(), "150 von 150 gesehen");
  assert.ok(await atField());
  assert.equal(await field().inputValue(), "");
}

/** Puts a stand-in before a main-process call, which gets the arguments and the real handler. */
const standIn = (channel, body) => app.evaluate(({ ipcMain }, [channel, body]) => {
  global.originals ??= new Map();
  if (!global.originals.has(channel)) global.originals.set(channel, ipcMain._invokeHandlers.get(channel));
  const original = global.originals.get(channel);
  ipcMain.removeHandler(channel);
  const stand = body && new Function("original", "event", "args", body);
  ipcMain.handle(channel, stand ? (event, ...args) => stand(original, event, args) : original);
}, [channel, body]);

/** Failing and slow calls, a stocktake replaced beneath the screen, and held keys change nothing unreviewed. */
async function failures() {
  await open();
  await add([{ title: "Eins" }, { title: "Zwei" }]);
  const n = await numbers();
  await nav("Inventur");
  await button("Inventur starten").click();
  await field().waitFor();
  const before = records();

  await standIn("stocktake:scan", "throw new Error('ERR_UNEXPECTED');");
  await scan(n.Eins, "Nicht erfasst");
  assert.match(await latest(), new RegExp(`noch einmal eingeben.*${n.Eins}`), "the entry is named for another try");
  await ui().getByRole("alert").waitFor();
  assert.equal(scans().length, 0);
  await standIn("stocktake:scan", null);
  await scan(n.Eins, "Gesehen");
  assert.equal(scans().length, 1);
  // The message goes with the next entry that works; the failed one stays listed, also beyond the last twenty.
  assert.equal(await ui().getByRole("alert").count(), 0);
  for (let index = 0; index < 22; index++) await scan(n.Zwei, "Zwei");
  assert.match((await earlier()).at(-1), /^Nicht erfasst/);
  assert.equal((await earlier()).length, 20, "nineteen of the last entries and the failed one");
  await page.evaluate(async () => {
    const { running } = await window.library.stocktake.overview();
    await window.library.stocktake.cancel(running.id);
    await window.library.stocktake.start({ kind: "all", value: "" });
  });
  await nav("Katalog");
  await nav("Inventur");
  await field().waitFor();

  // Replaced beneath the screen: the entry for the earlier one is refused and the current one is shown.
  await page.evaluate(async () => {
    const { running } = await window.library.stocktake.overview();
    await window.library.stocktake.cancel(running.id);
    await window.library.stocktake.start({ kind: "all", value: "" });
  });
  await page.keyboard.type(`${n.Zwei}\n`);
  await ui().getByRole("alert").filter({ hasText: "Nichts wurde geändert" }).waitFor();
  await page.waitForFunction(() => document.querySelector(".stocktake-progress strong").textContent === "0 von 2 gesehen");
  assert.equal(scans().length, 0);
  assert.ok(await atField());

  // A held Alt+Enter asks once.
  await button("Inventur abbrechen").focus();
  await page.keyboard.down("Alt");
  for (let repeat = 0; repeat < 5; repeat++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.keyboard.up("Alt");
  assert.equal(await question().count(), 1);
  await answer(false);
  assert.deepEqual(records(), before);
  await button("Abschließen").click();
  await button("Alle auswählen").click();

  // A slow finish cannot be asked for twice.
  await standIn("stocktake:finish", "return new Promise(done => setTimeout(done, 1500)).then(() => original(event, ...args));");
  await button("Inventur abschließen").click();
  await answer(true);
  assert.ok(await button("Inventur abschließen").isDisabled(), "disabled while the call runs");
  await button("Inventur starten").waitFor();
  assert.equal((await overview()).finished[0].result.marked, 2);
  await standIn("stocktake:finish", null);
}

const kept = () => ui().locator(".open-entries tbody tr").evaluateAll(rows => rows.map(row => [row.cells[0].textContent, row.cells[1].textContent]));
const removeButton = entry => ui().getByRole("button", { name: `Eingabe ${entry} entfernen`, exact: true });
const rowsLeft = count => page.waitForFunction(count => document.querySelectorAll(".open-entries tbody tr").length === count, count);

/** Unknown and ambiguous entries stay until the stocktake ends or staff remove them. */
async function keptEntries() {
  await open();
  const ids = await add([{ title: "Eins" }, { title: "Zwei" }, { title: "Drei" }, { title: "Vier" }]);
  await renumber(ids.Zwei, "Ab1");
  await renumber(ids.Drei, "aB1");
  const n = await numbers();
  await nav("Inventur");
  await button("Inventur starten").click();
  await field().waitFor();
  await scan("N-1", "Unbekannte Nummer");
  await scan("ab1", "Nummer passt zu mehreren Medien");
  await scan(" X 9", "Unbekannte Nummer");
  await scan("N-1", "Unbekannte Nummer");
  for (let index = 0; index < 21; index++) await scan(n.Eins, "Eins");
  assert.ok(!(await earlier()).some(text => text.includes("N-1")), "no longer among the last outcomes");
  const several = "Nummer passt zu mehreren Medien: Zwei · Ab1, Drei · aB1";
  const expected = [["N-1", "Unbekannte Nummer"], [" X 9", "Unbekannte Nummer"], ["ab1", several]];
  assert.deepEqual(await kept(), expected, "once each, the latest first, as typed");
  assert.equal(await ui().getByText("Keine Hinweise.").count(), 0);

  await nav("Katalog");
  await close();
  await launch();
  await nav("Inventur");
  await field().waitFor();
  assert.deepEqual(await kept(), expected, "after leaving the tool and a restart");
  await button("Abschließen").click();
  await ui().getByText("3 unbekannte oder mehrdeutige Eingaben sind noch offen.", { exact: true }).waitFor();
  await button("Zurück").click();

  // Catalogued meanwhile: the entry says so, and nothing counts as seen until it is entered again.
  await renumber(ids.Vier, "N-1");
  await show("Noch nicht gesehen");
  await show("Erfassen");
  assert.deepEqual((await kept())[0], ["N-1", "Passt jetzt zu Vier · N-1. Bitte noch einmal scannen."]);
  assert.equal(await progress(), "1 von 4 gesehen");
  await scan("N-1", "Gesehen");
  await rowsLeft(2);
  assert.equal(await progress(), "2 von 4 gesehen");
  await page.getByRole("button", { name: "English", exact: true }).click();
  assert.deepEqual(await kept(), [[" X 9", "Unknown number"], ["ab1", "Number matches several copies: Zwei · Ab1, Drei · aB1"]]);
  await ui().getByRole("button", { name: "Remove entry ab1", exact: true }).waitFor();
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();

  // With a remove button focused, a code is entered, also one beginning with a space, and removes nothing.
  const before = records();
  await removeButton("ab1").focus();
  await scan(" Y 1", "Unbekannte Nummer");
  await removeButton("ab1").focus();
  await scan("Y2", "Unbekannte Nummer");
  assert.deepEqual((await kept()).map(([entry]) => entry), ["Y2", " Y 1", " X 9", "ab1"]);
  // Removed by keyboard; the focus returns to the field.
  await removeButton(" Y 1").focus();
  await page.keyboard.press("Alt+Enter");
  await rowsLeft(3);
  assert.ok(await atField());
  // A double click and a held Enter remove one entry only.
  await removeButton("Y2").dblclick();
  await rowsLeft(2);
  await removeButton("ab1").focus();
  await page.keyboard.down("Alt");
  for (let repeat = 0; repeat < 5; repeat++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.keyboard.up("Alt");
  await rowsLeft(1);
  assert.deepEqual((await kept()).map(([entry]) => entry), [" X 9"]);
  assert.ok(await atField());
  assert.deepEqual(records(), before);

  await scan("z".repeat(3000), "Unbekannte Nummer");
  assert.equal((await kept())[0][0], "z".repeat(200) + "…");
  await removeButton("z".repeat(200) + "…").click();
  await rowsLeft(1);

  // Replaced beneath the screen: the removal is refused and the current stocktake is shown.
  await page.evaluate(async () => {
    const { running } = await window.library.stocktake.overview();
    await window.library.stocktake.cancel(running.id);
    await window.library.stocktake.start({ kind: "all", value: "" });
    const next = (await window.library.stocktake.overview()).running;
    await window.library.stocktake.scan(next.id, " X 9");
  });
  await removeButton(" X 9").click();
  await ui().getByRole("alert").filter({ hasText: "Nichts wurde geändert" }).waitFor();
  assert.equal((await overview()).running.openEntries.length, 1);

  await button("Abschließen").click();
  await ui().getByText("1 unbekannte oder mehrdeutige Eingabe ist noch offen.", { exact: true }).waitFor();
  await button("Inventur abschließen").click();
  await answer(true);
  await button("Inventur starten").waitFor();
  assert.equal(sql(db => db.prepare("SELECT COUNT(*) AS n FROM stocktake_entries").get().n), 0);
}

const tab = name => ui().locator(".parity-tabs").getByRole("button", { name, exact: true });
/** Opens a view and waits until it is shown: a list is read first. */
async function show(name) {
  await tab(name).click();
  await ui().locator(`.parity-tabs button[aria-pressed="true"]`).getByText(name, { exact: true }).waitFor();
}
const column = async index => ui().locator(".stocktake-table tbody tr td:nth-child(" + index + ")").allInnerTexts();
/** The titles of the listed copies; the first column, or the one after the checkboxes. */
const listed = async () => ui().locator(".stocktake-table tbody td > strong").allInnerTexts();

/** The two lists: their order, borrower and due date, and how they follow lending. */
async function lists() {
  await open();
  const shelf = (title, location = "", call_number = "") => ({ title, location, call_number });
  const ids = await add([
    shelf("Ohne alles"), shelf("Nur Signatur", "", "Aa 1"), shelf("Keller ohne", "Keller"), shelf("Keller B", "Keller", "Bb 1"), shelf("Keller A", "keller ", "Aa 2"),
    shelf("Dach Z", "Dach", "Zz 1"), shelf("Dach gleich zwei", "Dach", "Cc 1"), shelf("Dach gleich eins", "Dach", "Cc 1"), shelf("Spät", "Keller"), shelf("Früh", "Keller")
  ]);
  // Numbers of the form number/year go by year first, whatever their text says.
  renumber(ids["Dach gleich zwei"], "902/29");
  renumber(ids["Dach gleich eins"], "9010/28");
  await lend([ids["Spät"], ids["Früh"]]);
  {
    const db = new DatabaseSync(path);
    try {
      db.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id=?").run("2030-09-02T10:00:00.000Z", ids["Spät"]);
      db.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id=?").run("2030-07-01T10:00:00.000Z", ids["Früh"]);
    } finally { db.close(); }
  }
  await nav("Inventur");
  await button("Inventur starten").click();
  await field().waitFor();
  const n = await numbers();
  for (const title of ["Ohne alles", "Nur Signatur"]) await scan(n[title], title);
  assert.equal(await progress(), "2 von 10 gesehen");
  assert.match(await ui().locator(".stocktake-progress").innerText(), /2 von 10 gesehen\s*2 ausgeliehen\s*6 noch nicht gesehen/);

  await show("Noch nicht gesehen");
  assert.deepEqual(await listed(), ["Dach gleich eins", "Dach gleich zwei", "Dach Z", "Keller A", "Keller B", "Keller ohne"]);
  assert.deepEqual(await ui().locator(".stocktake-table th").allInnerTexts(), ["MEDIUM", "STANDORT", "SIGNATUR", "STATUS"]);
  assert.equal((await column(4))[0], "Verfügbar");
  await ui().getByRole("combobox").selectOption("callNumber");
  assert.deepEqual(await listed(), ["Keller A", "Keller B", "Dach gleich eins", "Dach gleich zwei", "Dach Z", "Keller ohne"]);

  await show("Ausgeliehen");
  assert.deepEqual(await listed(), ["Früh", "Spät"]);
  assert.deepEqual(await column(2), ["Fiktiv Person", "Fiktiv Person"]);
  assert.deepEqual(await column(3), ["2030-07-01", "2030-09-02"]);

  // Returned in Loans: gone from the list on coming back.
  await nav("Ausleihe");
  await page.getByRole("button", { name: "Rückgabe: Früh" }).click();
  await nav("Inventur");
  await show("Ausgeliehen");
  assert.deepEqual(await listed(), ["Spät"]);
  assert.equal(await progress(), "3 von 10 gesehen");
  // Undone from the notice, with the list on screen.
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".stocktake-table tbody tr").length === 2);
  assert.equal(await progress(), "2 von 10 gesehen");
}

const box = title => ui().getByRole("checkbox", { name: new RegExp(`^${title} \\(.*auswählen$`) });
const finishNow = () => button("Inventur abschließen").click();

/** Finishing: nothing chosen at first, confirmation with the number, all or nothing, and the kept result. */
async function finishing() {
  await open();
  const ids = await add([
    { title: "Erstes", location: "Keller", author: "Autor A", call_number: "Aa 1" }, { title: "Zweites", location: "Keller" }, { title: "Drittes", location: "Keller" },
    { title: "Später verloren", location: "Keller" }, { title: "Verliehen", location: "Keller" }, { title: "Gesehen", location: "Keller" }
  ]);
  await lend([ids.Verliehen]);
  await nav("Inventur");
  await ui().getByLabel("Umfang").selectOption("location");
  await button("Inventur starten").click();
  await field().waitFor();
  const n = await numbers();
  await scan(n.Gesehen, "Gesehen");
  await page.evaluate(id => window.library.parity.listCatalog().then(all => window.library.parity.saveCatalog({ ...all.find(entry => entry.id === id), status: "lost" })), ids["Später verloren"]);
  const before = records(), statusOf = () => Object.fromEntries(sql(db => db.prepare("SELECT title, status FROM parity_catalog_items").all()).map(row => [row.title, row.status]));

  await button("Abschließen").click();
  await ui().getByRole("heading", { name: "Inventur abschließen" }).waitFor();
  assert.match(await focused(), /^<h2/, "the view starts at its heading");
  assert.equal(await ui().getByRole("checkbox", { checked: true }).count(), 0, "nothing is chosen at first");
  assert.deepEqual((await listed()).sort(), ["Drittes", "Erstes", "Später verloren", "Zweites"], "copies on loan are not offered");
  assert.ok(await box("Später verloren").isDisabled(), "a copy lost since the start cannot be chosen");
  assert.match(await ui().locator("tr", { hasText: "Später verloren" }).innerText(), /Bereits als verloren geführt/);

  // Ctrl+F asks before dropping a selection; Back returns to the button.
  await box("Erstes").check();
  await page.keyboard.press("Control+f");
  await page.getByRole("button", { name: "Weiter bearbeiten" }).click();
  assert.ok(await box("Erstes").isChecked(), "the selection stays");
  await button("Zurück").click();
  assert.ok(await atField(), "back to the scan view, and to its field");
  await show("Noch nicht gesehen");
  await button("Abschließen").click();
  await button("Zurück").click();
  assert.match(await focused(), />Abschließen</, "back to a list, and to the button that was left");
  await button("Abschließen").click();
  assert.equal(await ui().getByRole("checkbox", { checked: true }).count(), 0, "a new look starts with nothing chosen");
  await ui().getByRole("button", { name: "Alle auswählen" }).click();
  assert.equal(await ui().getByRole("checkbox", { checked: true }).count(), 3);
  await box("Drittes").focus();
  await page.keyboard.press("Alt+Enter");
  assert.equal(await ui().getByRole("checkbox", { checked: true }).count(), 2);

  // Declined: nothing changes and the stocktake keeps running. A double click asks once and confirms nothing.
  await button("Inventur abschließen").dblclick();
  assert.equal(await question().count(), 1);
  assert.match(await answer(false), /2 Medien werden als verloren markiert\./);
  assert.deepEqual(records(), before);
  assert.ok((await overview()).running);
  assert.equal(await ui().getByRole("checkbox", { checked: true }).count(), 2);

  // A chosen copy lent meanwhile, unknown to the screen: nothing is marked and the list is shown as it is now.
  await lend([ids.Erstes]);
  const lent = records();
  await finishNow();
  await answer(true);
  await ui().getByRole("alert").waitFor();
  assert.match(await ui().getByRole("alert").innerText(), /^Nichts wurde geändert/);
  assert.deepEqual(records(), lent);
  assert.ok((await overview()).running);
  await page.waitForFunction(() => document.querySelectorAll(".stocktake-table tbody tr").length === 3);
  assert.equal(await ui().getByRole("checkbox", { checked: true }).count(), 1);

  await finishNow();
  assert.match(await answer(true), /1 Medium wird als verloren markiert\./);
  await button("Inventur starten").waitFor();
  assert.deepEqual(statusOf(), { Erstes: "borrowed", Zweites: "lost", Drittes: "available", "Später verloren": "lost", Verliehen: "borrowed", Gesehen: "available" });
  await ui().getByText("Inventur abgeschlossen.", { exact: true }).waitFor();

  // The finished stocktake and its missing list, unchanged by later edits.
  const row = ui().locator(".stocktake-table tbody tr");
  assert.equal(await row.count(), 1);
  assert.match((await row.innerText()).replace(/\s+/g, " "), /^Standort: Keller Begonnen: \S+ Beendet: \S+ Erwartet: 6 Gesehen: 2 Ausgeliehen: 1 Fehlend: 3 Als verloren markiert: 1 Ansehen$/);
  await page.evaluate(id => window.library.parity.listCatalog().then(all => window.library.parity.saveCatalog({ ...all.find(entry => entry.id === id), title: "Umbenannt", status: "available" })), ids.Zweites);
  await page.evaluate(id => window.library.parity.deleteCatalog(id), ids.Drittes);
  await nav("Katalog");
  await nav("Inventur");
  const view = ui().getByRole("button", { name: /^Inventur vom .* ansehen$/ });
  await view.press("Enter");
  await ui().getByRole("heading", { name: /^Inventur vom \d{4}-\d\d-\d\d$/ }).waitFor();
  assert.match(await focused(), /^<h2/);
  await read();
  assert.deepEqual(await listed(), ["Zweites", "Drittes", "Später verloren"], "as they were, by inventory number");
  assert.deepEqual((await column(4)).map(text => text.trim()), ["Als verloren markiert", "", "Bereits als verloren geführt"]);
  assert.doesNotMatch(await ui().innerText(), /Fiktiv|Person/, "no borrower is kept");
  await button("Zurück").click();
  assert.match(await focused(), /ansehen/, "back on its row");

  // Finishing without a choice.
  await button("Inventur starten").click();
  await field().waitFor();
  await button("Abschließen").click();
  const unchanged = records();
  await finishNow();
  assert.match(await answer(true), /Kein Medium wird als verloren markiert\.[\s\S]*Abschließen ohne Markieren/);
  await button("Inventur starten").waitFor();
  assert.deepEqual(records(), unchanged);
  assert.equal(await ui().locator(".stocktake-table tbody tr").count(), 2);
}

const words = {
  de: { nav: "Inventur", other: "English", scope: "Gesamter Bestand", start: "Inventur starten", cancel: "Inventur abbrechen", finish: "Abschließen", finishNow: "Inventur abschließen", back: "Zurück", all: "Alle auswählen", tabs: ["Erfassen", "Noch nicht gesehen", "Ausgeliehen"], view: /^Inventur vom .* ansehen$/, dark: "Dunkles Design", light: "Helles Design", sort: "Sortierung" },
  en: { nav: "Stocktake", other: "Deutsch", start: "Start stocktake", cancel: "Cancel stocktake", finish: "Finish", finishNow: "Finish stocktake", back: "Back", all: "Select all", tabs: ["Scan", "Not yet seen", "On loan"], view: /^View the stocktake of/, dark: "Dark theme", light: "Light theme", sort: "Sort by" }
};

/** What is wrong with the view on screen: sideways scrolling, clipped text and controls that another element covers. */
const faults = () => page.evaluate(() => {
  const found = [], name = element => element.outerHTML.slice(0, 90);
  const main = document.querySelector("#main");
  if (main.scrollWidth > main.clientWidth + 1) found.push(`the view scrolls sideways: ${main.scrollWidth} > ${main.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) found.push("the window scrolls sideways");
  for (const table of document.querySelectorAll(".stocktake-table")) if (table.scrollWidth > table.clientWidth + 1) found.push(`a table scrolls sideways: ${table.scrollWidth} > ${table.clientWidth}`);
  for (const element of document.querySelectorAll(".parity *:not(.sr-only)")) {
    if (element.matches("input, select, option, svg, svg *")) continue;
    if (getComputedStyle(element).overflowX === "hidden" && element.scrollWidth > element.clientWidth + 1) found.push(`clipped: ${name(element)}`);
  }
  // A word of ordinary length stays on one line: "Verfügbar" or an inventory number is not read in two halves.
  const range = document.createRange(), texts = document.createTreeWalker(document.querySelector(".parity"), NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    if (node.parentElement.closest(".sr-only, option")) continue;
    for (const word of node.textContent.matchAll(/(?<!\S)\S{2,20}(?!\S)/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      if (new Set([...range.getClientRects()].filter(box => box.width > 0).map(box => Math.round(box.top))).size > 1) found.push(`broken word: ${word[0]}`);
    }
  }
  const top = main.scrollTop;
  for (const element of document.querySelectorAll(".parity button, .parity input, .parity select, .sidebar button")) {
    element.scrollIntoView({ block: "center", inline: "nearest" });
    const box = element.getBoundingClientRect();
    if (box.left < 0 || box.right > innerWidth + 0.5 || box.top < 0 || box.bottom > innerHeight + 0.5) found.push(`outside the window: ${name(element)}`);
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (!element.contains(hit)) found.push(`covered: ${name(element)} by ${hit && name(hit)}`);
  }
  main.scrollTop = top;
  return found;
});

/** Short values, which leave the columns to their headings and so squeeze the last one. */
async function narrow() {
  await open();
  const ids = await add([
    { title: "Sterne", author: "Test", location: "Regal 3", call_number: "Sig Fik" }, { title: "Haus am Meer", author: "Lukas Sommer" },
    { title: "Wolken", author: "Test", status: "damaged" }, { title: "Weg", author: "Test" }, { title: "Eine fiktive Neuerwerbung mit einem Titel mittlerer Länge", author: "Test" }
  ]);
  await renumber(ids.Weg, "MB-00119");
  const report = [];
  for (const language of ["de", "en"]) {
    const w = words[language];
    await page.setViewportSize({ width: 1366, height: 688 });
    if (await page.locator("html").getAttribute("lang") !== language) await page.locator("button.theme").nth(1).click();
    for (const width of [1050, 900, 701]) {
      await page.setViewportSize({ width, height: 688 });
      const check = async view => { for (const fault of await faults()) report.push(`${language} ${width} ${view}: ${fault}`); };
      await nav(w.nav);
      await button(w.start).click();
      await field().waitFor();
      await scan("99/99", "99/99");
      await check("scan");
      for (const name of w.tabs.slice(1)) { await show(name); await check(name); }
      await button(w.finish).click();
      await check("finishing");
      await button(w.finishNow).click();
      await answer(true);
      await button(w.start).waitFor();
      await check("finished stocktakes");
      await ui().getByRole("button", { name: w.view }).first().click();
      await ui().getByRole("heading", { level: 2 }).nth(1).waitFor();
      await read();
      await check("result");
      await button(w.back).click();
    }
  }
  assert.deepEqual(report, []);
  await page.locator("button.theme").nth(1).click();
}

/** Every view with long values and long lists, in both languages and themes, at each width, worked by pointer. */
async function layout() {
  await open();
  const long = (word, length) => `${word} `.repeat(Math.ceil(length / (word.length + 1))).slice(0, length).trim();
  const unbroken = (letter, length) => letter.repeat(length);
  const ids = await add([
    { title: long("Ein sehr langer Titel", 500), author: long("Autorin Beispielname", 255), location: long("Regal im hinteren Lesesaal", 100), genre: long("Kategorie", 100), call_number: long("Sig", 50) },
    { title: unbroken("W", 200), author: unbroken("A", 100), location: unbroken("S", 100), call_number: unbroken("C", 50) },
    { title: "Ausgeliehenes Medium mit einem langen Titel", location: "Keller" },
    ...Array.from({ length: 40 }, (_, index) => ({ title: `Fiktiver Band ${index + 1}`, author: "Fiktive Autorin", location: `Regal ${index % 4 + 1}`, call_number: `Fik ${index}` }))
  ]);
  await renumber(ids[unbroken("W", 200)], unbroken("9", 20));
  await page.evaluate(async name => window.library.parity.savePatron({ first_name: name, last_name: name, email: "", phone: "", address: "", birthdate: "", status: "active" }), unbroken("N", 100));
  await lend([ids["Ausgeliehenes Medium mit einem langen Titel"]]);
  const report = [];
  let shots = 0;
  for (const theme of ["light", "dark"]) {
    for (const language of ["de", "en"]) {
      const w = words[language];
      await page.setViewportSize({ width: 1366, height: 688 });
      if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
      if (await page.locator("html").getAttribute("lang") !== language) await page.locator("button.theme").nth(1).click();
      for (const width of [1366, 1050, 900, 701]) {
        await page.setViewportSize({ width, height: 688 });
        const check = async view => {
          shots++;
          for (const fault of await faults()) report.push(`${language} ${theme} ${width} ${view}: ${fault}`);
        };
        await nav(w.nav);
        await check("start");
        // A scope with a long value.
        await ui().locator("select").first().selectOption("location");
        await check("start with a location");
        await ui().locator("select").first().selectOption("all");
        await button(w.start).click();
        await field().waitFor();
        for (const entry of [(await numbers())["Fiktiver Band 1"], unbroken("9", 20), unbroken("U", 300), (await numbers())["Ausgeliehenes Medium mit einem langen Titel"], (await numbers())[long("Ein sehr langer Titel", 500)]]) {
          await page.keyboard.type(entry);
          await page.keyboard.press("Enter");
        }
        await page.waitForFunction(() => document.querySelectorAll(".earlier-outcomes li").length === 4);
        await check("scan");
        for (const name of w.tabs.slice(1)) { await show(name); await check(name); }
        await show(w.tabs[0]);
        assert.ok(await atField());
        await button(w.finish).click();
        await ui().getByRole("button", { name: w.all, exact: true }).click();
        await check("finishing");
        await button(w.finishNow).click();
        // The question fits the window, its buttons included.
        await question().waitFor();
        assert.ok(await question().evaluate(box => box.getBoundingClientRect().bottom <= innerHeight && box.getBoundingClientRect().right <= innerWidth && box.scrollWidth <= box.clientWidth), `question ${language} ${width}`);
        await answer(false);
        await button(w.back).click();
        await button(w.finish).click();
        await button(w.finishNow).click();
        await answer(true);
        await button(w.start).waitFor();
        await check("finished stocktakes");
        await ui().getByRole("button", { name: w.view }).first().click();
        await ui().getByRole("heading", { level: 2 }).nth(1).waitFor();
        await read();
        await check("result");
        await button(w.back).click();
      }
    }
  }
  assert.deepEqual(report, []);
  return shots;
}

try {
  await bridge();
  console.log("Stocktake bridge: malformed, repeated and stale arguments refused without a change");
  await startAndCancel();
  console.log("Stocktake start and cancel: scope offered and matched like the filters, survives a restart, cancelled only after confirmation");
  await scanView();
  console.log("Scan view: outcomes in both languages, at most 20 kept, warnings without actions, a return and its undo reflected");
  await focusKept();
  console.log("Scan field: typed and pasted input reaches it after clicks and focus moves, without pressing buttons");
  await scannedNeverActs();
  console.log("Scanned keys: none presses a control or confirms a question; Enter and Escape decline; Alt+Enter works by keyboard");
  await rapid();
  console.log("Rapid entry: 200 entries, key by key and in bursts, each recorded once with its outcome");
  await lists();
  console.log("Lists: shelf order with empty values last and by inventory number, borrower and due date, updated after a return and its undo");
  await finishing();
  console.log("Finishing: nothing chosen at first, Ctrl+F asks, declined and stale finishes change nothing, the question names the number, results kept");
  await failures();
  console.log("Failures: a failed entry is named, a replaced stocktake refuses it, held Enter and a slow call act once");
  await keptEntries();
  console.log("Kept entries: beyond the last twenty and a restart, following the records, removed by keyboard but by no scanned code");
  await narrow();
  console.log("Narrow windows with short values: no word broken in either language");
  const views = await layout();
  console.log(`Layout: ${views} views with long values at 1366, 1050, 900 and 701 pixels, in both languages and themes, without sideways scrolling, clipping or covered controls`);
  assert.deepEqual(errors, []);
} finally {
  await close();
}
