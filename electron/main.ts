import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from "electron";
import { mkdirSync, openSync, fstatSync, readSync, closeSync, existsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { LibraryDatabase } from "./database";
import { validateLegacy } from "./legacy";
import { zoomLevel } from "./zoom";
import type { Catalog, Patron, Settings, ReportRequest } from "../src/domain";

protocol.registerSchemesAsPrivileged([{ scheme: "minibiblio", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.setName("MiniBiblio");
const testDir = process.env.MINIBIBLIO_TEST_DIR;
if (testDir) {
  const resolved = resolve(testDir);
  if (!resolved.startsWith(resolve(tmpdir()) + sep) || !resolved.slice(resolve(tmpdir()).length + 1).startsWith("minibiblio-test-")) {
    throw new Error("Test data directory must be a minibiblio-test-* directory under the OS temp directory.");
  }
  app.setPath("userData", resolved);
} else {
  // The staff profile is intentionally separate from the retired preview.
  // Preview data can only enter this profile through an explicitly selected backup.
  app.setPath("userData", join(app.getPath("appData"), "MiniBiblio"));
}
let database: LibraryDatabase | undefined;
let window: BrowserWindow | undefined;
let selectedExport: { bytes: Buffer; hash: string } | undefined;
const MAX_EXPORT = 64 * 1024 * 1024;
const MAX_CSV = 16 * 1024 * 1024;
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
function id(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value.length > 100) throw new Error("Ungültige Kennung.");
}
function object(value: unknown, fields: string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) throw new Error("Ungültige Eingabe.");
}
function stringFields(value: Record<string, unknown>, fields: string[], optional: string[] = []): void {
  for (const field of fields) if (!(optional.includes(field) && value[field] === undefined) && (typeof value[field] !== "string" || (value[field] as string).length > 1000000)) throw new Error("Ungültige Eingabe.");
}
function bytes(value: unknown): asserts value is Uint8Array {
  if (!(value instanceof Uint8Array) || value.byteLength > MAX_CSV) throw new Error("Ungültige CSV-Datei.");
}
function readBounded(path: string): Buffer {
  const fd = openSync(path, "r");
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_EXPORT) throw new Error("Ungültige Exportdatei.");
    const result = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < result.length) { const count = readSync(fd, result, offset, result.length - offset, offset); if (!count) throw new Error("Ungültige Exportdatei."); offset += count; }
    if (fstatSync(fd).size !== stat.size) throw new Error("Exportdatei wurde geändert.");
    return result;
  } finally { closeSync(fd); }
}
function checkpointForTests(checkpoint: string): void {
  if (!testDir || process.env.MINIBIBLIO_TEST_PAUSE_AT !== checkpoint) return;
  const marker = join(resolve(testDir), `${checkpoint}.reached`);
  const release = join(resolve(testDir), `${checkpoint}.release`);
  writeFileSync(marker, "checkpoint reached\n", { flag: "wx" });
  const wait = new Int32Array(new SharedArrayBuffer(4));
  while (!existsSync(release)) Atomics.wait(wait, 0, 0, 50);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(async () => {
    const root = resolve(app.getAppPath(), "dist");
    protocol.handle("minibiblio", request => {
      const url = new URL(request.url);
      if (url.hostname !== "app") return new Response("Not found", { status: 404 });
      const target = resolve(root, "." + decodeURIComponent(url.pathname));
      if (target !== root && !target.startsWith(root + sep)) return new Response("Forbidden", { status: 403 });
      return net.fetch(pathToFileURL(target === root ? join(root, "index.html") : target).toString());
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    const path = app.getPath("userData");
    mkdirSync(path, { recursive: true });
    database = new LibraryDatabase(join(path, "MiniBiblio.sqlite"), testDir ? checkpointForTests : undefined, Boolean(testDir));
    window = new BrowserWindow({
      width: 1440, height: 900, show: true,
      webPreferences: { preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false }
    });
    window.setMenu(null);
    window.webContents.on("before-input-event", (event, input) => {
      const level = zoomLevel(input, window!.webContents.getZoomLevel());
      if (level === undefined) return;
      event.preventDefault();
      window!.webContents.setZoomLevel(level);
    });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", event => event.preventDefault());
    const register = (channel: string, count: number, handler: (...args: unknown[]) => unknown) => {
      ipcMain.handle(channel, async (event, ...args: unknown[]) => {
        if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== "minibiblio://app/index.html") throw new Error("Untrusted IPC sender.");
        if (args.length !== count) throw new Error("Ungültige Eingabe.");
        try { return await handler(...args); }
        catch (error) {
          const message = error instanceof Error ? error.message : "";
          const code = message === "Cannot delete catalog item with loan history" || message === "Cannot delete patron with loan history" ? "ERR_HISTORY"
            : message === "Invalid catalog ID format" ? "ERR_FORMAT"
            : message === "Invalid CSV quoting" ? "ERR_CSV"
            : message.startsWith("UNIQUE constraint failed:") ? "ERR_DUPLICATE"
            : message.startsWith("Invalid ") ? "ERR_INPUT" : "ERR_REQUEST";
          throw new Error(code);
        }
      });
    };
    register("library:listBooks", 0, () => database!.listBooks());
    register("library:listPatrons", 0, () => database!.listPatrons());
    register("library:checkout", 3, (bookId, patronId, options) => {
      id(bookId); id(patronId);
      if (options === null) return database!.checkout(bookId, patronId);
      object(options, ["dueDays", "notes"]);
      if (!Number.isInteger(options.dueDays) || Number(options.dueDays) < 1 || Number(options.dueDays) > 365 || typeof options.notes !== "string" || options.notes.length > 10000) throw new Error("Ungültige Ausleihe.");
      return database!.checkout(bookId, patronId, options as { dueDays: number; notes: string });
    });
    register("library:returnBook", 2, (bookId, notes) => {
      id(bookId);
      if (typeof notes !== "string" || notes.length > 10000) throw new Error("Ungültige Rückgabe.");
      return database!.returnBook(bookId, notes);
    });
    register("library:extendLoan", 1, bookId => { id(bookId); return database!.extendLoan(bookId); });
    register("parity:listCatalog", 0, () => database!.listCatalog());
    register("parity:saveCatalog", 1, item => {
      const fields = ["id", "catalog_id", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "type", "status"];
      object(item, fields); stringFields(item, fields, ["id", "catalog_id"]); if (item.id !== undefined) id(item.id);
      return database!.saveCatalog(item as unknown as Catalog);
    });
    register("parity:deleteCatalog", 1, value => { id(value); return database!.parity.deleteCatalogItem(value); });
    register("parity:listPatrons", 0, () => database!.listParityPatrons());
    register("parity:savePatron", 1, patron => {
      const fields = ["id", "membership_id", "first_name", "last_name", "email", "phone", "address", "birthdate", "status"];
      object(patron, fields); stringFields(patron, fields, ["id", "membership_id"]); if (patron.id !== undefined) id(patron.id);
      return database!.savePatron(patron as unknown as Patron);
    });
    register("parity:deletePatron", 1, value => { id(value); return database!.parity.deletePatron(value); });
    register("parity:previewCsv", 1, value => { bytes(value); return database!.parity.previewCsv(value); });
    register("parity:importCsv", 2, (value, options) => {
      bytes(value); object(options, ["duplicate_handling", "default_language"]); stringFields(options, ["duplicate_handling", "default_language"]);
      if (options.duplicate_handling !== "skip" && options.duplicate_handling !== "update") throw new Error("Duplikate können nur übersprungen oder aktualisiert werden.");
      return database!.parity.importCsv(value, options.duplicate_handling, options.default_language as string);
    });
    register("parity:getReport", 1, value => {
      object(value, ["type", "patronId", "year"]);
      const request = value as unknown as ReportRequest;
      if (request.type === "patron") { id(request.patronId); return { type: "patron", ...database!.parity.patronLoanHistory(request.patronId) }; }
      if (request.type === "yearly" && Number.isInteger(request.year) && request.year >= 1 && request.year <= 9999) return { type: "yearly", ...database!.parity.yearlyStatistics(request.year) };
      throw new Error("Ungültiger Bericht.");
    });
    register("parity:getSettings", 0, () => database!.getSettings());
    register("parity:previewCatalogId", 1, value => {
      object(value, ["format", "last_number", "last_year", "default_period", "available_periods", "extension_period"]);
      if (typeof value.format !== "string" || value.format.length > 100) throw new Error("Invalid settings.");
      return database!.parity.previewCatalogId(new Date().getFullYear(), value as unknown as Settings);
    });
    register("parity:saveSettings", 1, value => {
      object(value, ["format", "last_number", "last_year", "default_period", "available_periods", "extension_period"]);
      if (typeof value.format !== "string" || value.format.length > 100 || !Array.isArray(value.available_periods) || value.available_periods.length > 100) throw new Error("Ungültige Einstellungen.");
      return database!.saveSettings(value as unknown as Settings);
    });
    register("library:backup", 0, async () => {
      const result = await dialog.showSaveDialog(window!, { title: "Create library backup", defaultPath: "minibiblio-backup.sqlite", filters: [{ name: "SQLite backup", extensions: ["sqlite"] }] });
      if (result.canceled || !result.filePath) return false;
      database!.backupTo(result.filePath); return true;
    });
    register("library:restore", 0, async () => {
      const result = await dialog.showOpenDialog(window!, { title: "Restore library backup", properties: ["openFile"], filters: [{ name: "SQLite backup", extensions: ["sqlite", "db", "bak"] }] });
      if (result.canceled || result.filePaths.length !== 1) return false;
      database!.restoreFrom(result.filePaths[0], Boolean(testDir && process.env.MINIBIBLIO_TEST_FAIL_RESTORE === "1")); return true;
    });
    register("legacy:choose", 0, async () => {
      selectedExport = undefined;
      const result = await dialog.showOpenDialog(window!, { properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }] });
      if (result.canceled || result.filePaths.length !== 1) return null;
      const content = readBounded(result.filePaths[0]);
      let parsed: unknown;
      try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content)); } catch { throw new Error("Ungültige Exportdatei."); }
      const validated = validateLegacy(parsed);
      if (validated.document) selectedExport = { bytes: content, hash: hash(content) };
      return validated.summary;
    });
    register("legacy:commit", 0, () => {
      const selected = selectedExport;
      if (!selected || hash(selected.bytes) !== selected.hash) throw new Error("Kein gültiger Export ausgewählt.");
      let parsed: unknown;
      try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(selected.bytes)); } catch { throw new Error("Ungültige Exportdatei."); }
      const validated = validateLegacy(parsed);
      if (!validated.document || hash(selected.bytes) !== selected.hash) throw new Error("Ungültige Exportdatei.");
      database!.backupForImport();
      database!.replaceLegacy(validated.document);
      selectedExport = undefined;
      return validated.summary;
    });
    await window.loadURL("minibiblio://app/index.html");
  }).catch(error => {
    console.error("Could not start circulation preview.");
    dialog.showErrorBox("MiniBiblio", "Die Bibliothek konnte nicht geöffnet werden. Prüfe die Datenbank und versuche es erneut.\nThe library could not be opened. Check the database and try again.");
    app.quit();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => database?.close());
}
