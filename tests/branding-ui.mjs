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
  assert.equal(await page.title(), "MiniBiblio");
  assert.equal(await page.locator(".brand strong").innerText(), "MiniBiblio");
  assert.match(await page.locator("footer").innerText(), /^MiniBiblio\b/);
  assert.equal(await app.evaluate(({ app }) => app.getName()), "MiniBiblio");
  assert.equal((await app.evaluate(({ app }) => app.getPath("userData"))).toLowerCase(), dir.toLowerCase());

  const obsolete = /visueller prototyp|circulation preview|circulation slice|fiktive testbibliothek|nur testdaten verwenden|use test data only|desktop-testdaten|desktop test data/i;
  async function check() {
    assert.doesNotMatch(await page.locator("body").innerText(), obsolete);
  }
  await check();
  await page.getByRole("button", { name: "Ausgeliehen", exact: true }).click();
  await check();
  for (const name of ["Personen", "Einstellungen", "Katalog"]) {
    await page.locator(".sidebar nav").getByRole("button", { name }).click();
    await check();
  }
  await page.getByLabel("Medien suchen").fill("Grün");
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByRole("button", { name: /Medium ausleihen/ }).click();
  await page.getByRole("dialog").waitFor();
  await check();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "English", exact: true }).click();
  for (const name of ["Patrons", "Settings", "Catalog"]) {
    await page.locator(".sidebar nav").getByRole("button", { name }).click();
    await check();
  }
  console.log("Desktop branding: title, final profile identity, DE/EN routes and checkout dialog passed");
} finally {
  await app.close();
}
