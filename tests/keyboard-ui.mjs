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
  async function tabTo(selector) {
    const target = page.locator(selector);
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Not keyboard reachable: ${selector}; active element: ${await page.locator(":focus").evaluate(el => el.outerHTML)}`);
  }
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(".skip").evaluate(el => el === document.activeElement), true);
  await tabTo("nav[aria-label='Hauptnavigation'] button:nth-child(4)");
  assert.ok(await page.locator(":focus").evaluate(el => parseFloat(getComputedStyle(el).outlineWidth)) >= 2.5);
  await page.keyboard.press("Enter");
  await page.locator(".management-overview").waitFor();
  await tabTo(".management-overview button:nth-child(3)");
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
  await tabTo("nav[aria-label='Hauptnavigation'] button:nth-child(1)");
  await page.keyboard.press("Enter");
  await tabTo(".catalog-top > button");
  await page.keyboard.press("Enter");
  await tabTo(".parity-form label:first-child input");
  await page.keyboard.insertText("Tastatur Äpfel");
  await tabTo(".parity-form .parity-actions button:last-child");
  await page.keyboard.press("Enter");
  await page.getByText("Tastatur Äpfel", { exact: false }).first().waitFor();
  await tabTo("nav[aria-label='Hauptnavigation'] button:nth-child(3)");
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
  await tabTo("nav[aria-label='Hauptnavigation'] button:nth-child(4)");
  await page.keyboard.press("Enter");
  await tabTo(".management-overview button:nth-child(1)");
  await page.keyboard.press("Enter");
  await tabTo(".parity-grid label:first-child select");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await tabTo(".parity-actions button");
  await page.keyboard.press("Enter");
  await page.getByText("Monatliche Ausleihen", { exact: true }).waitFor();
  await tabTo("nav[aria-label='Hauptnavigation'] button:first-child");
  await page.keyboard.press("Enter");
  await tabTo(".search input");
  await page.keyboard.insertText("Wildes Grün");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await tabTo(".detail-head button.primary");
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  await tabTo(".dialog label:first-of-type select");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".detail-head button.primary").evaluate(el => el === document.activeElement), true);
  console.log("Electron keyboard: zoomed narrow workspace, visible focus, management workflows, dialog and focus restoration passed; one main landmark");
} finally { await app.close(); }
