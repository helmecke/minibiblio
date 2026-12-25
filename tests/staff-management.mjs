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
  const management = page.locator(".sidebar nav").getByRole("button", { name: /Verwaltung/ });
  await management.click();
  const overview = page.locator(".management-overview");
  assert.deepEqual(await overview.locator("button").allTextContents(), ["Berichte", "Erwerbung", "CSV-Import", "Einstellungen", "Migration"]);
  const widths = await overview.evaluate(element => [element.getBoundingClientRect().width, element.parentElement.getBoundingClientRect().width]);
  assert.equal(widths[0], widths[1]);
  for (const [label, target] of [
    ["Berichte", ".parity-panel"],
    ["Erwerbung", "#budget-title"],
    ["CSV-Import", ".parity-panel"],
    ["Einstellungen", ".parity-panel"],
    ["Migration", "#migration-title"]
  ]) {
    await overview.getByRole("button", { name: label, exact: true }).click();
    await page.locator(target).waitFor();
    assert.equal(await management.getAttribute("aria-current"), "page");
    assert.equal(await page.locator(".parity-sidebar, .parity header").count(), 0);
    await page.locator(".topbar").getByRole("button", { name: "Verwaltung" }).click();
    await overview.waitFor();
  }
  console.log("Staff management: five full-width tools, active navigation and breadcrumb return passed");
} finally {
  await app.close();
}
