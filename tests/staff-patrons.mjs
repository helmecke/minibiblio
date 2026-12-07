import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
try {
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.locator(".sidebar nav").getByRole("button", { name: /Patrons/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  assert.equal(await page.getByLabel("First name", { exact: true }).getAttribute("required"), "");
  assert.equal(await page.getByLabel("Last name", { exact: true }).getAttribute("required"), "");
  await page.getByLabel("First name", { exact: true }).fill("Fictional");
  await page.getByLabel("Last name", { exact: true }).fill("Reader");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const row = page.locator("tr", { hasText: "Fictional" });
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Phone", { exact: true }).fill("0123");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForFunction(async () => (await window.library.parity.listPatrons()).find(item => item.first_name === "Fictional")?.phone === "0123");
  await page.evaluate(async () => {
    await window.library.parity.saveCatalog({ title: "Fictional Book", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" });
    const item = (await window.library.parity.listCatalog()).find(entry => entry.title === "Fictional Book");
    const patron = (await window.library.parity.listPatrons()).find(entry => entry.first_name === "Fictional");
    await window.library.checkout(item.id, patron.id, { dueDays: 14, notes: "" });
  });
  page.once("dialog", dialog => dialog.accept());
  await row.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alert").getByText("Entries with loan history cannot be deleted.").waitFor();
  assert.ok((await page.evaluate(() => window.library.parity.listPatrons())).some(entry => entry.first_name === "Fictional"));
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("First name", { exact: true }).fill("Disposable");
  await page.getByLabel("Last name", { exact: true }).fill("Reader");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("tr", { hasText: "Disposable" }).getByRole("button", { name: "Delete" }).click();
  await page.locator("tr", { hasText: "Disposable" }).waitFor({ state: "hidden" });
  await page.locator(".sidebar nav").getByRole("button", { name: /Catalog/ }).click();
  await page.getByRole("button", { name: /Fictional Book/ }).first().click();
  assert.match(await page.locator(".detail-body").innerText(), /Fictional Reader/);
  console.log("Staff patrons: add, edit, validation, history restriction and shared data passed");
} finally {
  await app.close();
}
