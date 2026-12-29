import { _electron as electron, chromium } from "playwright";
import { build } from "esbuild";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

// Electron on an isolated profile with made-up media. The PDF viewer and save dialogs are replaced.
const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const screenshots = process.env.MINIBIBLIO_SCREENSHOTS ?? join(dir, "screenshots");
await mkdir(screenshots, { recursive: true });
const { getDocument, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");

// The patterns only, to read the bars of the PDF back into text.
const bundle = join(dir, "code128.cjs");
await build({ entryPoints: ["electron/code128.ts"], outfile: bundle, platform: "node", format: "cjs", bundle: true });
const { patterns } = createRequire(import.meta.url)(bundle);

/** The measurements of the design, written here again so that a wrong preset cannot prove itself. */
const sheets = {
  "4270": { columns: 5, rows: 13, width: 38.1, height: 21.2, left: 9.75, top: 10.7, gap: 0 },
  "4272": { columns: 4, rows: 11, width: 48.26, height: 25.4, left: 8.48, top: 8.8, gap: 0 },
  "4677": { columns: 3, rows: 7, width: 63.5, height: 38.1, left: 7.21, top: 15.15, gap: 2.54 },
  "4464": { columns: 3, rows: 8, width: 70, height: 37.125, left: 0, top: 0, gap: 0 }
};
const positions = sheet => sheets[sheet].columns * sheets[sheet].rows;
/** The label area of a position counted from 0 across all pages. */
function area(sheet, slot) {
  const { columns, width, height, left, top, gap } = sheets[sheet];
  const onPage = slot % positions(sheet);
  return { page: Math.floor(slot / positions(sheet)), x: left + (onPage % columns) * (width + gap), y: top + Math.floor(onPage / columns) * height, width, height };
}
const near = (actual, expected, what, tolerance = 0.1) => assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} mm instead of ${expected} mm`);

/** The pages of a PDF: their size, filled and stroked rectangles and texts, in mm from the top left. */
async function readPdf(path) {
  const task = getDocument({ data: new Uint8Array(await readFile(path)), useSystemFonts: true });
  const document = await task.promise;
  const pages = [];
  const mm = 25.4 / 72;
  const multiply = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  for (let number = 1; number <= document.numPages; number++) {
    const page = await document.getPage(number);
    const [, , right, bottom] = page.view;
    const operators = await page.getOperatorList();
    const fills = [], strokes = [];
    let matrix = [1, 0, 0, 1, 0, 0];
    const stack = [];
    for (const [index, operator] of operators.fnArray.entries()) {
      const args = operators.argsArray[index];
      if (operator === OPS.save) stack.push(matrix);
      else if (operator === OPS.restore) matrix = stack.pop();
      else if (operator === OPS.transform) matrix = multiply(matrix, args);
      else if (operator === OPS.paintFormXObjectBegin) { stack.push(matrix); if (args[0]) matrix = multiply(matrix, args[0]); }
      else if (operator === OPS.paintFormXObjectEnd) matrix = stack.pop();
      else if (operator === OPS.constructPath && [OPS.fill, OPS.eoFill, OPS.stroke].includes(args[0])) {
        const [x0, y0, x1, y1] = args[2];
        const corners = [[x0, y0], [x1, y1]].map(([x, y]) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]]);
        const xs = corners.map(corner => corner[0] * mm), ys = corners.map(corner => (bottom - corner[1]) * mm);
        const rect = { x: Math.min(...xs), y: Math.min(...ys), width: Math.abs(xs[1] - xs[0]), height: Math.abs(ys[1] - ys[0]) };
        // The white page itself is not of interest.
        if (rect.width < 200) (args[0] === OPS.stroke ? strokes : fills).push(rect);
      }
    }
    const texts = (await page.getTextContent()).items.filter(item => item.str.trim())
      .map(item => ({ text: item.str, x: item.transform[4] * mm, y: (bottom - item.transform[5]) * mm, width: item.width * mm, size: item.height * mm }));
    pages.push({ width: right * mm, height: bottom * mm, fills, strokes, texts });
  }
  await task.destroy();
  return pages;
}
const inside = (area, x, y) => x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
/** What the bars within an area read, decoded from their positions and widths alone. */
function scan(page, where) {
  const bars = page.fills.filter(rect => inside(where, rect.x + rect.width / 2, rect.y + rect.height / 2)).sort((a, b) => a.x - b.x);
  assert.ok(bars.length, "there are bars");
  const module = Math.min(...bars.map(bar => bar.width));
  const widths = bars.flatMap((bar, index) => [
    ...(index ? [Math.round((bar.x - bars[index - 1].x - bars[index - 1].width) / module)] : []), Math.round(bar.width / module)
  ]).join("");
  const values = widths.slice(0, -7).match(/.{6}/g).map(pattern => patterns.indexOf(pattern));
  assert.equal(widths.slice(-7), patterns[106]);
  assert.equal(values[0], 104);
  assert.equal(values.at(-1), values.slice(1, -1).reduce((sum, value, index) => sum + value * (index + 1), 104) % 103, "checksum");
  return { text: values.slice(1, -1).map(value => String.fromCharCode(value + 32)).join(""), module, bars };
}

let app, page;
async function launch(profile = dir) {
  app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: profile } });
  page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  await page.locator(".search input").waitFor();
  await page.setViewportSize({ width: 1366, height: 688 });
  await stubOpener("");
}
const stubOpener = result => app.evaluate(({ shell }, result) => { globalThis.opened ??= []; shell.openPath = async path => { globalThis.opened.push(path); return result; }; }, result);
const opened = () => app.evaluate(() => globalThis.opened);
/** Adds copies with these inventory numbers, which only an import can choose, and returns their record ids. */
const add = copies => page.evaluate(async copies => {
  const cell = value => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const fields = ["catalog_id", "title", "call_number", "genre", "location", "language", "min_age"];
  const lines = copies.map(copy => [...fields.map(field => copy[field]), ""].map(cell).join(";"));
  await window.library.parity.importCsv(new TextEncoder().encode(["catalog_id;title;call number;category;location;language;recommended from (age);MiniBiblio-CSV 1", ...lines].join("\r\n")), { duplicate_handling: "skip", default_language: "German" });
  const ids = new Map((await window.library.listBooks()).map(book => [book.catalogId, book.id]));
  return copies.map(copy => ids.get(copy.catalog_id));
}, copies);
const request = (itemIds, kind, sheet, rest = {}) => ({ itemIds, kind, sheet, start: 1, outlines: false, ...rest });
const open = labels => page.evaluate(labels => window.library.openLabels(labels), labels);
/** Makes the PDF and returns its file. */
async function make(labels) {
  const before = (await opened()).length;
  await open(labels);
  const paths = await opened();
  assert.equal(paths.length, before + 1);
  assert.equal(basename(paths.at(-1)), "labels.pdf");
  return paths.at(-1);
}
const refused = async (labels, code) => {
  const before = (await opened()).length;
  await assert.rejects(open(labels), new RegExp(code), `${code}: ${JSON.stringify(labels)?.slice(0, 200)}`);
  assert.equal((await opened()).length, before, "nothing is opened");
};

const long = "Die außerordentlich lange Geschichte von Ärger, Öfen und Übermut in einem Dorf, dessen Namen niemand mehr weiß & <niemand> sucht";
const media = {};
async function seed() {
  // One more than the largest sheet holds, in the order of their numbers.
  const many = Array.from({ length: 66 }, (_, index) => ({ catalog_id: `${index + 1}/2001`, title: `Buch ${index + 1}`, call_number: `R${index + 1}` }));
  media.many = await add(many);
  media.numbers = many.map(copy => copy.catalog_id);
}

/** Every sheet: pages of A4 without a blank one, outlines where the die puts the labels, text within its own label. */
async function geometry() {
  for (const sheet of Object.keys(sheets)) {
    const count = positions(sheet) + 1, ids = media.many.slice(0, count), numbers = media.numbers.slice(0, count);
    for (const kind of ["spine", "barcode"]) {
      const start = kind === "spine" ? 1 : 3;
      const pages = await readPdf(await make(request(ids, kind, sheet, { start, outlines: true })));
      assert.equal(pages.length, Math.ceil((start - 1 + count) / positions(sheet)), `${sheet} ${kind}: no extra page`);
      for (const [index, made] of pages.entries()) {
        // Chromium rounds paper to 1/300 inch, so A4 comes out 0.11 mm narrower.
        near(made.width, 210, `${sheet} width`, 0.12);
        near(made.height, 297, `${sheet} height`, 0.12);
        assert.ok(made.texts.length, "no blank page");
        // Every position of each sheet is outlined, unused ones too.
        assert.equal(made.strokes.length, positions(sheet), `${sheet} page ${index + 1}`);
        made.strokes.sort((a, b) => a.y - b.y || a.x - b.x);
        for (const [position, outline] of made.strokes.entries()) {
          const where = area(sheet, position);
          near(outline.x, where.x + 0.05, `${sheet} ${position} left`);
          near(outline.y, where.y + 0.05, `${sheet} ${position} top`);
          near(outline.width, where.width - 0.1, `${sheet} ${position} width`);
          near(outline.height, where.height - 0.1, `${sheet} ${position} height`);
        }
      }
      for (const [index, number] of numbers.entries()) {
        const where = area(sheet, start - 1 + index), made = pages[where.page];
        const wanted = kind === "spine" ? `R${index + 1}` : number;
        const texts = made.texts.filter(text => inside(where, text.x + text.width / 2, text.y));
        assert.deepEqual(texts.map(text => text.text).sort(), (kind === "spine" ? [wanted] : [`Buch ${index + 1}`, number]).sort(), `${sheet} ${kind} label ${index + 1}`);
        for (const text of texts) assert.ok(text.x >= where.x && text.x + text.width <= where.x + where.width && text.y - text.size >= where.y && text.y <= where.y + where.height, `${sheet} ${kind}: ${text.text} crosses an edge`);
        if (kind === "barcode") {
          const { text, module, bars } = scan(made, where);
          assert.equal(text, number);
          assert.ok(module >= 0.249 && module <= 0.501, `${module} mm`);
          // The quiet zones keep 10 modules free on each side, within the label.
          assert.ok(bars[0].x - 10 * module >= where.x && bars.at(-1).x + bars.at(-1).width + 10 * module <= where.x + where.width);
          // Centred, the bars lie exactly where the preset puts the label.
          near(bars[0].x - 10 * module, where.x + (where.width - (11 * number.length + 55) * module) / 2 , `${sheet} bars`);
          assert.ok(bars.every(bar => bar.height >= 6.35 && bar.height <= 15.01 && bar.y >= where.y && bar.y + bar.height <= where.y + where.height));
        }
      }
    }
    // The last position of a sheet, then on to the first of the next.
    const last = await readPdf(await make(request(ids.slice(0, 2), "spine", sheet, { start: positions(sheet) })));
    assert.equal(last.length, 2);
    for (const [index, slot] of [positions(sheet) - 1, positions(sheet)].entries()) {
      const where = area(sheet, slot);
      assert.deepEqual(last[where.page].texts.filter(text => inside(where, text.x + text.width / 2, text.y)).map(text => text.text), [`R${index + 1}`]);
    }
    assert.ok(last.every(made => made.texts.length === 1 && made.strokes.length === 0), "positions before the start stay empty, without outlines");
  }
}

/** Numbers as stored, titles as text, long ones shortened; a copy on loan like any other. */
async function content() {
  const numbers = ["1/2002", " A1", "a1", "A1", "MB  7", "x".repeat(17), 'a<&"b'];
  const ids = await add(numbers.map((catalog_id, index) => ({ catalog_id, title: index ? `Titel <b>&amp; ${index}` : long, call_number: "Kri <Lin> &amp;" })));
  await page.evaluate(async bookId => {
    const { parity } = window.library;
    await parity.savePatron({ first_name: "Fiktiv", last_name: "Person", email: "", phone: "", address: "", birthdate: "", status: "active" });
    const [patron] = await window.library.listPatrons();
    await window.library.checkout(bookId, patron.id);
  }, ids[2]);
  const [sheet] = await readPdf(await make(request([...ids].reverse(), "barcode", "4677")));
  // In the order of the inventory numbers, whatever the order of the request.
  const ordered = ["1/2002", " A1", "a1", "A1", 'a<&"b', "MB  7", "x".repeat(17)];
  const read = ordered.map((_, index) => scan(sheet, area("4677", index)).text);
  assert.deepEqual([...read].sort(), [...ordered].sort(), "stored spaces and case are kept, the copy on loan is among them");
  assert.equal(read[0], "1/2002");
  for (const [index, number] of read.entries()) {
    const where = area("4677", index);
    const texts = sheet.texts.filter(text => inside(where, text.x + text.width / 2, text.y)).map(text => text.text);
    const title = number === "1/2002" ? undefined : `Titel <b>&amp; ${numbers.indexOf(number)}`;
    if (title) assert.ok(texts.includes(title), `${texts} lacks ${title}`);
    else {
      const shortened = texts.find(text => text.startsWith("Die außerordentlich"));
      assert.ok(shortened?.endsWith("…") && shortened.length < long.length, `shortened with an ellipsis: ${shortened}`);
    }
    assert.ok(texts.map(text => text.replace(/\s+/g, " ")).includes(number.trim().replace(/\s+/g, " ")), `${texts} lacks ${number}`);
  }
  const [spines] = await readPdf(await make(request(ids.slice(0, 1), "spine", "4272")));
  assert.deepEqual(spines.texts.map(text => text.text), ["Kri", "<Lin>", "&amp;"]);
  media.loaned = ids[2];
  media.content = ids;
}

async function handler() {
  const [a, b] = media.many;
  const retired = (await add([{ catalog_id: "R-1", title: "Ausgesondert", call_number: "X" }]))[0];
  await page.evaluate(itemId => window.library.acquisitions.retire({ itemIds: [itemId], date: "2020-01-02", reason: "worn_out", note: "" }), retired);
  const good = request([a], "spine", "4270");
  for (const bad of [
    null, "x", [], { ...good, extra: 1 }, { ...good, itemIds: [] }, { ...good, itemIds: [a, a] }, { ...good, itemIds: a }, { ...good, itemIds: [1] }, { ...good, itemIds: ["  "] }, { ...good, itemIds: ["x".repeat(101)] },
    { ...good, kind: "other" }, { ...good, sheet: "4000" }, { ...good, sheet: undefined }, { ...good, start: 0 }, { ...good, start: 66 }, { ...good, start: 1.5 }, { ...good, start: "1" }, { ...good, outlines: "yes" }
  ]) await refused(bad, "ERR_INPUT");
  await refused({ ...good, itemIds: [a, "unknown"] }, "ERR_NOT_FOUND");
  await refused({ ...good, itemIds: [b, retired] }, "ERR_RETIRED");
  // Nothing to print: no call number, and a number no sheet holds.
  const bare = (await add([{ catalog_id: "N".repeat(19), title: "Ohne Signatur" }]))[0];
  await refused(request([bare], "spine", "4270"), "ERR_INPUT");
  await refused(request([bare], "barcode", "4464"), "ERR_INPUT");
  // A skipped copy takes no place on the sheet.
  const [mixed] = await readPdf(await make(request([bare, a], "spine", "4270")));
  assert.deepEqual(mixed.texts.map(text => [text.text, text.x < area("4270", 1).x]), [["R1", true]]);
}

/** Only retiring is limited to 500. */
async function manyCopies() {
  const ids = [...media.many, ...await add(Array.from({ length: 501 - media.many.length }, (_, index) => ({ catalog_id: `${index + 100}/2001`, title: `Viele ${index}`, call_number: "V" })))];
  assert.equal(ids.length, 501);
  for (const kind of ["spine", "barcode"]) {
    const started = Date.now();
    const path = await make(request(ids, kind, "4270"));
    console.log(`501 ${kind} labels on HERMA 4270: ${Date.now() - started} ms`);
    const pages = await readPdf(path);
    assert.equal(pages.length, 8);
    assert.equal(pages.reduce((sum, made) => sum + made.texts.length, 0), kind === "spine" ? 501 : 1002);
  }
}

/** Both print through one address: started together, each gets its own page. */
async function together() {
  const summary = join(dir, "summary.pdf");
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, summary);
  for (const first of ["labels", "summary"]) {
    const before = (await opened()).length;
    await page.evaluate(async ({ labels, first }) => {
      const jobs = [() => window.library.openLabels(labels), () => window.library.acquisitions.exportSummary(2001, "de")];
      await Promise.all((first === "labels" ? jobs : jobs.reverse()).map(job => job()));
    }, { labels: request(media.many.slice(0, 3), "spine", "4270"), first });
    const labels = await readPdf((await opened())[before]);
    assert.deepEqual(labels.flatMap(made => made.texts.map(text => text.text)), ["R1", "R2", "R3"]);
    const report = (await readPdf(summary)).flatMap(made => made.texts.map(text => text.text)).join(" ");
    assert.match(report, /2001/);
    assert.doesNotMatch(report, /R1/);
  }
}

/** A failure leaves a code and no file, and the next PDF is made. */
async function failures() {
  const labels = request(media.many.slice(0, 1), "spine", "4270");
  const folder = dirname(dirname(await make(labels)));
  const files = async () => (await readdir(folder)).length;
  const before = await files();
  await app.evaluate(({ BrowserWindow }) => { globalThis.load = BrowserWindow.prototype.loadURL; BrowserWindow.prototype.loadURL = () => Promise.reject(new Error("printing fails")); });
  await refused(labels, "ERR_REQUEST");
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.prototype.loadURL = globalThis.load; });
  assert.equal(await files(), before, "no file is left");
  await stubOpener("no viewer");
  await assert.rejects(open(labels), /ERR_FILE_OPEN/);
  await stubOpener("");
  await make(labels);
  await make(labels);
  assert.equal((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)), 1, "no hidden window stays");
}

/** Every text of every label lies within its own label, and a spine label holds every character of its call number. */
async function within(path, sheet, kind) {
  const calls = await page.evaluate(async () => Object.fromEntries((await window.library.listBooks()).filter(book => book.catalogId.endsWith("/2003")).map(book => [book.catalogId, book.callNumber])));
  const pages = await readPdf(path);
  let inSome = 0;
  for (let slot = 0; slot < pages.length * positions(sheet); slot++) {
    const where = area(sheet, slot);
    const texts = pages[where.page].texts.filter(text => inside(where, text.x + text.width / 2, text.y));
    inSome += texts.length;
    for (const text of texts) assert.ok(text.x >= where.x && text.x + text.width <= where.x + where.width && text.y - text.size >= where.y && text.y <= where.y + where.height, `${sheet} ${kind}: ${text.text} crosses an edge`);
    if (kind === "spine" && texts.length) {
      const shown = texts.map(text => text.text).join("").replace(/\s/g, "");
      assert.ok(Object.values(calls).some(call => call.replace(/\s/g, "") === shown), `${sheet}: not a whole call number: ${shown}`);
    }
  }
  assert.equal(inSome, pages.flatMap(made => made.texts).length, `${sheet} ${kind}: no text outside the labels`);
}

/** Draws the first page with pdf.js in Edge, to have a picture of the generated file. */
async function pictures() {
  const hard = await add([
    { catalog_id: "1/2003", title: long, call_number: "Kri Lin" },
    { catalog_id: "2/2003", title: "Ärger über Öfen", call_number: "漢".repeat(50) },
    { catalog_id: "3/2003", title: "📚 Lesen 📚 ".repeat(8), call_number: "📚".repeat(25) },
    { catalog_id: "4/2003", title: "gjpqy ÄÖÜ ß", call_number: "x".repeat(50) },
    { catalog_id: "123456/2003", title: "Lange Nummer", call_number: "a ".repeat(25).trim() },
    { catalog_id: "  7/2003", title: "Kalle Blomquist", call_number: "5.3 KRI Lindgren, Astrid Band 12" }
  ]);
  const browser = await chromium.launch({ channel: "msedge", args: ["--allow-file-access-from-files"] });
  try {
    const viewer = await browser.newPage({ viewport: { width: 1300, height: 1800 } });
    const lib = file => pathToFileURL(join(process.cwd(), "node_modules", "pdfjs-dist", "build", file)).href;
    for (const sheet of Object.keys(sheets)) for (const kind of ["spine", "barcode"]) {
      const path = await make(request(hard, kind, sheet, { start: 2, outlines: true }));
      await within(path, sheet, kind);
      const harness = join(dir, "pdf-page.html");
      await writeFile(harness, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><canvas></canvas><script type="module">
        const pdfjs = await import(${JSON.stringify(lib("pdf.mjs"))});
        pdfjs.GlobalWorkerOptions.workerSrc = ${JSON.stringify(lib("pdf.worker.mjs"))};
        const data = Uint8Array.from(atob("${(await readFile(path)).toString("base64")}"), c => c.charCodeAt(0));
        const page = await (await pdfjs.getDocument({ data }).promise).getPage(1);
        // The top third of the page, large enough to judge the edges: 8 pixels per millimetre.
        const viewport = page.getViewport({ scale: 8 * 25.4 / 72 });
        const canvas = document.querySelector("canvas");
        canvas.width = viewport.width; canvas.height = Math.min(viewport.height, 8 * 100);
        await page.render({ canvas, viewport }).promise;
        document.title = "ready";
      </script>`);
      await viewer.goto(pathToFileURL(harness).href);
      await viewer.waitForFunction(() => document.title === "ready");
      await viewer.locator("canvas").screenshot({ path: join(screenshots, `label-${kind}-${sheet}.png`) });
    }
  } finally { await browser.close(); }
  console.log(`label pictures: ${screenshots}`);
}

