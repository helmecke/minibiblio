import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Selecting and editing several media in a disposable profile with fictional data. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-edit-several-"));
const path = join(directory, "MiniBiblio.sqlite");
// An existing empty library, so that the profile is not seeded with other media.
const bundled = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: bundled, bundle: true, platform: "node", format: "cjs" });
createRequire(import.meta.url)(bundled).openLibrary(path).close();

/** The one moment the renderer's clock shows, so that nothing depends on the day of the run. */
const NOW = new Date(2030, 5, 15, 12);
let app, page;
async function open() {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(NOW);
  await page.locator(".search input").waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
}

const books = () => page.evaluate(() => window.library.listBooks());
const book = async title => (await books()).find(entry => entry.title === title);
/** Every stored row, to prove that nothing was written. */
function stored() {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return ["parity_catalog_items", "parity_loans", "acq_retirements", "item_covers"].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()); }
  finally { db.close(); }
}
/** Adds copies over the bridge; `copies` holds what differs from a plain book. */
const add = copies => page.evaluate(async copies => {
  const ids = [];
  for (const copy of copies) ids.push(await window.library.parity.saveCatalog({ title: "", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available", ...copy }));
  return ids;
}, copies);
const call = (items, changes) => page.evaluate(([items, changes]) => window.library.parity.editMany(items, changes), [items, changes]);
const rejected = async (items, changes, code, label) => {
  const before = stored();
  await assert.rejects(call(items, changes), error => new RegExp(`\\b${code}\\b`).test(error.message), label);
  assert.deepEqual(stored(), before, `${label}: nothing changed`);
};

/** The bridge takes the five fields, any number of copies, and nothing else. */
async function bridge() {
  const ids = await add(Array.from({ length: 502 }, (_, index) => ({ title: `Menge ${index + 1}` })));
  const items = ids.map(id => ({ id, before: { location: null } }));
  assert.equal(await call(items, { location: "Keller" }), 502);
  assert.equal((await books()).filter(entry => entry.location === "Keller").length, 502);
  const one = [{ id: ids[0], before: { location: "Keller" } }];
  for (const [field, value] of [["status", "lost"], ["title", "Anders"], ["genre", "Krimi"]]) {
    await rejected([{ id: ids[0], before: { [field]: null } }], { [field]: value }, "ERR_INPUT", field);
    await rejected(one, { location: "Dach", [field]: value }, "ERR_INPUT", `${field} beside a permitted field`);
  }
  await rejected([{ ...one[0], title: "Anders" }], { location: "Dach" }, "ERR_INPUT", "another key on a copy");
  await rejected([{ id: ids[0], before: { location: "Keller", title: "Anders" } }], { location: "Dach" }, "ERR_INPUT", "another key in before");
  await rejected([{ id: "", before: { location: "Keller" } }], { location: "Dach" }, "ERR_INPUT", "empty id");
  await rejected([ids[0]], { location: "Dach" }, "ERR_INPUT", "an id instead of a copy");
  await rejected("all", { location: "Dach" }, "ERR_INPUT", "no list");
  await rejected(one, null, "ERR_INPUT", "no changes");
  await rejected(one, [["location", "Dach"]], "ERR_INPUT", "changes as a list");
  await rejected([...one, ...one], { location: "Dach" }, "ERR_INPUT", "duplicate");
  await rejected([{ id: ids[0], before: { location: "Alt" } }], { location: "Dach" }, "ERR_CHANGED", "stale");
  await rejected([{ id: "missing", before: { location: null } }], { location: "Dach" }, "ERR_NOT_FOUND", "missing");
  const gone = (await add([{ title: "Weg" }]))[0];
  await page.evaluate(id => window.library.acquisitions.retire({ itemIds: [id], date: "2020-01-02", reason: "worn_out", note: "" }), gone);
  await rejected([...one, { id: gone, before: { location: null } }], { location: "Dach" }, "ERR_RETIRED", "retired");
  assert.equal(await page.evaluate(async () => { try { await window.library.parity.editMany([]); return ""; } catch (error) { return error.message; } }).then(message => /\bERR_INPUT\b/.test(message)), true, "missing argument");
}

try {
  await open();
  await bridge();
  console.log("Editing several media passed");
  console.log("Disposable profile:", directory);
} finally { await app?.close(); }
