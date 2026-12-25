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
  const nav = name => page.locator(".sidebar nav").getByRole("button", { name }).click();
  const language = name => page.getByRole("button", { name, exact: true }).click();
  const ui = page.locator(".parity");

  // Loan notes start empty, also after cancelling.
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByRole("button", { name: /Medium ausleihen/ }).click();
  await page.getByLabel("Notizen").fill("Fictional discarded note");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: /Medium ausleihen/ }).click();
  assert.equal(await page.getByLabel("Notizen").inputValue(), "");
  await page.getByRole("button", { name: "Abbrechen" }).click();

  // Both media views: a return dialog starts empty too, and a language change keeps view and filter.
  await nav(/Katalog/);
  const views = page.getByRole("group", { name: "Medienansicht" });
  await views.getByRole("button", { name: "Ausgeliehen" }).click();
  await page.locator(".book-link").first().click();
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  await page.getByLabel("Notizen").fill("Fictional discarded return");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  assert.equal(await page.getByLabel("Notizen").inputValue(), "");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: /Zurück zu/ }).click();
  await page.getByLabel("Nur verfügbare Medien").check();
  await page.getByText("Keine passenden Medien gefunden.", { exact: false }).waitFor();
  await language("English");
  assert.equal(await page.getByRole("button", { name: "On loan" }).getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByLabel("Only available media").isChecked(), true);
  await language("Deutsch");

  // A stale load error disappears when the media view changes.
  await app.evaluate(({ ipcMain }) => {
    globalThis.listBooks = ipcMain._invokeHandlers.get("library:listBooks");
    ipcMain.removeHandler("library:listBooks");
    ipcMain.handle("library:listBooks", () => { throw new Error("ERR_REQUEST"); });
  });
  await nav(/Katalog/);
  await page.getByRole("alert").waitFor();
  await views.getByRole("button", { name: "Ausgeliehen" }).click();
  await page.getByRole("alert").waitFor({ state: "hidden" });
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("library:listBooks");
    ipcMain.handle("library:listBooks", globalThis.listBooks);
  });

  // A late initial load must not wipe a new item being typed.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("parity:listCatalog");
    // Only the first load is delayed.
    ipcMain.handle("parity:listCatalog", () => globalThis.releaseCatalog ? [] : new Promise(resolve => { globalThis.releaseCatalog = () => resolve([]); }));
  });
  await nav(/Katalog/);
  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await ui.getByLabel("Titel", { exact: true }).fill("Fiktion ungespeichert");
  await app.evaluate(() => globalThis.releaseCatalog());
  await page.waitForTimeout(300);
  assert.equal(await ui.getByLabel("Titel", { exact: true }).inputValue(), "Fiktion ungespeichert");

  // New items cannot be marked borrowed; language changes keep unsaved edits.
  assert.equal(await ui.locator('option[value="borrowed"]').count(), 0);
  await language("English");
  assert.equal(await ui.getByLabel("Title", { exact: true }).inputValue(), "Fiktion ungespeichert");
  await nav(/Patrons/);
  await ui.getByRole("button", { name: "Add", exact: true }).click();
  await ui.getByLabel("First name", { exact: true }).fill("Unsaved");
  await language("Deutsch");
  assert.equal(await ui.getByLabel("Vorname", { exact: true }).inputValue(), "Unsaved");
  await nav(/Verwaltung/);
  await page.locator(".management-overview").getByRole("button", { name: "Einstellungen" }).click();
  await ui.getByLabel("Katalognummernformat").fill("UNSAVED-{number}");
  await ui.getByLabel(/Verfügbare Leihfristen/).fill("14, 366");
  await language("English");
  assert.equal(await ui.getByLabel("Catalog ID format").inputValue(), "UNSAVED-{number}");
  assert.equal(await ui.getByLabel(/Available loan periods/).inputValue(), "14, 366");

  // Longer periods are rejected with a clear message; errors vanish on navigation.
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  await ui.getByText("Loan periods and extensions must not exceed 365 days.").waitFor();
  assert.equal(await ui.locator(".parity-content").evaluate(el => getComputedStyle(el).padding), "0px");
  await nav(/Patrons/);
  assert.equal(await page.getByRole("alert").count(), 0);
  page.once("dialog", dialog => dialog.accept());
  await ui.locator("tr", { hasText: "Anna" }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alert").waitFor();
  await ui.getByRole("button", { name: "Add", exact: true }).click();
  assert.equal(await page.getByRole("alert").count(), 0);
  await nav(/Catalog/);
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("library:checkout");
    ipcMain.handle("library:checkout", () => { throw new Error("ERR_REQUEST"); });
  });
  await page.getByRole("button", { name: /Check out item/ }).click();
  await page.getByRole("button", { name: "Confirm checkout" }).click();
  await page.getByRole("dialog").getByRole("alert").waitFor();
  await page.getByRole("button", { name: "Cancel" }).click();
  assert.equal(await page.getByRole("alert").count(), 0);

  // Zoom shortcuts replace the removed menu.
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMenuBarVisible()), false);
  async function zoomAfter(keyCode, expected) {
    const level = await app.evaluate(async ({ BrowserWindow }, key) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      contents.focus();
      contents.sendInputEvent({ type: "keyDown", keyCode: key, modifiers: ["control"] });
      await new Promise(resolve => setTimeout(resolve, 200));
      return contents.getZoomLevel();
    }, keyCode);
    assert.equal(level, expected, `Control+${keyCode}`);
  }
  await zoomAfter("=", 0.5);
  await zoomAfter("numadd", 1);
  await zoomAfter("-", 0.5);
  await zoomAfter("numsub", 0);
  await zoomAfter("numadd", 0.5);
  await zoomAfter("0", 0);
  await zoomAfter("numadd", 0.5);
  await zoomAfter("num0", 0);
  console.log("Review UI: notes reset, unsaved edits kept, late load, borrowed status, 365-day message, stale errors, padding and zoom passed");
} finally { await app.close(); }