// The dialog, the buttons and the search, in a profile of their own.
const dialog = () => page.getByRole("dialog");
const bar = (name = "Auswahl") => page.getByRole("group", { name });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const search = () => page.locator(".search input");
const sidebar = name => button(page.locator(".sidebar nav"), name);
const kindSelect = () => dialog().getByRole("combobox", { name: /^(Art|Kind)/ });
const sheetSelect = () => dialog().getByRole("combobox", { name: /^(Etikettenbogen|Label sheet)/ });
const startField = () => dialog().getByRole("spinbutton");
const outlinesBox = () => dialog().getByRole("checkbox");
const confirm = () => dialog().locator("button.primary");
const count = () => dialog().locator(".label-count").innerText();
const position = () => dialog().locator("#label-position").innerText();
const skipped = async () => Object.fromEntries(await dialog().locator(".label-skipped").evaluateAll(groups => groups.map(group => [group.querySelector("p").textContent, [...group.querySelectorAll("li")].map(entry => entry.textContent)])));
const rows = () => page.locator("tbody tr td.muted").evaluateAll(cells => cells.map(cell => cell.textContent));
const lastOpened = async () => readPdf((await opened()).at(-1));
const openedTexts = async () => (await lastOpened()).flatMap(made => made.texts.map(text => text.text));
const closed = () => dialog().waitFor({ state: "hidden" });
const activeText = () => page.evaluate(() => document.activeElement?.textContent);
const settings = async () => [await kindSelect().inputValue(), await sheetSelect().inputValue(), await startField().inputValue(), await outlinesBox().isChecked()];
const cancel = async () => { await page.keyboard.press("Escape"); await closed(); };

