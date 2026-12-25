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
  async function checkMainWidth() {
    const layout = await page.locator("#main").evaluate(main => {
      const style = getComputedStyle(main);
      return {
        main: main.getBoundingClientRect().width,
        workspace: main.parentElement.getBoundingClientRect().width,
        padding: style.padding,
        margin: style.margin
      };
    });
    assert.equal(layout.main, layout.workspace);
    assert.equal(layout.padding, "0px");
    assert.equal(layout.margin, "0px");
  }
  await checkMainWidth();
  await page.getByRole("button", { name: "Ausgeliehen", exact: true }).click();
  await checkMainWidth();
  await page.locator(".sidebar nav").getByRole("button", { name: /Verwaltung/ }).click();
  await page.locator(".management-overview").getByRole("button", { name: "Migration" }).click();
  await page.getByRole("heading", { name: "Bibliothek importieren" }).waitFor();
  await page.getByText(/Der Export kann persönliche Daten enthalten/).waitFor();
  await checkMainWidth();
  await page.getByRole("button", { name: "English", exact: true }).click();
  async function openTool(name) {
    await page.locator(".sidebar nav").getByRole("button", { name: /Management/ }).click();
    await page.locator(".management-overview").getByRole("button", { name, exact: true }).click();
  }
  await page.locator(".sidebar nav").getByRole("button", { name: /Catalog/ }).click();
  const ui = page.locator(".parity");
  await checkMainWidth();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await ui.getByLabel("Title", { exact: true }).fill("Fiktion Äpfel");
  await ui.getByLabel("Author", { exact: true }).fill("Öz Demo");
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: /Fiktion Äpfel/ }).first().click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await ui.getByLabel("Title", { exact: true }).fill("Fiktion geändert");
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("heading", { name: "Fiktion geändert" }).waitFor();
  await page.locator(".sidebar nav").getByRole("button", { name: /Patrons/ }).click();
  await ui.getByRole("button", { name: "Add", exact: true }).click();
  await ui.getByLabel("First name", { exact: true }).fill("Éva");
  await ui.getByLabel("Last name", { exact: true }).fill("Müller");
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  await ui.getByText("Éva", { exact: true }).waitFor();
  await ui.locator("tr", { hasText: "Éva" }).getByRole("button", { name: "Edit" }).click();
  await ui.getByLabel("Phone", { exact: true }).fill("0123");
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  const patron = (await page.evaluate(() => window.library.parity.listPatrons())).find(x => x.first_name === "Éva");
  assert.ok(patron?.id);
  await openTool("CSV import");
  await ui.getByLabel("CSV file").setInputFiles({ name: "fiction.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.;Autor\nBuch Ö;T-100;Änne\nBuch Zwei;T-100;Bob\n") });
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("Buch Ö", { exact: true }).waitFor();
  await ui.getByText("Duplicate catalog ID", { exact: false }).first().waitFor();
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Imported: 1.*Skipped: 1/).waitFor();
  await ui.getByLabel("CSV file").setInputFiles({ name: "updated.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.\nBuch Update;T-100\n") });
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("Duplicate catalog ID", { exact: false }).first().waitFor();
  await ui.getByLabel("For duplicates").selectOption("update");
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Updated: 1/).waitFor();
  await ui.getByLabel("CSV file").setInputFiles({ name: "copies.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.;ISBN\nGleicher Titel;COPY-1;9781234567897\nGleicher Titel;COPY-2;9781234567897\n") });
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Imported: 2.*Skipped: 0/).waitFor();
  const copies = (await page.evaluate(() => window.library.parity.listCatalog())).filter(x => x.isbn === "9781234567897");
  assert.deepEqual(copies.map(x => x.catalog_id).sort(), ["COPY-1", "COPY-2"]);
  await ui.getByLabel("CSV file").setInputFiles({ name: "invalid.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.\n;BROKEN\n") });
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("Title is required.", { exact: true }).waitFor();
  await openTool("Reports");
  await ui.locator(".parity-grid select").nth(1).selectOption(patron.id);
  await ui.getByRole("button", { name: "Show", exact: true }).click();
  await ui.getByText("Éva Müller", { exact: true }).waitFor();
  await ui.locator(".parity-grid select").first().selectOption("yearly");
  await ui.getByRole("button", { name: "Show", exact: true }).click();
  await ui.getByText("Monthly loans", { exact: true }).waitFor();
  await openTool("Settings");
  const savedBeforePreview = await page.evaluate(() => window.library.parity.getSettings());
  await ui.getByLabel("Catalog ID format").fill("BOOK-{year}-{number:04d}");
  await ui.getByRole("button", { name: "Preview next catalog ID" }).click();
  await ui.getByText(/^Next catalog ID:/).waitFor();
  const previewText = await ui.locator('p[role="status"]').last().innerText();
  assert.match(previewText, /^Next catalog ID: BOOK-\d{1,2}-\d{4}$/);
  const expectedId = previewText.replace("Next catalog ID: ", "");
  assert.deepEqual(await page.evaluate(() => window.library.parity.getSettings()), savedBeforePreview);
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  await ui.getByText("Saved.", { exact: true }).waitFor();
  assert.equal((await page.evaluate(() => window.library.parity.getSettings())).format, "BOOK-{year}-{number:04d}");
  await page.locator(".sidebar nav").getByRole("button", { name: /Catalog/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await ui.getByLabel("Title", { exact: true }).fill("Nummerntest");
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: /Nummerntest/ }).first().waitFor();
  const generated = (await page.evaluate(() => window.library.parity.listCatalog())).find(x => x.title === "Nummerntest");
  assert.match(generated.catalog_id, /^BOOK-\d{1,2}-\d{4}$/);
  assert.equal(generated.catalog_id, expectedId);
  await page.getByRole("button", { name: /Fiktion geändert/ }).first().click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: /Fiktion geändert/ }).first().waitFor({ state: "hidden" });
  await page.locator(".sidebar nav").getByRole("button", { name: /Patrons/ }).click();
  page.once("dialog", dialog => dialog.accept());
  await ui.locator("tr", { hasText: "Éva" }).getByRole("button", { name: "Delete" }).click();
  await ui.getByText("Éva", { exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  await page.locator(".sidebar nav").getByRole("button", { name: /Verwaltung/ }).click();
  await page.locator(".management-overview").getByRole("button", { name: "CSV-Import", exact: true }).click();
  await ui.getByLabel("CSV-Datei").setInputFiles({ name: "invalid.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.\n;BROKEN\n") });
  await ui.getByRole("button", { name: "Vorschau", exact: true }).click();
  await ui.getByText("Titel ist erforderlich.", { exact: true }).waitFor();
  console.log("Electron UI: DE/EN, catalog/patron create/edit/delete, CSV preview and duplicate skip/update, patron/yearly reports and settings save passed");
  console.log("Disposable data:", dir);
} finally { await app.close(); }
