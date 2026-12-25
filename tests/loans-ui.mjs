import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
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

try {
  await bridgeCalls();
} finally { await close(); }