const probes = [
  { catalog_id: "2/2026", title: "Probe Zwei", call_number: "Kri Lin" },
  { catalog_id: "10/2025", title: "Probe Zehn", call_number: "Jug" },
  { catalog_id: "1/2026", title: "Probe Eins" },
  { catalog_id: "L".repeat(18), title: "Probe Lang" },
  { catalog_id: "S".repeat(19), title: "Probe Sehr lang" },
  { catalog_id: "Ä-1", title: "Probe Umlaut" }
];
const probeNames = probes.map(probe => `${probe.catalog_id} · ${probe.title}`);

async function selectProbes(selectShown = "Angezeigte auswählen", name = "Auswahl") {
  await search().fill("Probe");
  await button(bar(name), selectShown).click();
}

/** Closing the window while a PDF is made ends the application, without writing or opening anything. */
async function closing() {
  const profile = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
  const events = join(profile, "events.log"), target = join(profile, "summary.pdf");
  let ids;
  for (const job of ["labels", "summary"]) {
    await launch(profile);
    ids ??= await add([{ catalog_id: "1/2001", title: "Schluss", call_number: "Sch" }]);
    // A PDF opened before, whose folder the normal shutdown clears.
    const folder = dirname(dirname(await make(request(ids, "spine", "4270"))));
    await writeFile(events, "");
    await writeFile(target, "old");
    await app.evaluate(({ app, BrowserWindow, dialog, shell }, { events, target }) => {
      const log = line => process.getBuiltinModule("node:fs").appendFileSync(events, `${line}\n`);
      shell.openPath = async () => { log("opened"); return ""; };
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
      const load = BrowserWindow.prototype.loadURL;
      BrowserWindow.prototype.loadURL = async function (url) { await load.call(this, url); log("printing"); await new Promise(resolve => setTimeout(resolve, 2000)); };
      app.on("before-quit", () => log("before-quit"));
      app.on("will-quit", () => log("will-quit"));
      // Started once more just as the window has gone.
      BrowserWindow.getAllWindows()[0].once("closed", () => { try { app.emit("second-instance"); } catch (error) { log(`crash ${error.message}`); } });
    }, { events, target });
    await page.evaluate(({ job, labels }) => { void (job === "labels" ? window.library.openLabels(labels) : window.library.acquisitions.exportSummary(2001, "de")).catch(() => {}); }, { job, labels: request(ids, "spine", "4270") });
    while (!(await readFile(events, "utf8")).includes("printing")) await page.waitForTimeout(50);
    const ended = app.waitForEvent("close");
    await app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows().find(window => window.isVisible()).close(), 0); });
    await ended;
    app = undefined;
    assert.deepEqual((await readFile(events, "utf8")).trim().split("\n"), ["printing", "before-quit", "will-quit"], `${job}: nothing opened, one shutdown`);
    assert.equal(await readFile(target, "utf8"), "old", `${job}: the old file is whole`);
    assert.deepEqual(await readdir(folder), [], `${job}: no PDF is written`);
  }
  // The library closed properly and opens again.
  await launch(profile);
  assert.equal(await page.evaluate(async () => (await window.library.listBooks()).some(book => book.title === "Schluss")), true);
  await app.close();
  app = undefined;
}

