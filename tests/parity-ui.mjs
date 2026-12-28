import { _electron as electron } from "playwright";
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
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
  await page.locator(".sidebar nav").getByRole("button", { name: "Ausleihe", exact: true }).click();
  await checkMainWidth();
  await page.locator(".sidebar nav").getByRole("button", { name: "Migration" }).click();
  await page.getByRole("heading", { name: "Bibliothek importieren" }).waitFor();
  await page.getByText(/Der Export kann persönliche Daten enthalten/).waitFor();
  await checkMainWidth();
  await page.getByRole("button", { name: "English", exact: true }).click();
  async function openTool(name) {
    await page.locator(".sidebar nav").getByRole("button", { name: name, exact: true }).click();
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
  await openTool("CSV files");
  await ui.getByLabel("CSV file").setInputFiles({ name: "fiction.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.;Autor\nBuch Ö;T-100;Änne\nBuch Zwei;T-100;Bob\n") });
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("Buch Ö", { exact: true }).waitFor();
  await ui.getByText("Duplicate inventory number", { exact: false }).first().waitFor();
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Imported: 1.*Skipped: 1/).waitFor();
  await ui.getByLabel("CSV file").setInputFiles({ name: "updated.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.\nBuch Update;T-100\n") });
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("Duplicate inventory number", { exact: false }).first().waitFor();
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
  // Rows of retired copies: counted, skipped unless chosen, and the choice is made anew for every file.
  const retired = number => ({ name: `${number}.csv`, mimeType: "text/csv", buffer: Buffer.from(`Titel;Inventarnr.;Standort;Ausgesondert am\nIm Bestand;${number}-A;Regal;\nAlt eins;${number}-B;Regal;2020-01-31\nAlt zwei;${number}-C;Regal;2020-01-31\n`) });
  const choice = ui.getByLabel("Import retired copies as available");
  const previewFile = async number => { await ui.getByLabel("CSV file").setInputFiles(retired(number)); await ui.getByRole("button", { name: "Preview", exact: true }).click(); await ui.getByText("Rows of retired copies: 2", { exact: true }).waitFor(); };
  const overwritten = ui.getByText("Can be overwritten (empty or invalid cells change nothing): Title, Location", { exact: true });
  await previewFile("R1");
  assert.equal(await choice.isChecked(), false);
  await ui.getByLabel("For duplicates").selectOption("skip");
  assert.equal(await overwritten.count(), 0);
  await ui.getByLabel("For duplicates").selectOption("update");
  await overwritten.waitFor();
  await ui.getByLabel("For duplicates").selectOption("skip");
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Imported: 1.*Skipped: 2/).waitFor();
  await previewFile("R2");
  // By keyboard.
  await choice.focus();
  await page.keyboard.press("Space");
  assert.equal(await choice.isChecked(), true);
  await previewFile("R3");
  assert.equal(await choice.isChecked(), false, "another file turns the choice off");
  await choice.check();
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Imported: 3.*Skipped: 0/).waitFor();
  const titles = (await page.evaluate(() => window.library.parity.listCatalog())).filter(x => x.catalog_id.startsWith("R")).map(x => `${x.catalog_id} ${x.status}`).sort();
  assert.deepEqual(titles, ["R1-A available", "R3-A available", "R3-B available", "R3-C available"]);
  // The file changes between preview and import, keeping size and time: what was previewed is imported.
  const changing = join(dir, "changing.csv"), stamp = new Date("2020-01-01T00:00:00Z");
  const writeChanging = async (text, path = changing) => { await writeFile(path, text); await utimes(path, stamp, stamp); return (await stat(path)).size; };
  const previewedSize = await writeChanging("Titel;Inventarnr.;Notiz_ab\nVorschau;SAME-1;Keller\n");
  await ui.getByLabel("CSV file").setInputFiles(changing);
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("Vorschau", { exact: true }).waitFor();
  const changed = "Titel;Inventarnr.;Standort\nTauschen;SAME-2;Keller\n";
  assert.equal(await writeChanging(changed), previewedSize);
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Imported: 1/).waitFor();
  const previewed = (await page.evaluate(() => window.library.parity.listCatalog())).filter(x => x.catalog_id.startsWith("SAME-"));
  assert.deepEqual(previewed.map(x => [x.catalog_id, x.title, x.location]), [["SAME-1", "Vorschau", ""]]);
  // Imported input is saved input: leaving asks nothing.
  await page.keyboard.press("Control+f");
  await page.getByLabel("Search items").waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0);
  await openTool("CSV files");
  // A previewed but not imported file still is input that leaving would lose.
  await ui.getByLabel("CSV file").setInputFiles(changing);
  await ui.getByRole("button", { name: "Preview", exact: true }).click();
  await ui.getByText("Tauschen", { exact: true }).waitFor();
  await page.keyboard.press("Control+f");
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  // Another file with the name, size and time of the imported one is input all the same.
  await ui.getByRole("button", { name: "Import", exact: true }).click();
  await ui.getByText(/Imported: 1/).waitFor();
  const twin = join(await mkdtemp(join(dir, "twin-")), "changing.csv");
  assert.equal(await writeChanging(changed.replace("SAME-2", "SAME-3"), twin), previewedSize);
  await ui.getByLabel("CSV file").setInputFiles(twin);
  await page.keyboard.press("Control+f");
  await page.getByRole("dialog").waitFor({ timeout: 5000 });
  await page.keyboard.press("Escape");
  await openTool("Reports");
  await ui.locator(".parity-grid select").nth(1).selectOption(patron.id);
  await ui.getByRole("button", { name: "Show", exact: true }).click();
  await ui.getByText("Éva Müller", { exact: true }).waitFor();
  await ui.locator(".parity-grid select").first().selectOption("yearly");
  await ui.getByRole("button", { name: "Show", exact: true }).click();
  await ui.getByText("Monthly loans", { exact: true }).waitFor();
  await openTool("Settings");
  const savedBeforePreview = await page.evaluate(() => window.library.parity.getSettings());
  await ui.getByLabel("Inventory number format").fill("BOOK-{year}-{number:04d}");
  await ui.getByRole("button", { name: "Preview next inventory number" }).click();
  await ui.getByText(/^Next inventory number:/).waitFor();
  const previewText = await ui.locator('p[role="status"]').last().innerText();
  assert.match(previewText, /^Next inventory number: BOOK-\d{1,2}-\d{4}$/);
  const expectedId = previewText.replace("Next inventory number: ", "");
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
  await page.locator(".sidebar nav").getByRole("button", { name: "CSV-Dateien" }).click();
  await ui.getByLabel("CSV-Datei").setInputFiles({ name: "invalid.csv", mimeType: "text/csv", buffer: Buffer.from("Titel;Inventarnr.\n;BROKEN\n") });
  await ui.getByRole("button", { name: "Vorschau", exact: true }).click();
  await ui.getByText("Titel ist erforderlich.", { exact: true }).waitFor();
  // The export through the bridge; the screen is checked below.
  const chooseTarget = path => app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async (_window, options) => { globalThis.suggested = options.defaultPath; return path ? { canceled: false, filePath: path } : { canceled: true, filePath: "" }; };
  }, path);
  const exportThrough = (...args) => page.evaluate(args => window.library.parity.exportCsv(...args).catch(error => error.message), args);
  const localToday = await page.evaluate(() => { const now = new Date(); return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); });
  const saved = join(dir, "export.csv");
  await chooseTarget(saved);
  assert.equal(await exportThrough(false, "de"), "saved");
  assert.equal(await app.evaluate(() => globalThis.suggested), `minibiblio-katalog-${localToday}.csv`);
  const exported = await readFile(saved, "utf8");
  assert.ok(exported.startsWith('\uFEFF"Inventarnr.";"Titel";') && exported.includes('"Nummerntest"') && exported.includes('"MiniBiblio-CSV 1"'), exported);
  await chooseTarget(null);
  await rm(saved);
  assert.equal(await exportThrough(true, "en"), "cancelled");
  assert.equal(await app.evaluate(() => globalThis.suggested), `minibiblio-catalog-${localToday}.csv`);
  await assert.rejects(readFile(saved), { code: "ENOENT" });
  const count = (await page.evaluate(() => window.library.parity.listCatalog())).length;
  await chooseTarget(join(dir, "MiniBiblio.sqlite"));
  assert.match(await exportThrough(false, "de"), /ERR_SAVE_TARGET/);
  assert.equal((await page.evaluate(() => window.library.parity.listCatalog())).length, count);
  // A directory cannot be written as a file.
  await chooseTarget(dir);
  assert.match(await exportThrough(false, "de"), /ERR_FILE_WRITE/);
  await chooseTarget(saved);
  for (const args of [["yes", "de"], [false, "fr"], [false], [undefined, "de"]]) assert.match(await exportThrough(...args), /ERR_INPUT/, JSON.stringify(args));
  await assert.rejects(readFile(saved), { code: "ENOENT" });
  const importThrough = options => page.evaluate(options => window.library.parity.importCsv(new TextEncoder().encode("Titel;Inventarnr.;Ausgesondert am\nAlt;OLD-1;2020-01-31\n"), options).catch(error => error.message), options);
  for (const import_retired of ["true", 1, null]) assert.match(await importThrough({ duplicate_handling: "skip", default_language: "German", import_retired }), /ERR_INPUT/);
  assert.equal((await importThrough({ duplicate_handling: "skip", default_language: "German" })).skipped_count, 1);
  assert.equal((await importThrough({ duplicate_handling: "skip", default_language: "German", import_retired: true })).success_count, 1);
  // Past 16 MB the file is still saved, and said to be too large to come back.
  await page.evaluate(async () => {
    const item = { title: "Large", author: "", isbn: "", publisher: "", year: "", description: "x".repeat(1000000), genre: "", language: "German", location: "", type: "book", status: "available" };
    for (let index = 0; index < 17; index++) await window.library.parity.saveCatalog({ ...item });
  });
  assert.equal(await exportThrough(false, "de"), "too_large");
  assert.ok((await stat(saved)).size > 16 * 1024 * 1024);
  // The export on the screen: notice before the button, success, the too-large message, cancel, refusal and keyboard.
  await ui.getByText("Die Datei enthält nur Katalogdaten; Text in Katalogfeldern wird unverändert übernommen. Ein Import stellt Status, Aussonderung, Ausleihen und Cover nicht wieder her.", { exact: true }).waitFor();
  // A searched and filtered media list does not narrow the export.
  await page.locator(".sidebar nav").getByRole("button", { name: "Katalog", exact: true }).click();
  await page.getByLabel("Medien suchen").fill("Nummerntest");
  await page.getByLabel("Nur verfügbare Medien").check();
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.locator(".sidebar nav").getByRole("button", { name: "CSV-Dateien" }).click();
  await chooseTarget(saved);
  await ui.getByRole("button", { name: "Katalog exportieren", exact: true }).click();
  await ui.getByRole("status").getByText(/^CSV-Datei gespeichert\./).waitFor();
  const wholeCatalog = await page.evaluate(() => window.library.parity.listCatalog()), wholeFile = await readFile(saved, "utf8");
  assert.ok(wholeCatalog.length > 5);
  for (const entry of wholeCatalog) assert.ok(wholeFile.includes(`"${/^\d/.test(entry.catalog_id) ? "\t" : ""}${entry.catalog_id}";"${entry.title}"`), entry.title);
  await rm(saved);
  await page.getByRole("button", { name: "English", exact: true }).click();
  await ui.getByText("The file contains catalog data only", { exact: false }).waitFor();
  const include = ui.getByLabel("Include retired copies");
  const exportButton = ui.getByRole("button", { name: "Export catalog", exact: true });
  assert.equal(await include.isChecked(), false);
  await chooseTarget(saved);
  await exportButton.click();
  await ui.getByRole("status").getByText("CSV file saved. It is larger than 16 MB and cannot be imported again.", { exact: true }).waitFor();
  await page.evaluate(async () => { for (const item of await window.library.parity.listCatalog()) if (item.title === "Large") await window.library.parity.deleteCatalog(item.id); });
  await include.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await rm(saved);
  await page.keyboard.press("Enter");
  await ui.getByRole("status").getByText("CSV file saved.", { exact: true }).waitFor();
  assert.ok((await readFile(saved, "utf8")).includes('"Retired on";"Retirement reason";"MiniBiblio-CSV 1"'));
  await chooseTarget(null);
  await exportButton.click();
  await ui.getByRole("status").getByText("CSV file saved.", { exact: true }).waitFor({ state: "hidden" });
  assert.equal(await ui.getByRole("alert").count(), 0);
  await chooseTarget(join(dir, "MiniBiblio.sqlite"));
  await exportButton.click();
  await ui.getByRole("alert").getByText("The file cannot overwrite the library. Choose a different file.", { exact: true }).waitFor();
  await chooseTarget(dir);
  await exportButton.click();
  await ui.getByRole("alert").getByText("The file cannot be saved there. Choose a different location or name.", { exact: true }).waitFor();
  // A save dialog that fails leaves the screen and what was chosen on it.
  await app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => { throw new Error("no dialog"); }; });
  await exportButton.click();
  await ui.getByRole("alert").waitFor();
  assert.equal(await include.isChecked(), true);
  // While a slow export runs, staff can leave, and the late answer moves nothing.
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = () => new Promise(resolve => { globalThis.answer = () => resolve({ canceled: false, filePath: path }); }); }, saved);
  await rm(saved);
  await exportButton.click();
  assert.equal(await exportButton.isDisabled(), true);
  await page.locator(".sidebar nav").getByRole("button", { name: /Patrons/ }).click();
  await ui.getByRole("button", { name: "Add", exact: true }).waitFor();
  await app.evaluate(() => globalThis.answer());
  await page.waitForTimeout(500);
  await ui.getByRole("button", { name: "Add", exact: true }).waitFor();
  assert.ok((await stat(saved)).size > 0);
  console.log("Electron UI: DE/EN, catalog/patron create/edit/delete, CSV preview and duplicate skip/update, patron/yearly reports and settings save passed");
  console.log("Disposable data:", dir);
} finally { await app.close(); }
