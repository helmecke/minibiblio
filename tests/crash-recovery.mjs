import { _electron as electron } from "playwright";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const tables = ["books", "patrons", "loans", "parity_catalog_items", "parity_patrons", "parity_loans", "parity_settings", "parity_display"];
const databasePath = directory => join(directory, "MiniBiblio.sqlite");
function snapshot(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all().map(row => ({ ...row }))]));
  } finally { db.close(); }
}
function checkHealthy(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    assert.deepEqual(db.prepare("PRAGMA integrity_check").all().map(row => Object.values(row)[0]), ["ok"]);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally { db.close(); }
}
async function waitForFile(path, child) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (existsSync(path)) return;
    if (child.exitCode !== null) throw new Error(`Worker exited before checkpoint (${child.exitCode}).`);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for controlled checkpoint: ${path}`);
}
async function killTree(child) {
  const exited = new Promise(resolve => child.once("exit", resolve));
  execFileSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  await exited;
}
async function launchWorker(directory, checkpoint) {
  const child = spawn(join(process.cwd(), "node_modules", "electron", "dist", "electron.exe"), ["."], {
    cwd: process.cwd(), windowsHide: true, stdio: "ignore",
    env: { ...process.env, MINIBIBLIO_TEST_DIR: directory, MINIBIBLIO_TEST_PAUSE_AT: checkpoint }
  });
  return child;
}
function setDialog(app, path) {
  return app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, path);
}
async function settings(page) {
  await page.locator(".search input").waitFor();
  // A relaunched profile keeps the language it was left in.
  const english = page.getByRole("button", { name: "English", exact: true });
  if (await english.count()) await english.click();
  await page.locator(".sidebar nav").getByRole("button", { name: "Settings" }).click();
}

// Restore transaction: kill the app after the replacement rows are written but before COMMIT.
const restoreDir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const selectedBackup = join(restoreDir, "restore-source.sqlite");
let restoreApp;
let restoreWorker;
try {
  restoreApp = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: restoreDir } });
  await settings(await restoreApp.firstWindow());
  await restoreApp.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, selectedBackup);
  let page = await restoreApp.firstWindow();
  await page.locator(".parity").getByRole("button", { name: "Create backup" }).click();
  await page.getByText("Backup created.", { exact: true }).waitFor();
  await page.locator(".sidebar nav").getByRole("button", { name: /Catalog/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.locator(".parity").getByLabel("Title", { exact: true }).fill("Only before interrupted restore");
  await page.locator(".parity").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Only before interrupted restore", { exact: false }).first().waitFor();
  await restoreApp.close();
  restoreApp = undefined;

  const beforeInterruptedRestore = snapshot(databasePath(restoreDir));
  restoreWorker = await electron.launch({
    args: ["."],
    env: { ...process.env, MINIBIBLIO_TEST_DIR: restoreDir, MINIBIBLIO_TEST_PAUSE_AT: "restore-before-commit" }
  });
  page = await restoreWorker.firstWindow();
  await settings(page);
  await setDialog(restoreWorker, selectedBackup);
  await page.evaluate(() => { window.confirm = () => true; });
  const restoreCheckpoint = join(restoreDir, "restore-before-commit.reached");
  const child = restoreWorker.process();
  const exitPromise = new Promise(resolve => child.once("exit", resolve));
  const invoke = page.evaluate(() => window.library.parity.restore());
  await waitForFile(restoreCheckpoint, child);
  await killTree(child);
  await exitPromise;
  await invoke.catch(() => {});
  restoreWorker = undefined;

  const restoredAfterCrash = snapshot(databasePath(restoreDir));
  assert.deepEqual(restoredAfterCrash, beforeInterruptedRestore, "process death before restore COMMIT must recover the exact pre-restore state and links");
  checkHealthy(databasePath(restoreDir));
  const restoreSafety = (await readdir(restoreDir)).find(name => name.includes(".before-restore-"));
  assert.ok(restoreSafety, "restore safety snapshot must exist before transaction starts");
  assert.deepEqual(snapshot(join(restoreDir, restoreSafety)), beforeInterruptedRestore, "restore safety snapshot must match the pre-restore library");
  console.log("Abrupt restore termination: taskkill at post-write/pre-COMMIT checkpoint rolled back to exact old records and links; integrity, foreign keys and safety snapshot verified.");

  restoreApp = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: restoreDir } });
  page = await restoreApp.firstWindow();
  await settings(page);
  await setDialog(restoreApp, selectedBackup);
  assert.equal(await page.evaluate(() => window.library.parity.restore()), true, "successful restore retry");
  assert.deepEqual(snapshot(databasePath(restoreDir)), snapshot(selectedBackup), "successful restore retry must exactly match the validated backup");
  checkHealthy(databasePath(restoreDir));
  console.log("Restore retry: completed successfully; exact snapshot and all links match the selected backup.");
} finally {
  if (restoreWorker) await killTree(restoreWorker.process()).catch(() => {});
  if (restoreApp) await restoreApp.close().catch(() => {});
}

// Schema migration: construct a v2-only test profile, then kill Electron between ALTER and COMMIT.
const migrationDir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const migrationDbPath = databasePath(migrationDir);
const fixture = new DatabaseSync(migrationDbPath);
fixture.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, category TEXT NOT NULL, year TEXT NOT NULL, isbn TEXT NOT NULL, color TEXT NOT NULL, description TEXT NOT NULL);
  CREATE TABLE patrons (id TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE loans (id INTEGER PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id), patron_id TEXT NOT NULL REFERENCES patrons(id), checkout_at TEXT NOT NULL, returned_at TEXT);
  CREATE UNIQUE INDEX one_active_loan ON loans(book_id) WHERE returned_at IS NULL;
  CREATE TABLE parity_catalog_items (id TEXT PRIMARY KEY NOT NULL, catalog_id TEXT NOT NULL UNIQUE, type TEXT NOT NULL, title TEXT NOT NULL, author TEXT, isbn TEXT, publisher TEXT, year INTEGER, description TEXT, genre TEXT, language TEXT NOT NULL, location TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE parity_patrons (id TEXT PRIMARY KEY NOT NULL, membership_id TEXT NOT NULL UNIQUE, first_name TEXT NOT NULL, last_name TEXT NOT NULL, email TEXT, phone TEXT, address TEXT, birthdate TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE parity_loans (id TEXT PRIMARY KEY NOT NULL, loan_id TEXT NOT NULL UNIQUE, catalog_item_id TEXT NOT NULL REFERENCES parity_catalog_items(id), patron_id TEXT NOT NULL REFERENCES parity_patrons(id), checkout_date TEXT NOT NULL, due_date TEXT NOT NULL, return_date TEXT, status TEXT NOT NULL, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE INDEX parity_loans_patron ON parity_loans(patron_id);
  CREATE INDEX parity_loans_catalog ON parity_loans(catalog_item_id);
  CREATE TABLE parity_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE parity_display (catalog_item_id TEXT PRIMARY KEY REFERENCES parity_catalog_items(id), color TEXT NOT NULL);
  CREATE UNIQUE INDEX parity_one_open_loan ON parity_loans(catalog_item_id) WHERE status IN ('active', 'overdue');
  INSERT INTO parity_catalog_items VALUES ('crash-item-1','CRASH-001','book','Crash fixture title','Fixture author',NULL,NULL,2024,NULL,NULL,'English',NULL,'borrowed','2026-01-01T10:00:00.000Z','2026-01-01T10:00:00.000Z');
  INSERT INTO parity_patrons VALUES ('crash-patron-1','CRASH-PATRON-001','Fixture','Patron',NULL,NULL,NULL,NULL,'active','2026-01-01T10:00:00.000Z','2026-01-01T10:00:00.000Z');
  INSERT INTO parity_loans VALUES ('crash-loan-1','CRASH-LOAN-001','crash-item-1','crash-patron-1','2026-01-01T10:00:00.000Z','2026-01-15T10:00:00.000Z',NULL,'active','fixture note','2026-01-01T10:00:00.000Z','2026-01-01T10:00:00.000Z');
  INSERT INTO parity_settings VALUES ('catalog_id_format','{number}/{year}','2026-01-01T10:00:00.000Z');
  INSERT INTO parity_settings VALUES ('catalog_id_last_number','1','2026-01-01T10:00:00.000Z');
  INSERT INTO parity_settings VALUES ('catalog_id_last_year','26','2026-01-01T10:00:00.000Z');
  INSERT INTO parity_settings VALUES ('loan_periods','{"default_period":14,"available_periods":[7,14,21,28],"extension_period":7}','2026-01-01T10:00:00.000Z');
  INSERT INTO parity_display VALUES ('crash-item-1','blue');
  PRAGMA user_version=2;`);
