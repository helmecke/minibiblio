import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
try {
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setSize(900, 700);
    window.webContents.setZoomFactor(1.5);
  });
  async function tabTo(selector, key = "Tab") {
    const target = page.locator(selector);
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press(key);
    }
    throw new Error(`Not keyboard reachable: ${selector}; active element: ${await page.locator(":focus").evaluate(el => el.outerHTML)}`);
  }
  assert.equal(await page.locator(".search input").evaluate(el => el === document.activeElement), true, "the search has focus at start");
  await tabTo(".skip", "Shift+Tab");
  await tabTo("nav[aria-label='Hauptnavigation'] button:has-text('Einstellungen')");
  assert.ok(await page.locator(":focus").evaluate(el => parseFloat(getComputedStyle(el).outlineWidth)) >= 2.5);
  await page.keyboard.press("Enter");
  await page.getByLabel("Inventarnummernformat").waitFor();
  await tabTo(".parity-grid > :first-child input");
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText("TEST-{number}");
  await tabTo("button:has-text('Nächste Inventarnummer anzeigen')");
  await page.keyboard.press("Enter");
  await page.getByText(/^Nächste Inventarnummer: TEST-/).waitFor();
  await tabTo("button.theme:nth-of-type(1)");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(".app").getAttribute("data-theme"), "dark");
  assert.equal(await page.locator(".parity").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(22, 21, 18)");
  assert.equal(await page.locator("main").count(), 1);
  await tabTo("nav[aria-label='Hauptnavigation'] button:has-text('Katalog')");
  await page.keyboard.press("Enter");
  await tabTo(".catalog-top > button");
  await page.keyboard.press("Enter");
  await tabTo(".parity-grid > :first-child input");
  await page.keyboard.insertText("Tastatur Äpfel");
  await tabTo(".parity-form .parity-actions button:last-child");
  await page.keyboard.press("Enter");
  await page.getByText("Tastatur Äpfel", { exact: false }).first().waitFor();
  await tabTo("nav[aria-label='Hauptnavigation'] button:has-text('Personen')");
  await page.keyboard.press("Enter");
  await tabTo(".parity-toolbar > button");
  await page.keyboard.press("Enter");
  await tabTo(".parity-grid > :first-child input");
  await page.keyboard.insertText("Öz");
  await page.keyboard.press("Tab");
  await page.keyboard.insertText("Beispiel");
  await tabTo(".parity-form .parity-actions button:last-child");
  await page.keyboard.press("Enter");
  await page.getByText("Öz", { exact: true }).waitFor();
  await tabTo("nav[aria-label='Hauptnavigation'] button:has-text('Berichte')");
  await page.keyboard.press("Enter");
  await tabTo(".parity-grid label:first-child select");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await tabTo(".parity-actions button");
  await page.keyboard.press("Enter");
  await page.getByText("Monatliche Ausleihen", { exact: true }).waitFor();
  await tabTo("nav[aria-label='Hauptnavigation'] button:has-text('Katalog')");
  await page.keyboard.press("Enter");
  await tabTo(".media-filters button:has-text('Ausgesondert')");
  await page.keyboard.press("Enter");
  assert.equal(await page.getByRole("button", { name: "Ausgesondert", exact: true }).getAttribute("aria-pressed"), "true");
  await tabTo(".media-filters button:has-text('Alle Medien')");
  await page.keyboard.press("Enter");
  await tabTo(".availability-filter input");
  await page.keyboard.press("Space");
  assert.equal(await page.getByRole("checkbox", { name: "Nur verfügbare Medien" }).isChecked(), true);
  await tabTo(".search input");
  await page.keyboard.insertText("Wildes Grün");
  // The list of all media offers "select all shown", then a selection checkbox before each title.
  await page.keyboard.press("Tab");
  assert.equal(await page.getByRole("button", { name: "Angezeigte auswählen" }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press("Tab");
  assert.equal(await page.getByRole("checkbox", { name: /^Wildes Grün .* auswählen$/ }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await tabTo(".detail-head button.primary");
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  await tabTo(".dialog input[role=combobox]");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".detail-head button.primary").evaluate(el => el === document.activeElement), true);
  console.log("Electron keyboard: zoomed narrow workspace, visible focus, management workflows, dialog and focus restoration passed; one main landmark");
} finally { await app.close(); }
