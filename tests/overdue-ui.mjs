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
try {
  await open();
  await app.close();
  // MB-00138 looks like an imported overdue loan, MB-00105 is not yet due.
  const db = new DatabaseSync(database);
  db.prepare("UPDATE parity_loans SET status='overdue', due_date=? WHERE catalog_item_id='MB-00138'").run(lateDue);
  db.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id='MB-00105'").run(inDays(5));
  db.close();
  await open();

  const row = title => page.locator("tbody tr").filter({ hasText: title });
  const status = title => row(title).locator(".status").innerText().then(text => text.trim());
  const openItem = title => row(title).locator(".book-link").click();
  for (const { language, all, onLoan, overdue, loaned, due, management, reports, show, active, back } of [
    { language: "de", all: "Alle Medien", onLoan: "Ausgeliehen", overdue: "Überfällig", loaned: "Ausgeliehen", due: "Fällig", management: "Verwaltung", reports: "Berichte", show: "Anzeigen", active: "Aktive Ausleihen", back: "Zurück zu" },
    { language: "en", all: "All media", onLoan: "On loan", overdue: "Overdue", loaned: "On loan", due: "Due", management: "Management", reports: "Reports", show: "Show", active: "Active loans", back: "Back to" }
  ]) {
    const navigation = page.locator(".sidebar nav");
    await navigation.getByRole("button", { name: language === "de" ? "Katalog" : "Catalog" }).click();
    assert.equal(await status("Zwischen den Zeilen"), loaned, "the view of all media is unchanged");
    await page.getByRole("button", { name: onLoan, exact: true }).click();
    assert.equal(await status("Zwischen den Zeilen"), overdue);
    assert.equal(await status("Eine Karte für morgen"), loaned);
    await openItem("Zwischen den Zeilen");
    assert.equal((await page.locator(".panel-title .status").innerText()).trim(), loaned, "the item status badge is unchanged");
    await page.getByText(`· ${overdue} ·`).waitFor();
    await page.getByText(`${due}: 2026-01-15`).waitFor();
    await page.getByRole("button", { name: new RegExp(back) }).click();

    await navigation.getByRole("button", { name: management }).click();
    await page.getByRole("button", { name: reports, exact: true }).click();
    await page.locator(".parity-grid select").nth(1).selectOption("p1");
    await page.getByRole("button", { name: show, exact: true }).click();
    const loan = page.locator(".parity-table tbody tr").filter({ hasText: "Zwischen den Zeilen" });
    await loan.waitFor();
    assert.deepEqual((await loan.locator("td").allTextContents()).slice(2), ["2026-01-15", "—", overdue]);
    await page.getByText(`${active}: 1`).waitFor();
    if (language === "de") await page.getByRole("button", { name: "English", exact: true }).click();
  }

  // Coming back to the on-loan view picks up loans that became overdue meanwhile.
  await page.locator(".sidebar nav").getByRole("button", { name: "Catalog" }).click();
  const change = new DatabaseSync(database);
  change.prepare("UPDATE parity_loans SET due_date=? WHERE catalog_item_id='MB-00105'").run(inDays(-1));
  change.close();
  await page.getByRole("button", { name: "On loan", exact: true }).click();
  await row("Eine Karte für morgen").getByText("Overdue").waitFor();

  await openItem("Zwischen den Zeilen");
  const extension = (await page.evaluate(() => window.library.parity.getSettings())).extension_period;
  await page.getByRole("button", { name: "Extend loan" }).click();
  await page.getByText("The loan was extended.").waitFor();
  await page.getByText(`Due: ${localDay(inDays(extension))}`).waitFor();
  assert.equal(await page.getByText("· Overdue ·").count(), 0);
  assert.equal(localDay(stored("MB-00138").due_date), localDay(inDays(extension)));
  assert.equal(stored("MB-00138").status, "overdue", "the derived status is never stored");
  await page.getByRole("button", { name: /Return item/ }).click();
  await page.getByRole("button", { name: "Confirm return" }).click();
  await page.getByText("· Returned ·").waitFor();
  assert.equal(stored("MB-00138").status, "returned");
  console.log(`Overdue UI: both languages, item history, patron report, reload, extension and return of an imported overdue loan passed. Disposable profile: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
