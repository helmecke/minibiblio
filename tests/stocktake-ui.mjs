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

  page.once("dialog", dialog => { assert.match(dialog.message(), /^Inventur abbrechen\?/); void dialog.dismiss(); });
  await button("Inventur abbrechen").click();
  assert.equal(runs(), 1, "declined");
  page.once("dialog", dialog => void dialog.accept());
  await button("Inventur abbrechen").click();
  await button("Inventur starten").waitFor();
  assert.equal(runs(), 0);
  assert.deepEqual(records(), before);
}

try {
  await bridge();
  console.log("Stocktake bridge: malformed, repeated and stale arguments refused without a change");
  await startAndCancel();
  console.log("Stocktake start and cancel: scope offered and matched like the filters, survives a restart, cancelled only after confirmation");
  assert.deepEqual(errors, []);
} finally {
  await close();
}
