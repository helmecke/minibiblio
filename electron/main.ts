import { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } from "electron";
import { appendFileSync, mkdirSync, openSync, fstatSync, readSync, closeSync, existsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { openLibrary } from "./database";
import { clearFolder, readSelection, suggestedName, writeForOpening } from "./files";
import { summaryHtml } from "./summary-html";
import { labelHtml } from "./label-html";
import { isStart, labelKinds, planLabels, sheetById, type LabelKind } from "../src/labels";
import { translate } from "../src/i18n";
import { allowedAddress, createLookup, type Fetch } from "./lookup";
import { createDnbPictures, pictureType } from "./covers";
import { lookupSource, recordedAnswers } from "./recorded-lookup";
import { sessionFetch } from "./session-fetch";
import { validateLegacy } from "./legacy";
import { zoomLevel } from "./zoom";
import { editFields, type EditChanges, type EditItem } from "../src/edit-several";
import { isLoanDays, LibraryError, localDate, MAX_COVER_BYTES, MAX_CSV_BYTES } from "../src/domain";
import { normalizeIsbn, toIsbn13 } from "../src/isbn-lookup";
import type { Scope } from "../src/stocktake";
import type { CatalogInput, ErrorCode, Patron, Settings, ReportRequest } from "../src/domain";
import { MAX_COPIES, MAX_FILE_BYTES, type DonationChange, type DonationInput, type InvoiceInput, type MoneyInput, type RetireInput } from "../src/acquisitions";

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
let database: ReturnType<typeof openLibrary> | undefined;
let window: BrowserWindow | undefined;
let selectedExport: { bytes: Buffer; hash: string } | undefined;
/** The page being printed, served from memory only while its hidden window loads it. */
let printPage: string | undefined;
const MAX_EXPORT = 64 * 1024 * 1024;
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
function id(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value.length > 100) throw new LibraryError("ERR_INPUT");
}
function object(value: unknown, fields: string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) throw new LibraryError("ERR_INPUT");
}
function stringFields(value: Record<string, unknown>, fields: string[], optional: string[] = []): void {
  for (const field of fields) if (!(optional.includes(field) && value[field] === undefined) && (typeof value[field] !== "string" || (value[field] as string).length > 1000000)) throw new LibraryError("ERR_INPUT");
}
function integer(value: unknown): asserts value is number {
  if (!Number.isSafeInteger(value)) throw new LibraryError("ERR_INPUT");
}
function list(value: unknown): asserts value is unknown[] {
  if (!Array.isArray(value) || value.length > MAX_COPIES) throw new LibraryError("ERR_INPUT");
}
/** The shape of a cover to save. The rules for its contents live with the records. */
function coverFields(value: unknown): void {
  const fields = (value as { source?: unknown } | null)?.source === "dnb" ? ["source", "isbn"] : ["source", "image"];
  object(value, fields);
  // The length of a picture of the largest permitted size as base64.
  for (const field of fields) if (typeof value[field] !== "string" || (value[field] as string).length > Math.ceil(MAX_COVER_BYTES / 3) * 4) throw new LibraryError("ERR_INPUT");
}
/** A form line names an existing copy or describes a new one. */
function copyReference(line: Record<string, unknown>): void {
  if ((line.itemId === undefined) === (line.copy === undefined)) throw new LibraryError("ERR_INPUT");
  if (line.copy === undefined) { id(line.itemId); return; }
  const fields = ["title", "author", "type", "isbn", "publisher", "year", "language"];
  object(line.copy, [...fields, "cover"]); stringFields(line.copy, fields);
  if (line.copy.cover !== undefined) coverFields(line.copy.cover);
}
function bytes(value: unknown): asserts value is Uint8Array {
  if (!(value instanceof Uint8Array) || value.byteLength > MAX_CSV_BYTES) throw new LibraryError("ERR_INPUT");
}
function readBounded(path: string, max = MAX_EXPORT, tooLarge: ErrorCode = "ERR_INPUT"): Buffer {
  const fd = openSync(path, "r");
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new LibraryError("ERR_INPUT");
    if (stat.size > max) throw new LibraryError(tooLarge);
    const result = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < result.length) { const count = readSync(fd, result, offset, result.length - offset, offset); if (!count) throw new LibraryError("ERR_INPUT"); offset += count; }
    if (fstatSync(fd).size !== stat.size) throw new LibraryError("ERR_INPUT");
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
/**
 * The only way out to the internet: a session held in memory, without cache or cookies, that reaches nothing but the
 * permitted services. In a test profile all is refused, unless `lookupSource` finds recorded answers, which take the
 * network's place, or the choice of the network itself.
 */
