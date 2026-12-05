import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", headless: true });
try {
  const page = await browser.newPage();
  async function tabTo(selector) {
    for (let i = 0; i < 30; i++) {
      if (await page.locator(selector).evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Could not reach ${selector} with Tab`);
  }
  page.on("pageerror", e => console.error("Browser page error:", e));
  await page.goto("http://127.0.0.1:5173/");
  await page.locator("tbody tr").first().waitFor();
  assert.equal(await page.title(), "MiniBiblio");
  assert.equal(await page.getByText("Fiktive Testbibliothek", { exact: true }).count(), 1);
  assert.equal(await page.getByText("Browser-Testdaten bleiben nur bis zum Neuladen erhalten.", { exact: true }).count(), 1);
  await page.keyboard.press("Tab");
  assert.equal(await page.locator("a.skip").evaluate(el => el === document.activeElement), true);
  await tabTo(".search input");
  assert.equal(await page.getByLabel("Medien suchen").evaluate(el => el === document.activeElement), true);
  assert.equal(await page.locator(".search").evaluate(el => getComputedStyle(el).outlineWidth), "3px");
  await page.keyboard.insertText("Grün");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await tabTo(".detail-head button");
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  await tabTo(".dialog label:first-of-type select");
  await page.keyboard.press("ArrowDown");
  await page.waitForFunction(() => document.querySelector(".dialog label:first-of-type select")?.value === "p2");
  assert.equal(await page.getByLabel("Person").inputValue(), "p2");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("button", { name: /Medium ausleihen/ }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
  await page.getByText("Max Muster", { exact: false }).first().waitFor();
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  await page.getByRole("button", { name: "Rückgabe bestätigen" }).click();
  await page.getByText("Max Muster · Zurückgegeben", { exact: false }).waitFor();
  assert.match(await page.locator(".panel-title").innerText(), /Verfügbar/);
  console.log("Browser: keyboard focus, German search, patron selection, Escape/focus restore, checkout, return and history passed");
} finally { await browser.close(); }