/** Both languages and themes, at the window sizes staff use: nothing covered, clipped or out of reach of the pointer. */
async function layout() {
  const words = {
    de: { catalog: "Katalog", bar: "Auswahl", all: "Angezeigte auswählen", clear: "Auswahl aufheben", labels: "Etiketten", view: "ansehen", other: "English", retire: "Aussondern" },
    en: { catalog: "Catalog", bar: "Selection", all: "Select all shown", clear: "Clear selection", labels: "Labels", view: "view", other: "Deutsch", retire: "Retire" }
  };
  /** Every button lies within the window, clear of the others, and takes a click where it is. */
  async function reachable(scope, what) {
    const boxes = [];
    for (const control of await scope.locator("button:visible, select:visible, input:visible, ul[tabindex]:visible").all()) {
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox(), { width, height } = page.viewportSize();
      const name = `${what}: ${await control.evaluate(el => el.textContent.slice(0, 30) || el.tagName)}`;
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 0.5 && box.y + box.height <= height + 0.5, `${name} leaves the window`);
      // A trial click fails on what another element covers.
      if (await control.isEnabled()) await control.click({ trial: true });
      assert.equal(await control.evaluate(el => el.tagName === "BUTTON" && el.scrollWidth > el.clientWidth + 1), false, `${name} is clipped`);
      boxes.push({ name, box });
    }
    for (const [index, a] of boxes.entries()) for (const b of boxes.slice(index + 1)) {
      if (a.box.y !== b.box.y) continue;
      assert.ok(a.box.x + a.box.width <= b.box.x + 0.5 || b.box.x + b.box.width <= a.box.x + 0.5, `${a.name} and ${b.name} overlap`);
    }
  }
  const themes = ["light", "dark"];
  for (const theme of themes) {
    if (await page.locator(".app").getAttribute("data-theme") !== theme) await page.locator("button.theme").first().click();
    for (const [language, w] of Object.entries(words)) {
      if (language === "en") await button(page, words.de.other).click();
      for (const width of [1366, 1050, 900, 710]) {
        const what = `${width} ${language} ${theme}`;
        await page.setViewportSize({ width, height: 688 });
        await sidebar(w.catalog).count().then(async found => found ? sidebar(w.catalog).click() : page.locator(".sidebar nav button").first().click());
        await search().fill("Probe");
        await button(bar(w.bar), w.all).click();
        await reachable(bar(w.bar), what);
        await page.screenshot({ path: join(screenshots, `bar-${width}-${language}-${theme}.png`) });
        await button(bar(w.bar), w.labels).click();
        for (const kind of ["spine", "barcode"]) {
          await kindSelect().selectOption(kind);
          assert.equal(await dialog().evaluate(el => el.scrollWidth <= el.clientWidth), true, `${what}: nothing sticks out of the dialog`);
          await reachable(dialog(), `${what} ${kind}`);
          await dialog().evaluate(el => { el.parentElement.scrollTop = 0; });
          await page.screenshot({ path: join(screenshots, `dialog-${kind}-${width}-${language}-${theme}.png`) });
          if (await dialog().evaluate(el => el.parentElement.scrollHeight > el.parentElement.clientHeight)) {
            await dialog().evaluate(el => { el.parentElement.scrollTop = el.parentElement.scrollHeight; });
            await page.screenshot({ path: join(screenshots, `dialog-${kind}-${width}-${language}-${theme}-end.png`) });
          }
        }
        // The pointer closes it, and the focus returns.
        await dialog().locator("button.secondary").click();
        await closed();
        assert.equal(await activeText(), w.labels);
        await button(bar(w.bar), w.clear).click();
        await button(page, `Probe Zehn ${w.view}`).click();
        await reachable(page.locator(".detail-actions"), `${what} item`);
        await page.screenshot({ path: join(screenshots, `item-${width}-${language}-${theme}.png`) });
      }
      if (language === "en") await button(page, words.en.other).click();
    }
  }
}