function lookupFetch(): Fetch {
  const network = session.fromPartition("lookup", { cache: false });
  const { recordings, refuseAll } = lookupSource(testDir, process.env.MINIBIBLIO_TEST_LOOKUP);
  // Redirects pass here too, under the id of the request they belong to.
  const asked = new Map<number, string>();
  network.webRequest.onBeforeRequest((details, callback) => {
    const first = asked.get(details.id) ?? details.url;
    asked.set(details.id, first);
    callback({ cancel: refuseAll || !allowedAddress(details.url, first) });
  });
  network.webRequest.onCompleted(details => { asked.delete(details.id); });
  network.webRequest.onErrorOccurred(details => { asked.delete(details.id); });
  network.setUserAgent("MiniBiblio", "en");
  if (recordings) {
    const answers = recordedAnswers(recordings);
    network.protocol.handle("https", async request => {
      for (let url = request.url; ;) {
        appendFileSync(join(resolve(testDir!), "lookup-requests.log"), `${JSON.stringify({ method: request.method, url })}\n`);
        const response = await answers(url, { signal: request.signal });
        // An intercepted redirect would keep its status, so a permitted one is followed here. Any other is left to
        // the network stack, where the filter has to stop it.
        const location = response.headers.get("location");
        if (!location || !allowedAddress(location, request.url)) return response;
        url = location;
      }
    });
  }
  return sessionFetch(network);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  /** Copies written for opening. One folder per profile, so that each run clears only its own. */
  const openedFiles = () => join(app.getPath("temp"), `minibiblio-files-${hash(Buffer.from(app.getPath("userData"))).slice(0, 16)}`);
  let printing: Promise<unknown> = Promise.resolve();
  /** One job at a time: they share the address their page is served from. */
  function printPdf(html: string, margins?: Electron.Margins): Promise<Buffer> {
    const job = () => print(html, margins);
    const result = printing.then(job, job);
    printing = result;
    return result;
  }
  /** Nothing is made or written for a window that staff have closed. */
  function refuseWhenClosed(): void {
    if (window?.isDestroyed()) throw new LibraryError("ERR_REQUEST");
  }
  /** Prints in a window of its own that runs no script and has no bridge. */
  async function print(html: string, margins?: Electron.Margins): Promise<Buffer> {
    refuseWhenClosed();
    printPage = html;
    const printer = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
    try {
      await printer.loadURL("minibiblio://app/summary.html");
      const pdf = await printer.webContents.printToPDF({ pageSize: "A4", preferCSSPageSize: true, ...(margins && { margins }) });
      refuseWhenClosed();
      return pdf;
    } finally { printPage = undefined; printer.destroy(); }
  }
  app.on("second-instance", () => { if (window && !window.isDestroyed()) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(async () => {
    const root = resolve(app.getAppPath(), "dist");
    const fetch = lookupFetch();
    const dnbPicture = createDnbPictures(fetch);
    /** `cover/item` is the cover of a medium, `cover/dnb` the preview of one that is not saved yet. */
    async function cover(kind: string, key: string): Promise<Response> {
      let image: Uint8Array | null | undefined, isbn: string | undefined;
      if (kind === "item") {
        const stored = database?.library.cover(key);
        image = stored?.image;
        isbn = stored?.isbn ?? undefined;
      } else isbn = normalizeIsbn(key);
      if (!image && isbn) image = await dnbPicture(toIsbn13(isbn));
      // Nothing may keep a copy: a picture of the German National Library must not reach the disk.
      return image ? new Response(new Uint8Array(image), { headers: { "content-type": pictureType(image), "cache-control": "no-store" } })
        : new Response("Not found", { status: 404 });
    }
    protocol.handle("minibiblio", request => {
      const url = new URL(request.url);
      if (url.hostname !== "app") return new Response("Not found", { status: 404 });
      if (url.pathname === "/summary.html") {
        return printPage === undefined ? new Response("Not found", { status: 404 })
          : new Response(printPage, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
      }
      const picture = /^\/cover\/(item|dnb)\/([^/]+)$/.exec(url.pathname);
      if (picture) return cover(picture[1], decodeURIComponent(picture[2]));
      const target = resolve(root, "." + decodeURIComponent(url.pathname));
      if (target !== root && !target.startsWith(root + sep)) return new Response("Forbidden", { status: 403 });
      return net.fetch(pathToFileURL(target === root ? join(root, "index.html") : target).toString());
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    const path = app.getPath("userData");
    mkdirSync(path, { recursive: true });
    clearFolder(openedFiles());
    database = openLibrary(join(path, "MiniBiblio.sqlite"), testDir ? checkpointForTests : undefined, Boolean(testDir));
    window = new BrowserWindow({
      width: 1440, height: 900, show: true,
      webPreferences: { preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false }
    });
    window.setMenu(null);
    // A hidden print window must not keep the application running.
    window.on("closed", () => app.quit());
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
        if (args.length !== count) throw new LibraryError("ERR_INPUT");
        try { return await handler(...args); }
        catch (error) {
          // Only the code crosses to the renderer: messages of unexpected errors can carry row values.
          throw new Error(error instanceof LibraryError ? error.code : "ERR_REQUEST");
        }
      });
    };
    const lookup = createLookup(fetch);
    register("lookup:find", 1, isbn => {
      if (typeof isbn !== "string" || isbn.length > 100) throw new LibraryError("ERR_INPUT");
      return lookup.find(isbn);
    });
    const library = database.library, backups = database.backups, acquisitions = database.acquisitions, stocktakes = database.stocktakes;
    register("library:listBooks", 0, () => library.listBooks());
    register("library:listPatrons", 0, () => library.listBorrowers());
    register("library:checkout", 3, (bookId, patronId, options) => {
      id(bookId); id(patronId);
      if (options === null) return library.checkout(bookId, patronId);
      object(options, ["dueDays", "notes"]);
      if (!isLoanDays(options.dueDays)) throw new LibraryError("ERR_PERIOD");
      return library.checkout(bookId, patronId, options as { dueDays: number; notes: string });
    });
    register("library:returnBook", 2, (bookId, notes) => { id(bookId); return library.returnBook(bookId, notes as string); });
    register("library:undoReturn", 1, returnId => { id(returnId); return library.undoReturn(returnId); });
    register("library:checkoutMany", 3, (bookIds, patronId, options) => {
      list(bookIds); for (const bookId of bookIds) id(bookId);
      id(patronId); object(options, ["dueDays", "notes"]);
      if (!isLoanDays(options.dueDays)) throw new LibraryError("ERR_PERIOD");
      return library.checkoutMany(bookIds as string[], patronId, options as { dueDays: number; notes: string });
    });
    register("library:listPatronLoans", 1, patronId => { id(patronId); return library.listPatronLoans(patronId); });
    register("library:extendLoan", 1, bookId => { id(bookId); return library.extendLoan(bookId); });
    register("parity:listCatalog", 0, () => library.listCatalog());
    register("parity:saveCatalog", 1, item => {
      const fields = ["id", "catalog_id", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "type", "status"];
      // Left out, a shelving detail stays as it is.
      const shelving = ["call_number", "min_age", "series", "series_volume"];
      object(item, [...fields, ...shelving, "cover", "coverFrom"]); stringFields(item, [...fields, ...shelving], ["id", "catalog_id", ...shelving]); if (item.id !== undefined) id(item.id);
      if (item.coverFrom !== undefined) id(item.coverFrom);
      if (item.cover !== undefined && item.cover !== null) coverFields(item.cover);
      return library.saveCatalog(item as unknown as CatalogInput);
    });
    register("parity:deleteCatalog", 1, value => { id(value); return library.deleteCatalog(value); });
    register("parity:editMany", 2, (items, changes) => {
      object(changes, [...editFields]);
      // Without the cap of `list`: a clean-up of the collection must not be split.
      if (!Array.isArray(items)) throw new LibraryError("ERR_INPUT");
      for (const item of items) { object(item, ["id", "before"]); id(item.id); object(item.before, [...editFields]); }
      return library.editMany(items as EditItem[], changes as EditChanges);
    });
    register("parity:listPatrons", 0, () => library.listPatrons());
    register("parity:savePatron", 1, patron => {
      const fields = ["id", "membership_id", "first_name", "last_name", "email", "phone", "address", "birthdate", "status"];
      object(patron, fields); stringFields(patron, fields, ["id", "membership_id"]); if (patron.id !== undefined) id(patron.id);
      return library.savePatron(patron as unknown as Patron);
    });
    register("parity:deletePatron", 1, value => { id(value); return library.deletePatron(value); });
    register("parity:previewCsv", 1, value => { bytes(value); return library.previewCsv(value); });
    register("parity:importCsv", 2, (value, options) => {
      bytes(value); object(options, ["duplicate_handling", "default_language", "import_retired"]); stringFields(options, ["duplicate_handling", "default_language"]);
      if (options.duplicate_handling !== "skip" && options.duplicate_handling !== "update") throw new LibraryError("ERR_INPUT");
      if (options.import_retired !== undefined && typeof options.import_retired !== "boolean") throw new LibraryError("ERR_INPUT");
      return library.importCsv(value, options.duplicate_handling, options.default_language as string, options.import_retired);
    });
    register("parity:exportCsv", 2, async (includeRetired, language) => {
      if (typeof includeRetired !== "boolean" || (language !== "de" && language !== "en")) throw new LibraryError("ERR_INPUT");
      const name = `minibiblio-${language === "de" ? "katalog" : "catalog"}-${localDate(new Date())}.csv`;
      const result = await dialog.showSaveDialog(window!, { defaultPath: name, filters: [{ name: "CSV", extensions: ["csv"] }] });
      if (result.canceled || !result.filePath) return "cancelled";
      const content = library.exportCsv(includeRetired, language);
      backups.writeOutside(result.filePath, content);
      // Saved all the same, but staff are told that it cannot come back.
      return content.length > MAX_CSV_BYTES ? "too_large" : "saved";
    });
    register("parity:getReport", 1, value => {
      object(value, ["type", "patronId", "year"]);
      if (value.type === "patron") id(value.patronId);
      return library.getReport(value as unknown as ReportRequest);
    });
    register("parity:getSettings", 0, () => library.getSettings());
    const settingsFields = ["format", "last_number", "last_year", "default_period", "available_periods", "extension_period"];
    register("parity:previewCatalogId", 1, value => {
      object(value, settingsFields);
      if (typeof value.format !== "string" || value.format.length > 100) throw new LibraryError("ERR_INPUT");
      return library.previewCatalogId(new Date().getFullYear(), value as unknown as Settings);
    });
    register("parity:saveSettings", 1, value => {
      object(value, settingsFields);
      if (typeof value.format !== "string" || value.format.length > 100 || !Array.isArray(value.available_periods) || value.available_periods.length > 100) throw new LibraryError("ERR_INPUT");
      return library.saveSettings(value as unknown as Settings);
    });
    register("library:backup", 1, async language => {
      if (language !== "de" && language !== "en") throw new LibraryError("ERR_INPUT");
      const result = await dialog.showSaveDialog(window!, { title: translate(language, "backup"), defaultPath: "minibiblio-backup.sqlite", filters: [{ name: translate(language, "sqliteBackup"), extensions: ["sqlite"] }] });
      if (result.canceled || !result.filePath) return false;
      backups.saveTo(result.filePath); return true;
    });
    register("library:restore", 1, async language => {
      if (language !== "de" && language !== "en") throw new LibraryError("ERR_INPUT");
      const result = await dialog.showOpenDialog(window!, { title: translate(language, "restore"), properties: ["openFile"], filters: [{ name: translate(language, "sqliteBackup"), extensions: ["sqlite", "db", "bak"] }] });
      if (result.canceled || result.filePaths.length !== 1) return false;
      backups.restoreFrom(result.filePaths[0], Boolean(testDir && process.env.MINIBIBLIO_TEST_FAIL_RESTORE === "1"));
      library.forgetReturns();
      return true;
    });
    register("acquisitions:overview", 0, () => acquisitions.overview());
    register("acquisitions:saveInvoice", 1, invoice => {
      object(invoice, ["id", "supplier", "date", "shipping", "note", "lines"]); stringFields(invoice, ["id", "supplier", "date", "note"], ["id"]); if (invoice.id !== undefined) id(invoice.id);
      integer(invoice.shipping); list(invoice.lines);
      for (const line of invoice.lines) { object(line, ["itemId", "copy", "price"]); copyReference(line); integer(line.price); }
      return acquisitions.saveInvoice(invoice as unknown as InvoiceInput);
    });
    register("acquisitions:deleteInvoice", 1, value => { id(value); return acquisitions.deleteInvoice(value); });
    register("acquisitions:addDonations", 1, donations => {
      object(donations, ["date", "donor", "items"]); stringFields(donations, ["date", "donor"]); list(donations.items);
      for (const item of donations.items) { object(item, ["itemId", "copy"]); copyReference(item); }
      return acquisitions.addDonations(donations as unknown as DonationInput);
    });
    register("acquisitions:updateDonation", 1, donation => {
      object(donation, ["itemId", "date", "donor"]); stringFields(donation, ["itemId", "date", "donor"]); id(donation.itemId);
      return acquisitions.updateDonation(donation as unknown as DonationChange);
    });
    register("acquisitions:removeDonation", 1, value => { id(value); return acquisitions.removeDonation(value); });
    register("acquisitions:retire", 1, retirement => {
      object(retirement, ["itemIds", "date", "reason", "note"]); stringFields(retirement, ["date", "reason", "note"]); list(retirement.itemIds);
      for (const itemId of retirement.itemIds) id(itemId);
      return acquisitions.retire(retirement as unknown as RetireInput);
    });
    register("acquisitions:undoRetirement", 1, value => { id(value); return acquisitions.undoRetirement(value); });
    register("acquisitions:saveMoney", 1, entry => {
      object(entry, ["id", "kind", "date", "amount", "donor", "note"]); stringFields(entry, ["id", "kind", "date", "donor", "note"], ["id"]); if (entry.id !== undefined) id(entry.id);
      integer(entry.amount);
      return acquisitions.saveMoney(entry as unknown as MoneyInput);
    });
    register("acquisitions:deleteMoney", 1, value => { id(value); return acquisitions.deleteMoney(value); });
    register("acquisitions:addFiles", 1, async invoiceId => {
      id(invoiceId);
      const result = await dialog.showOpenDialog(window!, { properties: ["openFile", "multiSelections"] });
      if (result.canceled || !result.filePaths.length) return false;
      acquisitions.addFiles(invoiceId, readSelection(result.filePaths, path => readBounded(path, MAX_FILE_BYTES, "ERR_FILE_SIZE")));
      return true;
    });
    register("acquisitions:openFile", 1, async fileId => {
      id(fileId);
      const file = acquisitions.file(fileId);
      // openPath reports failure as a non-empty string.
      if (await shell.openPath(writeForOpening(openedFiles(), file.name, file.content))) throw new LibraryError("ERR_FILE_OPEN");
    });
    register("acquisitions:saveFile", 1, async fileId => {
      id(fileId);
      const file = acquisitions.file(fileId);
      const result = await dialog.showSaveDialog(window!, { defaultPath: suggestedName(file.name) });
      if (result.canceled || !result.filePath) return false;
      backups.writeOutside(result.filePath, file.content); return true;
    });
    register("acquisitions:deleteFile", 1, value => { id(value); return acquisitions.deleteFile(value); });
    register("acquisitions:exportSummary", 2, async (year, language) => {
      integer(year);
      if (language !== "de" && language !== "en") throw new LibraryError("ERR_INPUT");
      const html = summaryHtml(acquisitions.summary(year), language);
      const result = await dialog.showSaveDialog(window!, { defaultPath: `minibiblio-${year}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (result.canceled || !result.filePath) return false;
      backups.writeOutside(result.filePath, await printPdf(html)); return true;
    });
    register("stocktake:overview", 0, () => stocktakes.overview());
    register("stocktake:start", 1, scope => {
      object(scope, ["kind", "value"]); stringFields(scope, ["kind", "value"]);
      return stocktakes.start(scope as unknown as Scope);
    });
    // An entry reaches the rules as typed: a number can begin with a space.
    register("stocktake:scan", 2, (runId, entry) => { id(runId); stringFields({ entry }, ["entry"]); return stocktakes.scan(runId, entry as string); });
    register("stocktake:missing", 1, value => { id(value); return stocktakes.missing(value); });
    register("stocktake:remove", 2, (runId, entry) => { id(runId); stringFields({ entry }, ["entry"]); return stocktakes.remove(runId, entry as string); });
    register("stocktake:finish", 2, (runId, itemIds) => {
      id(runId);
      // Without the cap of `list`: only retiring is limited, and only copies not yet seen are accepted.
      if (!Array.isArray(itemIds)) throw new LibraryError("ERR_INPUT");
      for (const itemId of itemIds) id(itemId);
      return stocktakes.finish(runId, itemIds as string[]);
    });
    register("stocktake:cancel", 1, runId => { id(runId); return stocktakes.cancel(runId); });
    register("labels:open", 1, async value => {
      object(value, ["itemIds", "kind", "sheet", "start", "outlines"]);
      const { itemIds, kind, start, outlines } = value;
      // Without the cap of `list`: only retiring is limited.
      if (!Array.isArray(itemIds) || !itemIds.length) throw new LibraryError("ERR_INPUT");
      for (const itemId of itemIds) id(itemId);
      if (new Set(itemIds).size !== itemIds.length) throw new LibraryError("ERR_INPUT");
      const sheet = sheetById(value.sheet as string);
      if (!labelKinds.includes(kind as LabelKind) || !sheet || !isStart(sheet, start as number) || typeof outlines !== "boolean") throw new LibraryError("ERR_INPUT");
      // All text on a label comes from the records, so that none is out of date.
      const records = new Map(library.listBooks().map(book => [book.id, book]));
      const copies = (itemIds as string[]).map(itemId => {
        const book = records.get(itemId);
        if (!book) throw new LibraryError("ERR_NOT_FOUND");
        if (book.retirement) throw new LibraryError("ERR_RETIRED");
        return book;
      });
      const { labels } = planLabels(copies, kind as LabelKind, sheet);
      if (!labels.length) throw new LibraryError("ERR_INPUT");
      const pdf = await printPdf(labelHtml(labels, kind as LabelKind, sheet, start as number, outlines), { top: 0, bottom: 0, left: 0, right: 0 });
      // openPath reports failure as a non-empty string.
      if (await shell.openPath(writeForOpening(openedFiles(), "labels.pdf", pdf, "labels"))) throw new LibraryError("ERR_FILE_OPEN");
    });
    register("acquisitions:closeYear", 1, year => { integer(year); return acquisitions.closeYear(year); });
    register("acquisitions:reopenYear", 1, year => { integer(year); return acquisitions.reopenYear(year); });
    register("legacy:choose", 0, async () => {
      selectedExport = undefined;
      const result = await dialog.showOpenDialog(window!, { properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }] });
      if (result.canceled || result.filePaths.length !== 1) return null;
      const content = readBounded(result.filePaths[0]);
      let parsed: unknown;
      try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content)); } catch { throw new LibraryError("ERR_INPUT"); }
      const validated = validateLegacy(parsed);
      if (validated.document) selectedExport = { bytes: content, hash: hash(content) };
      return validated.summary;
    });
    register("legacy:commit", 0, () => {
      const selected = selectedExport;
      if (!selected || hash(selected.bytes) !== selected.hash) throw new LibraryError("ERR_INPUT");
      let parsed: unknown;
      try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(selected.bytes)); } catch { throw new LibraryError("ERR_INPUT"); }
      const validated = validateLegacy(parsed);
      if (!validated.document || hash(selected.bytes) !== selected.hash) throw new LibraryError("ERR_INPUT");
      backups.beforeImport();
      library.replaceLegacy(validated.document);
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
  // Closing the last window and the closed main window both ask to quit; the database closes once.
  app.on("before-quit", () => { database?.close(); database = undefined; clearFolder(openedFiles()); });
}
