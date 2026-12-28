import { _electron as electron } from "playwright";
import { copyFile, mkdtemp, readFile, realpath, stat } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, resolve, isAbsolute, sep } from "node:path";
import assert from "node:assert/strict";
import { build } from "esbuild";

// Explicit opt-in only: use a disposable fictional preview backup, never APPDATA.
if (!process.env.MINIBIBLIO_PREVIEW_BACKUP) throw new Error("Set MINIBIBLIO_PREVIEW_BACKUP to a fictional SQLite backup under the OS temp directory.");
const source = await realpath(resolve(process.env.MINIBIBLIO_PREVIEW_BACKUP));
const temp = await realpath(tmpdir());
const withinTemp = relative(temp, source);
assert.ok(withinTemp && !isAbsolute(withinTemp) && withinTemp !== ".." && !withinTemp.startsWith(".." + sep), "Backup must resolve inside the OS temp directory.");
assert.ok(withinTemp.split(sep)[0].startsWith("minibiblio-test-"), "Backup must belong to a disposable minibiblio-test-* directory.");
const digest = value => createHash("sha256").update(value).digest("hex");
const before = { hash: digest(await readFile(source)), modified: (await stat(source)).mtimeMs };
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-preview-restore-"));
const selected = join(directory, "selected-preview-backup.sqlite");
await copyFile(source, selected);
const tables = ["parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
const shelvingColumns = ["call_number", "min_age", "series", "series_volume"];
function snapshot(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    // An empty column added by a later version counts as absent, so that an earlier backup compares with the restored library.
    return Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map(row =>
      Object.fromEntries(Object.entries(row).filter(([column, value]) => !(value === null && shelvingColumns.includes(column)))))]));
  } finally { db.close(); }
}
const expected = snapshot(selected);
assert.ok(expected.parity_catalog_items.length && expected.parity_patrons.length && expected.parity_loans.length, "Fixture must include books, patrons and linked loans.");
const target = join(directory, "MiniBiblio.sqlite");
// Make a genuinely empty schema before launching in the isolated test profile;
// otherwise MINIBIBLIO_TEST_DIR would deliberately seed synthetic fixtures.
const bundledDatabase = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: bundledDatabase, bundle: true, platform: "node", format: "cjs" });
const { openLibrary } = createRequire(import.meta.url)(bundledDatabase);
const empty = openLibrary(target);
empty.close();
assert.equal(snapshot(target).parity_catalog_items.length, 0);
async function open() {
  const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  const page = await app.firstWindow();
  // Language independent: the relaunched profile keeps English.
  await page.locator(".search input").waitFor();
  return { app, page };
}
let app;
try {
  let page;
  ({ app, page } = await open());
  assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), directory);
  await page.getByRole("button", { name: "English", exact: true }).click();
  const ui = page.locator(".parity");
  await page.locator(".sidebar nav").getByRole("button", { name: "Settings" }).click();
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, selected);
  page.once("dialog", dialog => dialog.accept());
  await ui.getByRole("button", { name: "Restore backup" }).click();
  await ui.getByText("Backup restored.", { exact: true }).waitFor();
  assert.deepEqual(snapshot(target), expected, "restored records and book/patron loan links match the copied preview backup");
  const books = await page.evaluate(() => window.library.listBooks());
  assert.equal(books.length, expected.parity_catalog_items.length);
  assert.equal((await page.evaluate(() => window.library.parity.listPatrons())).length, expected.parity_patrons.length);
  await app.close(); app = undefined;
  ({ app, page } = await open());
  assert.deepEqual(snapshot(target), expected, "all restored rows survive restart");
  assert.deepEqual(await page.evaluate(() => window.library.listBooks()), books, "linked circulation display survives restart");
  await app.close(); app = undefined;
  assert.equal(digest(await readFile(selected)), before.hash, "selected backup is unchanged");
  console.log(`Preview backup restore passed: settings UI, copied backup, linked records, restart; counts ${JSON.stringify(Object.fromEntries(tables.map(table => [table, expected[table].length])))}. Final test profile: ${directory}`);
} finally {
  if (app) await app.close();
  assert.equal(digest(await readFile(source)), before.hash, "original fictional source bytes are unchanged");
  assert.equal((await stat(source)).mtimeMs, before.modified, "original fictional source modification time is unchanged");
}