fixture.close();
const beforeMigration = snapshot(migrationDbPath);
let migrationWorker;
try {
  migrationWorker = await launchWorker(migrationDir, "schema-v3-before-commit");
  await waitForFile(join(migrationDir, "schema-v3-before-commit.reached"), migrationWorker);
  await killTree(migrationWorker);
  migrationWorker = undefined;

  const rolledBack = new DatabaseSync(migrationDbPath, { readOnly: true });
  assert.equal(rolledBack.prepare("PRAGMA user_version").get().user_version, 2);
  assert.ok(!rolledBack.prepare("PRAGMA table_info(parity_catalog_items)").all().some(column => column.name === "condition_notes"));
  rolledBack.close();
  assert.deepEqual(snapshot(migrationDbPath), beforeMigration, "killed schema transaction must preserve exact v2 records and links");
  checkHealthy(migrationDbPath);
  const schemaSafety = join(migrationDir, "MiniBiblio.sqlite.before-v3.bak");
  assert.ok(existsSync(schemaSafety), "schema safety snapshot must predate migration");
  assert.deepEqual(snapshot(schemaSafety), beforeMigration, "schema safety snapshot must match exact pre-migration state");
  console.log("Abrupt schema-upgrade termination: taskkill after ALTER/pre-COMMIT restored exact schema-v2 records and links; integrity, foreign keys and safety snapshot verified.");

  const retry = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: migrationDir } });
  try {
    const page = await retry.firstWindow();
    await page.getByLabel("Medien suchen").waitFor();
    const upgraded = new DatabaseSync(migrationDbPath, { readOnly: true });
    assert.equal(upgraded.prepare("PRAGMA user_version").get().user_version, 7);
    assert.ok(upgraded.prepare("PRAGMA table_info(parity_catalog_items)").all().some(column => column.name === "condition_notes"));
    upgraded.close();
    const afterMigration = snapshot(migrationDbPath).parity_catalog_items.map(({ condition_notes, call_number, min_age, series, series_volume, ...row }) => {
      assert.deepEqual([call_number, min_age, series, series_volume], [null, null, null, null]);
      return row;
    });
    assert.deepEqual(afterMigration, beforeMigration.parity_catalog_items, "successful migration retry must preserve exact catalog rows and loan links");
    checkHealthy(migrationDbPath);
    console.log("Schema retry: v2 → v7 completed; exact old catalog, patron, loan and settings data preserved with valid references.");
  } finally { await retry.close(); }
} finally {
  if (migrationWorker) await killTree(migrationWorker).catch(() => {});
}

