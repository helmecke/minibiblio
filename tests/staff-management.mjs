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
  const navigation = page.locator(".sidebar nav");
  for (const { group, main, tools, other } of [
    { group: "Verwaltung", main: ["Katalog", "Ausleihe", "Personen"], tools: ["Erwerbung", "Berichte", "Inventur", "CSV-Dateien", "Einstellungen", "Migration"], other: "English" },
    { group: "Management", main: ["Catalog", "Loans", "Patrons"], tools: ["Acquisitions", "Reports", "Stocktake", "CSV files", "Settings", "Migration"], other: "Deutsch" }
  ]) {
    assert.deepEqual((await navigation.locator("button").allTextContents()).map(text => text.trim()), [...main, ...tools]);
    const management = navigation.getByRole("group", { name: group, exact: true });
    assert.deepEqual((await management.locator("button").allTextContents()).map(text => text.trim()), tools);
    // In order, so that each tool is also opened straight from another one.
    for (const [index, target] of ["#budget-title", ".parity-panel", ".parity-panel", ".parity-panel", ".parity-panel", "#migration-title"].entries()) {
      const entry = management.getByRole("button", { name: tools[index], exact: true });
      await entry.click();
      await page.locator(target).first().waitFor();
      assert.equal(await entry.getAttribute("aria-current"), "page");
      assert.equal(await navigation.locator('[aria-current="page"]').count(), 1);
      assert.equal(await page.locator(".topbar strong").innerText(), tools[index]);
      assert.equal(await page.locator(".topbar button").count(), 0);
      assert.equal(await page.locator(".parity-sidebar, .parity header").count(), 0);
    }
    await page.getByRole("button", { name: other, exact: true }).click();
  }
  console.log("Staff management: six tools directly in the sidebar, active marking and both languages passed");
} finally {
  await app.close();
}