async function screens() {
  const profile = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
  await launch(profile);
  await add(probes);
  await page.evaluate(async () => {
    const { parity } = window.library;
    await parity.savePatron({ first_name: "Fiktiv", last_name: "Person", email: "", phone: "", address: "", birthdate: "", status: "active" });
    const [patron] = await window.library.listPatrons();
    await window.library.checkout((await window.library.listBooks()).find(book => book.title === "Probe Zwei").id, patron.id);
  });
  await page.reload();
  await search().waitFor();
  const labelsButton = () => button(bar(), "Etiketten");
  assert.equal(await labelsButton().isDisabled(), true, "nothing is selected");

  // A selection with a copy on loan, opened by keyboard: the copies without a label are named before the PDF is made.
  const records = () => page.evaluate(() => Promise.all([window.library.listBooks(), window.library.parity.listCatalog()]));
  const before = await records();
  await selectProbes();
  await labelsButton().focus();
  await page.keyboard.press("Enter");
  await dialog().waitFor();
  assert.equal(await dialog().getByRole("heading").innerText(), "Etiketten drucken");
  assert.equal(await kindSelect().evaluate(el => el === document.activeElement), true, "focus starts on the first field");
  assert.deepEqual(await settings(), ["spine", "4270", "1", false], "without an earlier choice");
  assert.deepEqual(await sheetSelect().locator("option").allTextContents(), ["HERMA 4270 (38,1 × 21,2 mm, 65)", "HERMA 4272 (48,3 × 25,4 mm, 44)", "HERMA 4677 (63,5 × 38,1 mm, 21)", "HERMA 4464 (70 × 37 mm, 24)"]);
  assert.match(await dialog().innerText(), /Mit 100 % drucken.*Normalpapier/s);
  assert.deepEqual(await skipped(), { "Ohne Signatur, kein Rückenschild:": ["1/2026 · Probe Eins", probeNames[5], probeNames[3], probeNames[4]] });
  assert.equal(await count(), "2 Etiketten auf 1 Blatt");
  assert.equal(await position(), "Reihe 1, Spalte 1");
  await startField().fill("7");
  assert.equal(await position(), "Reihe 2, Spalte 2");
  await startField().fill("65");
  assert.equal(await count(), "2 Etiketten auf 2 Blatt");
  assert.equal(await position(), "Reihe 13, Spalte 5");
  for (const outside of ["0", "66", "", "-1", "1.5"]) {
    await startField().fill(outside);
    assert.equal(await confirm().isDisabled(), true, `start "${outside}"`);
    assert.equal(await position(), "Eine Zahl von 1 bis 65 eingeben.");
    assert.equal(await startField().getAttribute("aria-invalid"), "true");
  }
  await startField().press("Enter");
  assert.equal((await opened()).length, 0, "Enter does not get past the disabled button");
  await startField().fill("7");

  await kindSelect().selectOption("barcode");
  assert.equal(await sheetSelect().inputValue(), "4677");
  assert.deepEqual(await skipped(), {
    "Nummer zu lang für diesen Bogen, breiteres Etikett wählen:": [probeNames[3]],
    "Nummer zu lang für alle angebotenen Bögen:": [probeNames[4]],
    "Nummer nicht als Barcode darstellbar:": [probeNames[5]]
  });
  assert.equal(await count(), "3 Etiketten auf 1 Blatt");
  await sheetSelect().selectOption("4464");
  assert.deepEqual(Object.keys(await skipped()), ["Nummer zu lang für alle angebotenen Bögen:", "Nummer nicht als Barcode darstellbar:"], "a wider label takes it");
  assert.equal(await count(), "4 Etiketten auf 1 Blatt");

  // Ctrl+F is ignored; Escape changes nothing and returns the focus.
  await page.keyboard.press("Control+f");
  assert.equal(await dialog().count(), 1);
  await cancel();
  assert.equal(await activeText(), "Etiketten");
  assert.equal((await opened()).length, 0);
  const selection = "6 ausgewählt · 1 ausgeliehen – zum Aussondern abwählen";
  assert.equal(await bar().getByRole("status").innerText(), selection);
  await labelsButton().click();
  assert.deepEqual(await settings(), ["spine", "4270", "1", false], "nothing was made, nothing is remembered");

  // A failing viewer is reported and keeps the settings and the selection.
  await kindSelect().selectOption("barcode");
  await sheetSelect().selectOption("4272");
  await startField().fill("5");
  await outlinesBox().check();
  // A slow viewer that fails: the dialog stays while busy, and the focus comes back to the button.
  await app.evaluate(({ shell }) => { shell.openPath = () => new Promise(resolve => setTimeout(resolve, 1000, "no viewer")); });
  await confirm().click();
  await dialog().locator("button.primary:disabled").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await dialog().count(), 1, "stays while the PDF is made");
  await dialog().getByRole("alert").getByText("Das PDF konnte nicht geöffnet werden.").waitFor();
  assert.equal(await confirm().evaluate(el => el === document.activeElement), true, "the focus is back on the button");
  assert.deepEqual(await settings(), ["barcode", "4272", "5", true]);
  assert.equal(await confirm().isEnabled(), true);
  await stubOpener("");
  await confirm().click();
  await closed();
  assert.equal(basename((await opened()).at(-1)), "labels.pdf");
  assert.equal(await activeText(), "Etiketten");
  assert.equal(await bar().getByRole("status").innerText(), selection, "the selection stays");
  const [sheetPage] = await lastOpened();
  assert.equal(sheetPage.strokes.length, 44, "outlines of every position");
  assert.deepEqual([4, 5, 6].map(slot => scan(sheetPage, area("4272", slot)).text), ["10/2025", "1/2026", "2/2026"], "from position 5, in inventory number order, the copy on loan among them");

  assert.deepEqual(await records(), before, "making labels changes no record");

  // Outlines off and start 1 again; a sheet is remembered for each kind, also after a restart.
  await labelsButton().click();
  assert.deepEqual(await settings(), ["barcode", "4272", "1", false]);
  await kindSelect().selectOption("spine");
  await sheetSelect().selectOption("4464");
  await confirm().click();
  await closed();
  assert.deepEqual((await openedTexts()).sort(), ["Jug", "Kri", "Lin"]);
  await labelsButton().click();
  await kindSelect().selectOption("barcode");
  await startField().fill("9");
  await outlinesBox().check();
  await confirm().click();
  await closed();
  await app.close();
  await launch(profile);
  await selectProbes();
  await labelsButton().click();
  assert.deepEqual(await settings(), ["barcode", "4272", "1", false]);
  await kindSelect().selectOption("spine");
  assert.equal(await sheetSelect().inputValue(), "4464");
  await cancel();
  await page.evaluate(() => { localStorage.setItem("labelKind", "poster"); localStorage.setItem("labelSheetSpine", "4000"); });
  await labelsButton().click();
  assert.deepEqual(await settings(), ["spine", "4270", "1", false], "unknown values are ignored");
  await cancel();

  // Nothing printable: no PDF can be opened.
  await button(bar(), "Auswahl aufheben").click();
  await page.getByRole("checkbox", { name: "Probe Eins (1/2026) auswählen" }).check();
  await labelsButton().click();
  assert.equal(await count(), "Kein Etikett für diese Auswahl.");
  assert.equal(await confirm().isDisabled(), true);
  await cancel();
  await button(bar(), "Auswahl aufheben").click();

  // The other language.
  await button(page, "English").click();
  await selectProbes("Select all shown", "Selection");
  await button(bar("Selection"), "Labels").click();
  assert.equal(await dialog().getByRole("heading").innerText(), "Print labels");
  await kindSelect().selectOption("barcode");
  await sheetSelect().selectOption("4677");
  assert.equal(await count(), "3 labels on 1 sheet");
  assert.equal(await position(), "Row 1, column 1");
  assert.deepEqual(Object.keys(await skipped()), ["Number too long for this sheet, choose a wider label:", "Number too long for every sheet:", "Number cannot be shown as a barcode:"]);
  await kindSelect().selectOption("spine");
  assert.deepEqual(Object.keys(await skipped()), ["No call number, no spine label:"]);
  assert.equal(await sheetSelect().locator("option").first().textContent(), "HERMA 4270 (38.1 × 21.2 mm, 65)");
  await cancel();
  await button(page, "Deutsch").click();

  // One copy from its page, on loan too: labels are offered, retiring is not.
  await search().fill("2/2026");
  await button(page, "Probe Zwei ansehen").click();
  const actions = page.locator(".detail-actions");
  assert.equal(await button(actions, "Aussondern").isDisabled(), true);
  await button(actions, "Etiketten").click();
  await kindSelect().selectOption("spine");
  assert.equal(await count(), "1 Etikett auf 1 Blatt");
  await confirm().click();
  await closed();
  assert.deepEqual(await openedTexts(), ["Kri", "Lin"], "this copy only");
  assert.equal(await activeText(), "Etiketten");

  // Not for media opened from Loans.
  await sidebar("Ausleihe").click();
  await page.locator("tbody .book-link").first().click();
  await page.locator(".detail-head").waitFor();
  assert.equal(await button(page, "Etiketten").count(), 0);

  // Not for retired copies.
  await page.evaluate(async () => {
    const book = (await window.library.listBooks()).find(book => book.title === "Probe Umlaut");
    await window.library.acquisitions.retire({ itemIds: [book.id], date: "2020-01-02", reason: "worn_out", note: "" });
  });
  await sidebar("Katalog").click();
  await button(page, "Ausgesondert").click();
  await button(page, "Probe Umlaut ansehen").waitFor();
  assert.equal(await button(page, "Etiketten").count(), 0);
  await button(page, "Probe Umlaut ansehen").click();
  await page.locator(".detail-head").waitFor();
  assert.equal(await button(page, "Etiketten").count(), 0);

  // What a scanner types lists that copy first.
  const shelved = { location: "Regal", language: "German", min_age: "10" };
  await add([{ catalog_id: "11/2026", title: "Probe Elf" }, { catalog_id: "A1", title: "Probe A" }, { catalog_id: "a1", title: "Probe a" }, { catalog_id: " A1", title: "Probe Leer" },
    { catalog_id: "V1", title: "Probe V gross", genre: "Roman", ...shelved },
    { catalog_id: "v1", title: "Probe v klein", genre: "Krimi", ...shelved },
    { catalog_id: "7/2026", title: "Nennt V1", genre: "Krimi", ...shelved }]);
  await sidebar("Katalog").click();
  await button(page, "Alle Medien").click();
  await page.getByRole("checkbox", { name: /^Probe Elf / }).waitFor();
  await search().fill("1/2026");
  assert.deepEqual((await rows()).slice(0, 2), ["1/2026", "11/2026"]);
  for (const number of [" A1", "A1", "a1"]) {
    await search().fill(number);
    assert.equal((await rows())[0], number);
  }
  // Behind every filter: a hidden exact number leaves the listed variant first.
  await search().fill("V1");
  assert.equal((await rows())[0], "V1");
  await button(page, "Filter").click();
  const filter = name => page.getByRole("group", { name: "Filter" }).locator("label").filter({ hasText: new RegExp(`^${name}`) }).locator("select, input");
  await filter("Kategorie").selectOption("Krimi");
  await filter("Standort").selectOption("Regal");
  await filter("Sprache").selectOption("German");
  await filter("Medientyp").selectOption("book");
  await filter("Geeignet für Alter").fill("12");
  await page.getByRole("checkbox", { name: "Nur verfügbare Medien" }).check();
  assert.deepEqual(await rows(), ["v1", "7/2026"]);
  await layout();
  await app.close();
  app = undefined;
}

try {
  await launch();
  await seed();
  await geometry();
  await content();
  await handler();
  await together();
  await failures();
  await manyCopies();
  await pictures();
  await app.close();
  app = undefined;
  await screens();
  await closing();
  console.log(`screenshots: ${screenshots}\nlabels-ui passed`);
} finally {
  await app?.close();
}
