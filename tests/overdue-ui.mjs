import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

// Overdue display and circulation in a disposable profile with fictional data. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-overdue-"));
const database = join(directory, "MiniBiblio.sqlite");
let app, page;
async function open() {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  await page.locator("tbody tr").first().waitFor();
}
const pad = part => String(part).padStart(2, "0");
const localDay = value => { const date = new Date(value); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
const inDays = count => { const date = new Date(); date.setDate(date.getDate() + count); date.setHours(12, 0, 0, 0); return date.toISOString(); };
// Shortly after local midnight: east of UTC, the UTC date is a day earlier.
const lateDue = new Date(2026, 0, 15, 0, 30).toISOString();
const stored = id => {
  const db = new DatabaseSync(database, { readOnly: true });
  try { return db.prepare("SELECT status, due_date FROM parity_loans WHERE catalog_item_id=?").get(id); } finally { db.close(); }
};
const row = title => page.locator("tbody tr").filter({ hasText: title });
const status = title => row(title).locator(".status").innerText().then(text => text.trim());
const openItem = title => row(title).locator(".book-link").click();
const colour = locator => locator.first().evaluate(element => getComputedStyle(element).color);
/** In both themes, the overdue mark has another colour than a normal loan state, wherever a state is shown. */
async function ownColour({ all, onLoan, loaned, reports, show, back }) {
  const navigation = page.locator(".sidebar nav");
  const catalog = navigation.getByRole("button", { name: /^(Katalog|Catalog)$/ });
  // The borrower of the loan that is not yet due.
  const other = await page.evaluate(async () => (await window.library.listBooks()).find(book => book.title === "Eine Karte für morgen").patron);
  for (const theme of ["light", "dark"]) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    const colours = {};
    await catalog.click();
    for (const view of [all, onLoan]) {
      await page.locator(".media-filters").getByRole("button", { name: view, exact: true }).click();
      colours[view] = [await colour(row("Zwischen den Zeilen").locator(".status")), await colour(row("Eine Karte für morgen").locator(".status"))];
    }
    const seen = [];
    for (const title of ["Zwischen den Zeilen", "Eine Karte für morgen"]) {
      await openItem(title);
      seen.push([await colour(page.locator(".detail-head .status")), await colour(title === "Zwischen den Zeilen" ? page.locator(".history .overdue-mark") : page.locator(".history p").filter({ hasText: loaned }))]);
      await page.getByRole("button", { name: new RegExp(back) }).click();
    }
    colours.item = [seen[0][0], seen[1][0]];
    colours.history = [seen[0][1], seen[1][1]];
    await navigation.getByRole("button", { name: reports, exact: true }).click();
    const report = [];
    for (const [name, title, mark] of [["Anna Beispiel", "Zwischen den Zeilen", ".overdue-mark"], [other, "Eine Karte für morgen", "td:last-child span"]]) {
      const select = page.locator(".parity-grid select").nth(1);
      await select.selectOption(await select.locator("option", { hasText: name }).getAttribute("value"));
      await page.getByRole("button", { name: show, exact: true }).click();
      report.push(await colour(page.locator(".parity-table tbody tr").filter({ hasText: title }).locator(mark)));
    }
    colours.report = report;
    for (const [place, [late, normal]] of Object.entries(colours)) assert.notEqual(late, normal, `${theme}: ${place}`);
  }
  await page.locator("button.theme").first().click();
  await catalog.click();
}

try {
  await open();
  await app.close();
  // MB-00138 looks like an imported overdue loan, MB-00105 is not yet due.
  const db = new DatabaseSync(database);
  db.prepare("UPDATE parity_loans SET status='overdue', due_date=? WHERE catalog_item_id='MB-00138'").run(lateDue);
  db.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id='MB-00105'").run(inDays(5));
  db.close();
  await open();

  for (const { language, all, onLoan, overdue, loaned, due, reports, show, active, back } of [
    { language: "de", all: "Alle Medien", onLoan: "Ausgeliehen", overdue: "Überfällig", loaned: "Ausgeliehen", due: "Fällig", reports: "Berichte", show: "Anzeigen", active: "Aktive Ausleihen", back: "Zurück zu" },
    { language: "en", all: "All media", onLoan: "On loan", overdue: "Overdue", loaned: "On loan", due: "Due", reports: "Reports", show: "Show", active: "Active loans", back: "Back to" }
  ]) {
    const navigation = page.locator(".sidebar nav");
    await navigation.getByRole("button", { name: language === "de" ? "Katalog" : "Catalog" }).click();
    assert.equal(await status("Zwischen den Zeilen"), overdue);
    assert.equal(await status("Eine Karte für morgen"), loaned);
    await page.getByRole("button", { name: onLoan, exact: true }).click();
    assert.equal(await status("Zwischen den Zeilen"), overdue);
    assert.equal(await status("Eine Karte für morgen"), loaned);
    await openItem("Zwischen den Zeilen");
    assert.equal((await page.locator(".detail-head .status").innerText()).trim(), overdue);
    await page.getByText(`· ${overdue} ·`).waitFor();
    await page.getByText(`${due}: 2026-01-15`).waitFor();
    await page.getByRole("button", { name: new RegExp(back) }).click();

    await navigation.getByRole("button", { name: reports, exact: true }).click();
    await page.locator(".parity-grid select").nth(1).selectOption("p1");
    await page.getByRole("button", { name: show, exact: true }).click();
    const loan = page.locator(".parity-table tbody tr").filter({ hasText: "Zwischen den Zeilen" });
    await loan.waitFor();
    assert.deepEqual((await loan.locator("td").allTextContents()).slice(2), ["2026-01-15", "—", overdue]);
    await page.getByText(`${active}: 1`).waitFor();
    await ownColour({ all, onLoan, loaned, reports, show, back });
    if (language === "de") await page.getByRole("button", { name: "English", exact: true }).click();
  }

  // Coming back to the on-loan view picks up loans that became overdue meanwhile.
  await page.locator(".sidebar nav").getByRole("button", { name: "Catalog" }).click();
  const change = new DatabaseSync(database);
  change.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id='MB-00105'").run(inDays(-1));
  change.close();
  await page.getByRole("button", { name: "On loan", exact: true }).click();
  await row("Eine Karte für morgen").getByText("Overdue").waitFor();
  await page.getByRole("button", { name: "All media", exact: true }).click();
  assert.equal(await status("Eine Karte für morgen"), "Overdue");

  await openItem("Zwischen den Zeilen");
  const extension = (await page.evaluate(() => window.library.parity.getSettings())).extension_period;
  await page.getByRole("button", { name: "Extend loan" }).click();
  await page.getByText("The loan was extended.").waitFor();
  await page.getByText(`Due: ${localDay(inDays(extension))}`).waitFor();
  assert.equal(await page.getByText("· Overdue ·").count(), 0);
  assert.equal((await page.locator(".detail-head .status").innerText()).trim(), "On loan");
  assert.equal(localDay(stored("MB-00138").due_date), localDay(inDays(extension)));
  assert.equal(stored("MB-00138").status, "overdue", "the derived status is never stored");
  await page.getByRole("button", { name: /Return item/ }).click();
  await page.getByRole("button", { name: "Confirm return" }).click();
  await page.getByText("· Returned ·").waitFor();
  assert.equal(stored("MB-00138").status, "returned");
  console.log(`Overdue UI: both languages, item history, patron report, reload, extension and return of an imported overdue loan passed. Disposable profile: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
