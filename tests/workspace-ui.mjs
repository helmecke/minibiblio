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

try {
  await open();
  await typefaces();
  console.log(`Workspace UI: bundled typefaces passed. Disposable profile: ${directory}`);
} finally { if (app) await app.close().catch(() => {}); }
