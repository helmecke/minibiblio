import { test, expect, _electron as electron } from "@playwright/test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// openspec/specs/circulation/spec.md
// Scenario: Checkout an available copy and reopen the library
test("checkout remains visible after reopening", async () => {
  const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
  console.log(`Disposable fictional profile: ${directory}`);
  let app;
  async function open() {
    app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
    const page = await app.firstWindow();
    await page.getByLabel("Medien suchen").fill("Grün");
    await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
    return page;
  }
  async function assertLoan(page) {
    await expect(page.getByRole("heading", { name: "Wildes Grün", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Rückgabe erfassen/ })).toBeVisible();
    const loan = page.locator(".panel").filter({ has: page.getByRole("heading", { name: "Ausleihe", exact: true }) });
    await expect(loan.getByText("Aktuell ausgeliehen an Max Muster.", { exact: true })).toBeVisible();
  }
  try {
    let page = await open();
    await expect(page.locator(".detail-head .status")).toContainText("Verfügbar");
    await page.getByRole("button", { name: /Medium ausleihen/ }).click();
    await page.getByRole("combobox", { name: "Person" }).fill("Max");
    await page.getByRole("option", { name: /Max Muster/ }).click();
    await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
    await assertLoan(page);
    await app.close();
    app = undefined;
    page = await open();
    await assertLoan(page);
  } finally {
    if (app) await app.close();
  }
});
