import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Times of the stocktake screen with 5,000 expected copies, in a disposable profile with made-up data.
// A scan has to show its outcome within 200 ms and each view has to open within 1 s. Requires a current build.
const COPIES = 5000, ON_LOAN = 500, SCANS = 30, KEPT = 500, PAST = 30, PAST_MISSING = 3000;
const bundles = await mkdtemp(join(tmpdir(), "minibiblio-test-stocktake-build-"));
const bundled = join(bundles, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: bundled, bundle: true, platform: "node", format: "cjs" });
const { openLibrary } = createRequire(import.meta.url)(bundled);
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-stocktake-speed-"));
const path = join(directory, "MiniBiblio.sqlite");
openLibrary(path).close();
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });

const sql = work => { const db = new DatabaseSync(path); try { return work(db); } finally { db.close(); } };
const number = index => `S${String(index).padStart(5, "0")}`;

try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", error => errors.push(error));
  await page.locator(".search input").waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });

  // One copy made by the application, then repeated with its own number, title and shelf.
  const template = await page.evaluate(() => window.library.parity.saveCatalog({ title: "Vorlage", author: "Fiktive Autorin", isbn: "", publisher: "", year: "", description: "", genre: "Roman", language: "German", location: "Regal", type: "book", status: "available" }));
  const ids = sql(db => {
    const columns = db.prepare("PRAGMA table_info(parity_catalog_items)").all().map(column => column.name);
    const source = db.prepare("SELECT * FROM parity_catalog_items WHERE id=?").get(template);
    const insert = db.prepare(`INSERT INTO parity_catalog_items (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`);
    const made = [];
    db.exec("BEGIN");
    db.prepare("DELETE FROM parity_catalog_items WHERE id=?").run(template);
    for (let index = 0; index < COPIES; index++) {
      const values = { ...source, id: `speed-${index}`, catalog_id: number(index), title: `Fiktiver Band ${index}`, location: `Regal ${index % 40}`, call_number: `Fik ${index % 700}` };
      insert.run(...columns.map(column => values[column]));
      made.push(values.id);
    }
    db.exec("COMMIT");
    return made;
  });
  await page.evaluate(async lent => {
    await window.library.parity.savePatron({ first_name: "Fiktiv", last_name: "Person", email: "", phone: "", address: "", birthdate: "", status: "active" });
    const [patron] = await window.library.listPatrons();
    for (const id of lent) await window.library.checkout(id, patron.id);
  }, ids.slice(-ON_LOAN));
  // Loans made before the start, so that they do not count as seen.
  sql(db => db.prepare("UPDATE parity_loans SET checkout_date='2000-01-01T00:00:00.000Z'").run());

  // Years of history: finished stocktakes, each with thousands of missing copies.
  sql(db => {
    const missing = JSON.stringify(Array.from({ length: PAST_MISSING }, (_, index) => ({ number: number(index), title: `Fiktiver Band ${index}`, author: "Fiktive Autorin", location: `Regal ${index % 40}`, callNumber: `Fik ${index % 700}`, lost: null })));
    const insert = db.prepare("INSERT INTO stocktakes VALUES (?, ?, ?, 'all', '', ?, ?)");
    db.exec("BEGIN");
    for (let index = 0; index < PAST; index++) {
      const day = new Date(Date.UTC(1990 + index, 0, 2)).toISOString();
      insert.run(`past-${index}`, day, day, JSON.stringify({ expected: COPIES, seen: COPIES - PAST_MISSING, onLoan: 0, missing: PAST_MISSING, marked: 0 }), missing);
    }
    db.exec("COMMIT");
  });

  /** From the click or Enter until the view shows `ready` and has been painted, in milliseconds. */
  async function timed(act, ready, argument) {
    await page.evaluate(() => {
      window.__from = undefined;
      const mark = event => { if (event.type !== "keydown" || event.key === "Enter") window.__from ??= performance.now(); };
      for (const type of ["click", "keydown", "change"]) window.addEventListener(type, mark, { capture: true });
    });
    await act();
    await page.waitForFunction(ready, argument);
    return page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(Math.round(performance.now() - window.__from))))));
  }
  const views = {};
  const ui = page.locator(".parity");
  const button = name => ui.getByRole("button", { name, exact: true });
  const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true });
  const listed = count => document.querySelectorAll(".stocktake-table tbody tr").length === count && document.querySelector('.parity-tabs button[aria-pressed="true"]');

  await nav("Inventur").click();
  await button("Inventur starten").waitFor();
  views.start = await timed(() => button("Inventur starten").click(), () => document.querySelector(".scan-form input"));
  assert.match(await ui.locator(".stocktake-progress").innerText(), new RegExp(`0 von ${COPIES} gesehen`));

  // Several hundred entries that found no copy, a tenth of them by now matching one, listed under the warnings.
  sql(db => {
    const insert = db.prepare("INSERT INTO stocktake_entries SELECT id, ?, started_at FROM stocktakes WHERE finished_at IS NULL");
    db.exec("BEGIN");
    for (let index = 0; index < KEPT; index++) insert.run(index % 10 ? `U-${index}` : `${number(index)} `);
    db.exec("COMMIT");
  });

  /** Enters numbers one by one and returns the slowest time until the outcome shows the number. */
  async function scans(from) {
    let slowest = 0;
    for (let index = from; index < from + SCANS; index++) {
      await page.keyboard.type(number(index));
      slowest = Math.max(slowest, await timed(() => page.keyboard.press("Enter"), shown => document.querySelector(".latest-outcome")?.textContent.includes(shown), number(index)));
    }
    return slowest;
  }
  const early = await scans(1000);

  // Early in a stocktake the lists are at their longest.
  const longest = COPIES - ON_LOAN - SCANS;
  views.notSeenFull = await timed(() => button("Noch nicht gesehen").click(), listed, longest);
  views.sortFull = await timed(() => ui.getByRole("combobox").selectOption("callNumber"), () => document.querySelector(".stocktake-table tbody td:nth-child(3)")?.textContent === "Fik 0");
  await button("Erfassen").click();
  views.finishingFull = await timed(() => button("Abschließen").click(), count => document.querySelectorAll(".stocktake-table tbody tr").length === count, longest);
  views.selectAllFull = await timed(() => button("Alle auswählen").click(), count => document.querySelectorAll(".stocktake-table input:checked").length === count, longest);
  await button("Zurück").click();
  await page.locator(".scan-form input").waitFor();

  // Late in a stocktake: most copies seen, and many warnings (on loan) on screen.
  sql(db => db.prepare("UPDATE stocktake_items SET seen_at=(SELECT started_at FROM stocktakes WHERE finished_at IS NULL) WHERE catalog_item_id IN (SELECT id FROM parity_catalog_items WHERE catalog_id>=? AND catalog_id<? OR catalog_id>=?)")
    .run(number(100), number(2600), number(COPIES - 200)));
  const late = await scans(2600);
  // Numbers that no copy has: each adds a row to the list.
  let unknown = 0;
  for (let index = 0; index < SCANS; index++) {
    await page.keyboard.type(`N-${index}`);
    unknown = Math.max(unknown, await timed(() => page.keyboard.press("Enter"), count => document.querySelectorAll(".open-entries tbody tr").length === count, KEPT + index + 1));
  }
  views.remove = await timed(() => ui.getByRole("button", { name: "Eingabe N-0 entfernen", exact: true }).click(), count => document.querySelectorAll(".open-entries tbody tr").length === count, KEPT + SCANS - 1);

  await nav("Katalog").click();
  views.reopen = await timed(() => nav("Inventur").click(), () => document.querySelector(".scan-form input"));
  const missing = COPIES - ON_LOAN - 2500 - SCANS; // The early scans lie within the 2,500 marked as seen.
  const remaining = await page.evaluate(() => window.library.stocktake.overview().then(all => [all.running.notSeen.length, all.running.onLoan.length, all.running.warnings.length]));
  assert.equal(remaining[0], missing);
  views.notSeen = await timed(() => button("Noch nicht gesehen").click(), listed, remaining[0]);
  views.onLoan = await timed(() => button("Ausgeliehen").click(), listed, remaining[1]);
  views.scan = await timed(() => button("Erfassen").click(), () => document.querySelector(".scan-form input"));
  views.finishing = await timed(() => button("Abschließen").click(), count => document.querySelectorAll(".stocktake-table tbody tr").length === count, remaining[0]);
  views.selectAll = await timed(() => button("Alle auswählen").click(), count => document.querySelectorAll(".stocktake-table input:checked").length === count, remaining[0]);
  const box = ui.locator(".stocktake-table input").first();
  views.oneBox = await timed(() => box.click(), count => document.querySelectorAll(".stocktake-table input:checked").length === count, remaining[0] - 1);
  await button("Inventur abschließen").click();
  views.finish = await timed(() => page.getByRole("dialog").locator("button.secondary").click(), () => [...document.querySelectorAll(".parity button")].some(entry => entry.textContent === "Inventur starten"));
  await nav("Katalog").click();
  views.finishedList = await timed(() => nav("Inventur").click(), () => document.querySelector(".stocktake-table tbody tr"));
  views.result = await timed(() => ui.getByRole("button", { name: /ansehen$/ }).first().click(), count => document.querySelectorAll(".stocktake-table tbody tr").length === count, remaining[0]);
  assert.deepEqual(errors, []);

  console.log(`${PAST} finished stocktakes of ${PAST_MISSING} missing copies before this one`);
  console.log(`${COPIES} expected copies, ${remaining[1]} on loan, ${remaining[2]} warnings, ${remaining[0]} not yet seen`);
  console.log(`Scan until its outcome is painted, slowest of ${SCANS}, with ${KEPT} kept entries: ${early} ms at the start, ${late} ms late in the stocktake, ${unknown} ms for an unknown number`);
  console.log(Object.entries(views).map(([name, time]) => `${name} ${time} ms`).join(", "));
  assert.ok(Math.max(early, late, unknown) <= 200, "a scan shows its outcome within 200 ms");
  for (const [name, time] of Object.entries(views)) if (name !== "finish") assert.ok(time <= 1000, `${name} opens within 1 s: ${time} ms`);
} finally {
  await app.close();
}
