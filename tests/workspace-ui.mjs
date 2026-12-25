import { _electron as electron } from "playwright";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// Look and layout of the workspace in a disposable profile with fictional data. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
let app, page;
async function open() {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
  page = await app.firstWindow();
  await page.locator("tbody tr").first().waitFor();
}

/** Both bundled typefaces load from the application, without a request elsewhere or a CSP violation. */
async function typefaces() {
  const requests = [], violations = [];
  page.on("request", request => requests.push(request.url()));
  page.on("console", message => { if (/Content Security Policy/i.test(message.text())) violations.push(message.text()); });
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", event => window.violations.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  await page.reload();
  await page.locator("tbody tr").first().waitFor();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(face => face.status === "loaded").map(face => face.family.replaceAll('"', ""));
  });
  assert.ok(loaded.includes("Public Sans Variable"), `Public Sans is loaded: ${loaded}`);
  assert.ok(loaded.includes("Source Serif 4 Variable"), `Source Serif 4 is loaded: ${loaded}`);
  assert.ok(requests.some(url => url.endsWith(".woff2")), "the fonts are files of the application");
  assert.deepEqual(requests.filter(url => !url.startsWith("minibiblio://")), []);
  assert.deepEqual([...violations, ...await page.evaluate(() => window.violations)], []);
  const styles = (await readdir("dist/assets")).filter(name => name.endsWith(".css"));
  assert.ok(styles.length);
  for (const name of styles) assert.ok(!(await readFile(join("dist/assets", name), "utf8")).includes("data:font"), `${name} inlines no font`);
  for (const name of ["PublicSans-OFL.txt", "SourceSerif4-OFL.txt"]) assert.match(await readFile(join("dist/licenses", name), "utf8"), /SIL Open Font License/i);
}

const themes = ["light", "dark"];
async function setTheme(theme) {
  if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
  assert.equal(await page.locator(".app").getAttribute("data-theme"), theme);
}
/** Contrast of an element's computed text colour against the background it is drawn on. */
const contrast = locator => locator.evaluate(element => {
  const channels = colour => colour.match(/[\d.]+/g).map(Number);
  let ground = element;
  while (ground && channels(getComputedStyle(ground).backgroundColor)[3] === 0) ground = ground.parentElement;
  const luminance = colour => {
    const [r, g, b] = channels(colour).slice(0, 3).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [getComputedStyle(element).color, getComputedStyle(ground).backgroundColor].map(luminance).sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
});

/** Token pairs cannot show which tokens a rule combines, so the real buttons are measured too. */
async function readableActions() {
  for (const theme of themes) {
    await setTheme(theme);
    for (const [name, locator] of [["primary button", page.locator(".catalog-top .primary")], ["active sidebar entry", page.locator(".sidebar .nav.active")]]) {
      const value = await contrast(locator);
      assert.ok(value >= 4.5, `${theme}: ${name} has ${value.toFixed(2)}:1`);
    }
  }
  await setTheme("light");
}

try {
  await open();
  await typefaces();
  await readableActions();
  console.log(`Workspace UI: bundled typefaces and readable actions passed. Disposable profile: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
