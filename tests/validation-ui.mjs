import { _electron as electron } from "playwright";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const path = join(dir, "unsupported.json");
await writeFile(path, JSON.stringify({
  format: "minibiblio-legacy", version: 1,
  source: { engine: "postgresql", schema: "public", alembic_revision: "PRIVATE_SENTINEL" },
  counts: { catalog_items: 0, patrons: 0, loans: 0, app_settings: 0 },
  data: { catalog_items: [], patrons: [], loans: [], app_settings: [] }
}));
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
const capturedLogs = [];
for (const stream of [app.process().stdout, app.process().stderr]) stream?.on("data", chunk => capturedLogs.push(String(chunk)));
try {
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  await app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, path);
  await page.locator(".sidebar nav").getByRole("button", { name: "Migration" }).click();
  await page.getByRole("button", { name: "Exportdatei auswählen" }).click();
  await page.getByText(/Nicht unterstützte Exportversion oder Quellrevision/).waitFor();
  assert.equal(await page.getByText("PRIVATE_SENTINEL").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Import verbindlich durchführen" }).count(), 0);
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByText(/Unsupported export version or source revision/).waitFor();
  const ui = page.locator(".parity");
  await page.locator(".sidebar nav").getByRole("button", { name: "Settings" }).click();
  await ui.getByLabel("Inventory number format").fill("BAD-{secret}");
  await ui.getByRole("button", { name: "Preview next inventory number" }).click();
  await ui.getByText("Invalid inventory number format. Use {number} and optionally {year}.").waitFor();
  assert.equal(await ui.getByText(/ERR_FORMAT|Error invoking|stack/i).count(), 0);
  await page.locator(".sidebar nav").getByRole("button", { name: /Patrons/ }).click();
  page.once("dialog", dialog => dialog.accept());
  await ui.locator("tr", { hasText: "Anna" }).getByRole("button", { name: "Delete" }).click();
  await ui.getByText("Entries with loan history cannot be deleted.").waitFor();
  await page.locator(".sidebar nav").getByRole("button", { name: "CSV files" }).click();
  await ui.getByLabel("CSV file").setInputFiles({ name: "broken.csv", mimeType: "text/csv", buffer: Buffer.from('Titel;Inventarnr.\n"unfinished;12') });
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("The CSV file contains invalid quotation marks. Correct the file.").waitFor();
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  await ui.getByLabel("CSV-Datei").setInputFiles({ name: "broken.csv", mimeType: "text/csv", buffer: Buffer.from('Titel;Inventarnr.\n"unfinished;12') });
  await ui.getByRole("button", { name: "Vorschau", exact: true }).click();
  await ui.getByText("Die CSV-Datei enthält ungültige Anführungszeichen. Bitte korrigiere die Datei.").waitFor();
  await page.locator(".sidebar nav").getByRole("button", { name: /Personen/ }).click();
  page.once("dialog", dialog => dialog.accept());
  await ui.locator("tr", { hasText: "Anna" }).getByRole("button", { name: "Löschen" }).click();
  await ui.getByText("Einträge mit Ausleihverlauf können nicht gelöscht werden.").waitFor();
  // An export that can be imported says beforehand what the import removes, stocktakes included.
  const valid = join(dir, "valid.json");
  await writeFile(valid, JSON.stringify({
    format: "minibiblio-legacy", version: 1,
    source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" },
    counts: { catalog_items: 0, patrons: 0, loans: 0, app_settings: 0 },
    data: { catalog_items: [], patrons: [], loans: [], app_settings: [] }
  }));
  await app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, valid);
  await page.locator(".sidebar nav").getByRole("button", { name: "Migration" }).click();
  await page.getByRole("button", { name: "Exportdatei auswählen" }).click();
  await page.getByText(/Titelbilder und Inventuren entfernt/).waitFor();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByText(/covers and stocktakes are removed/).waitFor();
  assert.ok(!capturedLogs.join("").includes("PRIVATE_SENTINEL"), "untrusted revision must not appear in application logs");
  assert.ok(!capturedLogs.join("").includes("UNIQUE constraint failed"), "internal database details must not appear in application logs");
  console.log("Renderer/bridge: unsupported revision refusal, DE/EN history and format errors, no raw internal message passed");
} finally { await app.close(); }
