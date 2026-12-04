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
  async function tabTo(selector) {
    const target = page.locator(selector);
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Not keyboard reachable: ${selector}`);
  }
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(".skip").evaluate(el => el === document.activeElement), true);
  await tabTo("nav[aria-label='Hauptnavigation'] button:nth-child(3)");
  assert.equal(await page.locator(":focus").evaluate(el => getComputedStyle(el).outlineWidth), "3px");
  await page.keyboard.press("Enter");
  await page.locator(".parity").waitFor();
  await tabTo(".parity-sidebar nav button:nth-child(5)");
  await page.keyboard.press("Enter");
  await page.getByLabel("Katalognummernformat").waitFor();
  await tabTo(".parity-form label:first-child input");
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText("TEST-{number}");
  await tabTo("button:has-text('Nächste Katalognummer anzeigen')");
  await page.keyboard.press("Enter");
  await page.getByText(/^Nächste Katalognummer: TEST-/).waitFor();
  await tabTo("button.theme:nth-of-type(1)");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(".app").getAttribute("data-theme"), "dark");
  assert.equal(await page.locator(".parity").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(25, 25, 29)");
  assert.equal(await page.locator("main").count(), 1);
  await tabTo(".parity-sidebar nav button:nth-child(1)");
  await page.keyboard.press("Enter");
  await tabTo(".parity-toolbar > button");
  await page.keyboard.press("Enter");
  await tabTo(".parity-form label:first-child input");
  await page.keyboard.insertText("Tastatur Äpfel");
  await tabTo(".parity-form .parity-actions button:last-child");
  await page.keyboard.press("Enter");
  await page.getByText("Tastatur Äpfel", { exact: false }).first().waitFor();
  await tabTo(".parity-sidebar nav button:nth-child(2)");
  await page.keyboard.press("Enter");
  await tabTo(".parity-toolbar > button");
  await page.keyboard.press("Enter");
  await tabTo(".parity-form label:first-child input");
  await page.keyboard.insertText("Öz");
  await page.keyboard.press("Tab");
  await page.keyboard.insertText("Beispiel");
  await tabTo(".parity-form .parity-actions button:last-child");
  await page.keyboard.press("Enter");
  await page.getByText("Öz", { exact: true }).waitFor();
  await tabTo(".parity-sidebar nav button:nth-child(4)");
  await page.keyboard.press("Enter");
  await tabTo(".parity-grid label:first-child select");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await tabTo(".parity-actions button");
  await page.keyboard.press("Enter");
  await page.getByText("Monatliche Ausleihen", { exact: true }).waitFor();
  console.log("Electron keyboard: skip link, visible 3px focus, catalog/patron creation, yearly report, settings draft preview and dark theme passed; one main landmark");
} finally { await app.close(); }
