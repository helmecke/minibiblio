import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const titles = [
  ["Kurzer Titel", "Kurzer Titel"],
  ["Ein etwas längerer Titel mit mehreren Wörtern", "Ein etwas längerer Titel mit \nmehreren Wörtern"],
  ["Ein Bindestrich-Titel mit weiteren Wörtern", "Ein Bindestrich-\nTitel mit weiteren Wörtern"],
  ["Donaudampfschifffahrtsgesellschaftskapitän danach", "Donaudampfschifffahrtsgesellschaftskapitän \ndanach"],
];
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
try {
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  assert.ok(await page.getByRole("columnheader", { name: "Inventarnummer" }).isVisible());
  const fixture = page.locator("tbody tr").filter({ has: page.getByRole("button", { name: "Wildes Grün ansehen" }) });
  assert.equal((await fixture.locator("td").nth(4).innerText()).trim(), "MB-00127");
  assert.ok(await fixture.locator("td").nth(4).isVisible());
  const originalId = await page.evaluate(async () => (await window.library.parity.listCatalog()).find(item => item.title === "Wildes Grün").catalog_id);
  assert.equal(originalId, "MB-00127");
  await page.evaluate(async titles => {
    for (const [title] of titles) {
      await window.library.parity.saveCatalog({
        title, author: "Test", isbn: "", publisher: "", year: "", description: "",
        genre: "", language: "German", location: "", type: "book", status: "available"
      });
    }
  }, titles);
  await page.reload();
  for (const [title, expected] of titles) {
    const row = page.locator("tbody tr").filter({ has: page.getByRole("button", { name: `${title} ansehen` }) });
    const strong = row.locator(".book-link strong");
    await strong.waitFor();
    assert.equal(await strong.textContent(), expected);
    assert.equal((await strong.textContent()).replaceAll("\n", ""), title);
    assert.equal(await strong.evaluate(element => getComputedStyle(element).whiteSpace), "pre");
    assert.ok(await strong.isVisible());
    assert.ok((await row.locator("td").nth(4).textContent()).trim(), "catalog ID is present");
  }
  const shortHeight = await page.locator("tbody tr").filter({ has: page.getByRole("button", { name: `${titles[0][0]} ansehen` }) }).locator("strong").evaluate(e => e.getBoundingClientRect().height);
  const longHeight = await page.locator("tbody tr").filter({ has: page.getByRole("button", { name: `${titles[1][0]} ansehen` }) }).locator("strong").evaluate(e => e.getBoundingClientRect().height);
  assert.ok(longHeight > shortHeight, "rendered title uses multiple lines");
  await page.getByRole("button", { name: `${titles[2][0]} ansehen` }).click();
  await page.getByRole("heading", { name: titles[2][0], exact: true }).waitFor();
  const stored = await page.evaluate(() => window.library.parity.listCatalog());
  for (const [title] of titles) assert.ok(stored.some(item => item.title === title));
  await page.getByRole("button", { name: /Zurück zu/ }).click();
  await page.getByRole("button", { name: "English", exact: true }).click();
  assert.ok(await page.getByRole("columnheader", { name: "Inventory number" }).isVisible());
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  await page.locator(".sidebar nav").getByRole("button", { name: "Ausleihe", exact: true }).click();
  assert.ok(await page.getByRole("columnheader", { name: "AUSGELIEHEN AN" }).isVisible());
  console.log(`Catalog title rendering and unchanged SQLite values passed. Isolated profile: ${directory}`);
} finally {
  await app.close();
}
