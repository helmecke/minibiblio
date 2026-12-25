import { _electron as electron } from "playwright";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// Manual Electron run on an isolated profile with fictional data. Native dialogs are replaced.
const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const screenshots = process.env.MINIBIBLIO_SCREENSHOTS ?? join(dir, "screenshots");
await mkdir(screenshots, { recursive: true });
const launch = () => electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
let app = await launch();
let page, ui, accept;
async function connect() {
  page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1400, 1000));
  ui = page.locator(".parity");
  accept = true;
  page.on("dialog", dialog => void (accept ? dialog.accept() : dialog.dismiss()));
}
const shot = name => page.screenshot({ path: join(screenshots, `${name}.png`) });
const sidebar = () => page.locator(".sidebar nav");
async function openTool(management, tool) {
  await sidebar().getByRole("button", { name: management }).click();
  await page.locator(".management-overview").getByRole("button", { name: tool, exact: true }).click();
}
const acquisitions = () => openTool(/Verwaltung/, "Erwerbung");
const panel = name => ui.getByRole("region", { name, exact: true });
const field = (scope, label) => scope.getByLabel(label, { exact: true });
/** A select's label text also holds its options, so it is found by how it starts. */
const choose = (scope, label, option) => scope.locator("label").filter({ hasText: new RegExp(`^${label}`) }).locator("select").selectOption({ label: option });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const balance = () => ui.locator("dd.balance").innerText().then(text => text.replaceAll("\u00a0", " "));
async function addMoney(kind, date, amount, donor) {
  const money = panel("Geldbuchungen");
  await button(money, "Hinzufügen").click();
  await choose(money, "Art", kind);
  await field(money, "Datum").fill(date);
  await field(money, "Betrag (€)").fill(amount);
  if (donor) await field(money, "Spender/in (optional)").fill(donor);
  await button(money, "Speichern").click();
  await money.locator("form").waitFor({ state: "hidden" });
}
const thisYear = new Date().getFullYear();

/** Budget: opening balance and money entries, the warning, both languages. */
async function budget() {
  await acquisitions();
  assert.deepEqual((await sidebar().locator("button").allTextContents()).map(text => text.replace("›", "").trim()), ["Katalog", "Personen", "Verwaltung"]);
  assert.equal(await sidebar().getByRole("button", { name: /Verwaltung/ }).getAttribute("aria-current"), "page");
  await addMoney("Anfangsbestand", `${thisYear}-01-01`, "-5,00");
  await ui.locator(".budget-warning", { hasText: "Der Kontostand ist negativ" }).waitFor();
  assert.equal(await balance(), "-5,00 €");
  await addMoney("Geldspende", `${thisYear}-01-02`, "2,50", "Fiktive Spenderin");
  assert.equal(await balance(), "-2,50 €");
  await addMoney("Feste Mittel", `${thisYear - 1}-12-31`, "100");
  const money = panel("Geldbuchungen");
  const oldRow = money.locator("tbody tr", { hasText: `${thisYear - 1}-12-31` });
  await oldRow.getByText("Nicht im Kontostand enthalten").waitFor();
  assert.equal(await balance(), "-2,50 €");
  await button(oldRow, "Bearbeiten").click();
  await field(money, "Datum").fill(`${thisYear}-01-03`);
  await button(money, "Speichern").click();
  await money.locator("form").waitFor({ state: "hidden" });
  assert.equal(await balance(), "97,50 €");
  assert.equal(await ui.locator(".budget-warning").count(), 0);
  accept = false;
  await button(money.locator("tbody tr", { hasText: "Feste Mittel" }), "Löschen").click();
  assert.equal(await money.locator("tbody tr").count(), 3);
  accept = true;
  await button(money.locator("tbody tr", { hasText: "Feste Mittel" }), "Löschen").click();
  await money.locator("tbody tr", { hasText: "Feste Mittel" }).waitFor({ state: "hidden" });
  await button(money, "Hinzufügen").click();
  await field(money, "Betrag (€)").fill("1,234");
  await button(money, "Speichern").click();
  await ui.getByRole("alert").getByText("höchstens zwei Nachkommastellen", { exact: false }).waitFor();
  await choose(money, "Art", "Anfangsbestand");
  await field(money, "Betrag (€)").fill("1");
  await button(money, "Speichern").click();
  await ui.getByRole("alert").getByText("Es gibt bereits einen Anfangsbestand", { exact: false }).waitFor();
  await button(money, "Abbrechen").click();
  await shot("budget-de");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await panel("Money entries").locator("tbody tr", { hasText: "Money donation" }).waitFor();
  await panel("Budget").getByText("Invoices including shipping").waitFor();
  assert.equal((await ui.locator("dd.balance").innerText()).trim(), "-€2.50");
  await ui.locator(".budget-warning", { hasText: "the balance is negative" }).waitFor();
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  // Start the following parts from a positive balance.
  await addMoney("Feste Mittel", `${thisYear}-01-03`, "102,50");
  assert.equal(await balance(), "100,00 €");
}

try {
  await connect();
  await budget();
  console.log("Acquisitions UI passed");
  console.log("Disposable profile:", dir);
  console.log("Screenshots:", screenshots);
} finally { await app.close(); }
