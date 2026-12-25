import { build } from "esbuild";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless acquisition and retirement rules with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-acquisitions-"));
async function bundle(entry) {
  const outfile = join(directory, `${basename(entry, ".ts")}.cjs`);
  await build({ entryPoints: [entry], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}
const { openLibrary } = await bundle("electron/database.ts");

let sequence = 0;
const nextPath = () => join(directory, `library-${++sequence}.sqlite`);
const sql = (path, work) => {
  const db = new DatabaseSync(path);
  try { return work(db); } finally { db.close(); }
};
const item = { title: "Fictional item", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" };
const person = { first_name: "Fictional", last_name: "Patron", email: "", phone: "", address: "", birthdate: "", status: "active" };

const version3Tables = ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
const acquisitionTables = ["acq_invoices", "acq_invoice_items", "acq_donations", "acq_money", "acq_retirements", "acq_files", "acq_closed_years"];
const rows = (path, tables) => sql(path, db => Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()])));
const version = path => sql(path, db => db.prepare("PRAGMA user_version").get().user_version);
const safetyCopies = async path => (await readdir(directory)).filter(name => name.startsWith(`${basename(path)}.before-v4`)).sort();

/** A library as the previous application version left it, without the version 4 safety copy. */
async function version3Library() {
  const path = nextPath();
  const opened = openLibrary(path);
  opened.library.saveCatalog(item);
  opened.library.savePatron(person);
  opened.library.checkout(opened.library.listCatalog()[0].id, opened.library.listPatrons()[0].id);
  opened.close();
  sql(path, db => db.exec(`${["acq_files", "acq_invoice_items", "acq_invoices", "acq_donations", "acq_money", "acq_retirements", "acq_closed_years"].map(table => `DROP TABLE ${table}`).join("; ")}; PRAGMA user_version=3`));
  await rm(`${path}.before-v4.bak`);
  return path;
}

test("a version 3 library upgrades with a safety copy and unchanged rows", async () => {
  const path = await version3Library(), before = rows(path, version3Tables);
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.deepEqual(rows(path, version3Tables), before);
  for (const table of Object.values(rows(path, acquisitionTables))) assert.deepEqual(table, []);
  assert.deepEqual(await safetyCopies(path), [`${basename(path)}.before-v4.bak`]);
  assert.equal(version(`${path}.before-v4.bak`), 3);
  assert.deepEqual(rows(`${path}.before-v4.bak`, version3Tables), before);
});

test("an interrupted version 4 upgrade leaves version 3 and the retry completes with the same safety copy", async () => {
  const path = await version3Library(), before = rows(path, version3Tables);
  assert.throws(() => openLibrary(path, checkpoint => { if (checkpoint === "schema-v4-before-commit") throw new Error("Injected upgrade failure."); }), /Injected/);
  assert.equal(version(path), 3);
  assert.deepEqual(rows(path, version3Tables), before);
  assert.deepEqual(sql(path, db => db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'acq%'").all()), []);
  const copy = await readFile(`${path}.before-v4.bak`);
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.deepEqual(rows(path, version3Tables), before);
  assert.deepEqual(await safetyCopies(path), [`${basename(path)}.before-v4.bak`]);
  assert.deepEqual(await readFile(`${path}.before-v4.bak`), copy);
});

test("upgrading again after a rollback keeps the first safety copy and writes a second one", async () => {
  const path = await version3Library();
  openLibrary(path).close();
  const first = await readFile(`${path}.before-v4.bak`);
  await writeFile(path, first);
  sql(path, db => db.exec("UPDATE parity_catalog_items SET title='Changed after the rollback'"));
  const changed = rows(path, version3Tables);
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.deepEqual(await readFile(`${path}.before-v4.bak`), first);
  const copies = await safetyCopies(path);
  assert.equal(copies.length, 2);
  const second = copies.find(name => name !== `${basename(path)}.before-v4.bak`);
  assert.match(second, /\.before-v4-[0-9a-f-]{36}\.bak$/);
  assert.deepEqual(rows(join(directory, second), version3Tables), changed);
});

test("a partly written version 4 safety copy is kept and a new one is taken", async () => {
  const path = await version3Library();
  await writeFile(`${path}.before-v4.bak`, "partly written");
  openLibrary(path).close();
  assert.equal(version(path), 4);
  assert.equal(await readFile(`${path}.before-v4.bak`, "utf8"), "partly written");
  assert.equal((await safetyCopies(path)).length, 2);
});