// The stocktaking step: take the upgraded library back to format 6, then kill Electron before its COMMIT.
const stocktakeDir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const stocktakeDbPath = databasePath(stocktakeDir);
const earlier = new DatabaseSync(migrationDbPath);
earlier.exec(`VACUUM INTO '${stocktakeDbPath.replaceAll("'", "''")}'`);
earlier.close();
const downgrade = new DatabaseSync(stocktakeDbPath);
downgrade.exec("DROP TABLE stocktake_entries; DROP TABLE stocktake_items; DROP TABLE stocktakes; PRAGMA user_version=6");
downgrade.close();
const beforeStocktakes = snapshot(stocktakeDbPath);
let stocktakeWorker;
try {
  stocktakeWorker = await launchWorker(stocktakeDir, "schema-v7-before-commit");
  await waitForFile(join(stocktakeDir, "schema-v7-before-commit.reached"), stocktakeWorker);
  await killTree(stocktakeWorker);
  stocktakeWorker = undefined;

  const rolledBack = new DatabaseSync(stocktakeDbPath, { readOnly: true });
  assert.equal(rolledBack.prepare("PRAGMA user_version").get().user_version, 6);
  assert.deepEqual(rolledBack.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'stocktake%'").all(), []);
  rolledBack.close();
  assert.deepEqual(snapshot(stocktakeDbPath), beforeStocktakes, "killed stocktaking step must preserve the format 6 records");
  checkHealthy(stocktakeDbPath);
  assert.deepEqual(snapshot(join(stocktakeDir, "MiniBiblio.sqlite.before-v7.bak")), beforeStocktakes);

  const retry = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: stocktakeDir } });
  try {
    await (await retry.firstWindow()).getByLabel("Medien suchen").waitFor();
    const upgraded = new DatabaseSync(stocktakeDbPath, { readOnly: true });
    assert.equal(upgraded.prepare("PRAGMA user_version").get().user_version, 7);
    upgraded.close();
    assert.deepEqual(snapshot(stocktakeDbPath), beforeStocktakes);
    checkHealthy(stocktakeDbPath);
    console.log("Stocktaking step: taskkill before COMMIT left format 6 unchanged; the retry completed v7 with the same records.");
  } finally { await retry.close(); }
} finally {
  if (stocktakeWorker) await killTree(stocktakeWorker).catch(() => {});
}
