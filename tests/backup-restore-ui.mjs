import { _electron as electron } from "playwright";
import { mkdtemp, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const backupPath = join(dir, "selected.sqlite");
const invalidPath = join(dir, "invalid.sqlite");
await writeFile(invalidPath, "not a SQLite database");
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir, MINIBIBLIO_TEST_FAIL_RESTORE: "1" } });
try {
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  const ui = page.locator(".parity");
  await page.locator(".sidebar nav").getByRole("button", { name: "Einstellungen" }).click();
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async (_window, options) => {
      if (options.title !== "Sicherung erstellen" || options.filters[0].name !== "SQLite-Sicherung") {
        throw new Error("Expected German backup dialog labels");
      }
      return { canceled: false, filePath: path };
    };
  }, backupPath);
  await ui.getByRole("button", { name: "Sicherung erstellen" }).click();
  await ui.getByText("Sicherung erstellt.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "English", exact: true }).click();

  await page.locator(".sidebar nav").getByRole("button", { name: /Catalog/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await ui.getByLabel("Title", { exact: true }).fill("Only in current database");
  await ui.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: /Only in current database/ }).first().waitFor();
  await page.locator(".sidebar nav").getByRole("button", { name: "Settings" }).click();
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async (_window, options) => {
      if (options.title !== "Restore backup" || options.filters[0].name !== "SQLite backup") {
        throw new Error("Expected English restore dialog labels");
      }
      return { canceled: false, filePaths: [path] };
    };
  }, backupPath);

  page.once("dialog", dialog => dialog.accept());
  await ui.getByRole("button", { name: "Restore backup" }).click();
  await ui.getByText("The action failed.", { exact: true }).waitFor();
  assert.ok((await page.evaluate(() => window.library.parity.listCatalog())).some(x => x.title === "Only in current database"), "interrupted restore must roll back");
  assert.equal((await readdir(dir)).filter(x => x.includes(".before-restore-")).length, 1, "safety copy precedes restore");

  await app.evaluate(() => { delete process.env.MINIBIBLIO_TEST_FAIL_RESTORE; });
  page.once("dialog", dialog => dialog.accept());
  await ui.getByRole("button", { name: "Restore backup" }).click();
  await ui.getByText("Backup restored.", { exact: true }).waitFor();
  assert.ok(!(await page.evaluate(() => window.library.parity.listCatalog())).some(x => x.title === "Only in current database"));
  const safetyCopies = (await readdir(dir)).filter(x => x.includes(".before-restore-"));
  assert.equal(safetyCopies.length, 2);

  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, invalidPath);
  page.once("dialog", dialog => dialog.accept());
  await ui.getByRole("button", { name: "Restore backup" }).click();
  await ui.getByText("This file is not a compatible backup, or it is damaged.", { exact: true }).waitFor();
  assert.equal((await readdir(dir)).filter(x => x.includes(".before-restore-")).length, 2, "invalid file is rejected before creating a safety copy");
  console.log("Backup/restore UI: selected-path snapshot, invalid-file refusal, interrupted transaction rollback and pre-restore safety copies passed");
} finally { await app.close(); }
