import { _electron as electron } from "playwright";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// The help while adding media, in a disposable profile with fictional data and recorded answers. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-cataloguing-ui-"));
const fixtures = "tests/fixtures/lookup";
// The same answers, with those for one edition held back long enough to leave the form meanwhile.
const recordings = await mkdtemp(join(tmpdir(), "minibiblio-test-answers-"));
await cp(fixtures, recordings, { recursive: true });
/** An English edition. */
const english = "9780141439518";
const index = JSON.parse(await readFile(join(recordings, "index.json"), "utf8"));
for (const [address, answer] of Object.entries(index)) if (address.includes(english)) answer.delay = 1500;
await writeFile(join(recordings, "index.json"), JSON.stringify(index));
/** The one moment the renderer's clock shows, so that the test cannot straddle midnight. */
const NOW = new Date();
NOW.setHours(12, 0, 0, 0);

const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory, MINIBIBLIO_TEST_LOOKUP: recordings } });
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(NOW);
  await page.locator("tbody tr").first().waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
  const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true }).click();
  const button = name => page.getByRole("button", { name, exact: true }).click();
  const form = page.locator(".parity-form");
  const field = name => form.getByLabel(name, { exact: true });
  const value = name => field(name).inputValue();
  const offers = page.locator(".offer span");
  const add = async (catalog = "Katalog") => { await nav(catalog); await page.locator(".catalog-top .primary").click(); await field("ISBN").waitFor(); };
  const save = async (name = "Speichern") => { await button(name); await form.waitFor({ state: "hidden" }); };
  const records = () => page.evaluate(() => window.library.parity.listCatalog());
  const record = async title => (await records()).find(entry => entry.title === title);
  const finished = () => page.waitForFunction(() => document.querySelector(".isbn-row button").getAttribute("aria-disabled") !== "true");

  // A new medium is preset to the interface language.
  await add();
  assert.equal(await value("Sprache"), "German");
  await field("Titel").fill("Fiktion nur Titel");
  await save();
  assert.equal((await record("Fiktion nur Titel")).language, "German");

  // An untouched preset is replaced by the language a lookup finds, a typed one is not.
  await add();
  await field("ISBN").fill(english);
  await button("Angaben suchen");
  await finished();
  assert.equal(await value("Sprache"), "English");
  await button("Abbrechen");
  await add();
  await field("Sprache").fill("French");
  await field("ISBN").fill("9783551551672");
  await button("Angaben suchen");
  await finished();
  assert.equal(await value("Sprache"), "French");
  assert.ok((await offers.allTextContents()).includes("Gefunden: German"));
  await button("Abbrechen");
  // Typed, even to what the preset was.
  await add();
  await field("Sprache").fill("Deutsch");
  await field("Sprache").fill("German");
  await field("ISBN").fill(english);
  await button("Angaben suchen");
  await finished();
  assert.equal(await value("Sprache"), "German");
  await button("Abbrechen");

  // An open form keeps its value when the interface language changes.
  await add();
  await button("English");
  assert.equal(await value("Language"), "German");
  await button("Cancel");

  await add("Catalog");
  assert.equal(await value("Language"), "English");
  await field("Title").fill("Fiction title only");
  await save("Save");
  assert.equal((await record("Fiction title only")).language, "English");
  await button("Deutsch");

  console.log("Cataloguing UI passed: preset language.");
} finally {
  await app.close();
}
