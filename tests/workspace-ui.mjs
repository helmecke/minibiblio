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

const nav = name => page.locator(".sidebar nav").getByRole("button", { name }).click();
const computed = (selector, property) => page.locator(selector).first().evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
const paper = {
  light: { page: "rgb(247, 245, 240)", panel: "rgb(255, 255, 255)", text: "rgb(29, 28, 25)", accent: "rgb(42, 74, 124)" },
  dark: { page: "rgb(22, 21, 18)", panel: "rgb(31, 30, 26)", text: "rgb(236, 233, 225)", accent: "rgb(157, 185, 232)" }
};
async function corners(selectors) {
  for (const selector of selectors) {
    const radius = parseFloat(await computed(selector, "border-top-left-radius"));
    assert.ok(radius <= 4, `${selector} has ${radius}px corners`);
  }
}

/** Off-white page, white panels, ink, one accent, serif titles and thin rules, and the dark counterpart. */
async function paperLook() {
  for (const theme of themes) {
    await setTheme(theme);
    const expected = paper[theme];
    await nav("Katalog");
    assert.equal(await computed(".app", "background-color"), expected.page);
    assert.equal(await computed(".app", "color"), expected.text);
    assert.equal(await computed(".catalog-panel", "background-color"), expected.panel);
    assert.equal(await computed(".catalog-top .primary", "background-color"), expected.accent);
    assert.equal(await computed(".sidebar .nav.active", "color"), expected.accent);
    for (const selector of [".catalog-top h2", ".book-link strong"]) assert.match(await computed(selector, "font-family"), /^"Source Serif 4 Variable"/, selector);
    for (const selector of ["body", "td", ".sidebar .nav", ".catalog-top .primary"]) assert.match(await computed(selector, "font-family"), /^"Public Sans Variable"/, selector);
    assert.equal(await computed("tbody td", "border-top-width"), "1px");
    assert.equal(await computed(".catalog-panel", "border-bottom-width"), "1px");
    assert.equal(await computed(".sidebar", "border-right-width"), "1px");
    await corners([".catalog-top .primary", ".search", ".sidebar .nav", ".status"]);

    await page.locator(".book-link").first().click();
    assert.match(await computed(".detail-head h1", "font-family"), /^"Source Serif 4 Variable"/);
    assert.equal(await computed(".panel", "background-color"), expected.panel);
    assert.equal(await computed(".panel", "border-bottom-width"), "1px");
    await page.locator(".detail-head .primary").click();
    await page.getByRole("dialog").waitFor();
    assert.equal(await computed(".dialog", "background-color"), expected.panel);
    assert.equal(await computed(".dialog", "color"), expected.text);
    assert.match(await computed(".dialog h2", "font-family"), /^"Source Serif 4 Variable"/);
    assert.notEqual(await computed(".dialog", "box-shadow"), "none", "dialogs float");
    await corners([".dialog", ".dialog select", ".dialog textarea", ".dialog .secondary"]);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });

    await nav("Personen");
    await page.locator(".parity-panel").waitFor();
    assert.equal(await computed(".parity-panel", "background-color"), expected.panel);
    assert.equal(await computed(".parity-panel", "box-shadow"), "none", "only floating layers have a shadow");
    await corners([".parity-toolbar > button", ".parity-toolbar input"]);
  }
  await setTheme("light");
}

/** Keyboard focus is outlined on every kind of control, in both themes. */
async function focusOutline() {
  for (const theme of themes) {
    await setTheme(theme);
    await nav("Personen");
    await page.locator(".parity-toolbar > button").click();
    for (const selector of [".sidebar .nav.active", ".parity-toolbar > button", ".parity-form input", ".parity-form select"]) {
      const control = page.locator(selector).first();
      // Leaving and returning by keyboard makes the browser treat the focus as keyboard focus.
      await control.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      assert.ok(await control.evaluate(element => element === document.activeElement), selector);
      assert.equal(await computed(selector, "outline-width"), "3px", `${theme}: ${selector}`);
      assert.equal(await computed(selector, "outline-style"), "solid", `${theme}: ${selector}`);
      assert.equal(await computed(selector, "outline-color"), paper[theme].accent, `${theme}: ${selector}`);
    }
  }
  await setTheme("light");
}

try {
  await open();
  await typefaces();
  await readableActions();
  await paperLook();
  await focusOutline();
  console.log(`Workspace UI: bundled typefaces, readable actions, paper look and focus outline passed. Disposable profile: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
