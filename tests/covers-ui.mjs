import { _electron as electron } from "playwright";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

// Covers as the application serves them, with fictional data and recorded answers. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const fixtures = "tests/fixtures/lookup";
const stored = await readFile(join(fixtures, "cover.jpg")), national = await readFile(join(fixtures, "dnb-cover.jpg"));
const isbn = "9783423282383";

let app, page;
async function open(recordings) {
  const env = { ...process.env, MINIBIBLIO_TEST_DIR: directory };
  delete env.MINIBIBLIO_TEST_LOOKUP;
  if (recordings) env.MINIBIBLIO_TEST_LOOKUP = resolve(fixtures);
  app = await electron.launch({ args: ["."], env });
  page = await app.firstWindow();
  await page.locator("tbody tr").first().waitFor();
}
/** The size of the picture at an address, or null if there is none. */
const size = address => page.evaluate(source => new Promise(done => {
  const image = new Image();
  image.onload = () => done([image.naturalWidth, image.naturalHeight]);
  image.onerror = () => done(null);
  image.src = source;
}), address);
const itemAddresses = () => page.evaluate(async () => Object.fromEntries((await window.library.listBooks()).filter(book => book.cover)
  .map(book => [book.title, `minibiblio://app/cover/item/${encodeURIComponent(book.id)}?v=${encodeURIComponent(book.cover.version)}`])));
/** Every file below a folder that holds the picture, recognised by a piece of its compressed data. */
async function holding(folder, picture) {
  const piece = picture.subarray(picture.length >> 1, (picture.length >> 1) + 64), text = picture.toString("base64").slice(400, 480);
  const found = [];
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    let content;
    try { content = await readFile(path); }
    catch (error) { if (error.code === "EBUSY" || error.code === "EPERM") continue; throw error; }
    if (content.includes(piece) || content.includes(text)) found.push(entry.name);
  }
  return found;
}

try {
  await open(true);
  await page.evaluate(async ({ image, isbn }) => {
    const save = (title, cover) => window.library.parity.saveCatalog({ title, author: "Test", isbn, publisher: "", year: "", description: "", genre: "", language: "German", location: "", type: "book", status: "available", cover });
    await save("Fiktion gespeichert", { source: "openlibrary", image });
    await save("Fiktion verwiesen", { source: "dnb", isbn });
  }, { image: stored.toString("base64"), isbn });
  let addresses = await itemAddresses();
  assert.deepEqual(await size(addresses["Fiktion gespeichert"]), [120, 180]);
  assert.deepEqual(await size(addresses["Fiktion verwiesen"]), [120, 180]);
  assert.deepEqual(await size("minibiblio://app/cover/dnb/3-423-28238-X"), [120, 180], "the preview, also by the ISBN-10");
  assert.equal(await size("minibiblio://app/cover/dnb/9783423282384"), null, "a wrong check digit");
  assert.equal(await size("minibiblio://app/cover/item/unknown"), null);
  // Nothing may keep a copy of what is served.
  for (const address of [addresses["Fiktion gespeichert"], addresses["Fiktion verwiesen"], `minibiblio://app/cover/dnb/${isbn}`]) {
    assert.equal(await page.evaluate(async url => (await fetch(url)).headers.get("cache-control"), address), "no-store", address);
  }
  const requests = (await readFile(join(directory, "lookup-requests.log"), "utf8")).trim().split("\n").map(line => JSON.parse(line).url);
  assert.deepEqual(requests, [`https://portal.dnb.de/opac/mvb/cover?isbn=${isbn}`], "asked once, then held in memory");

  // Whatever else than a cover arrives over the bridge is refused, and nothing is stored.
  const refused = await page.evaluate(async ({ image, isbn }) => {
    const shapes = {
      text: "cover", number: 1, list: [], empty: {}, "no source": { image },
      "no contents": { source: "file" }, "contents that are no text": { source: "openlibrary", image: 1 }, bytes: { source: "file", image: [255, 216, 255] },
      "an unknown field": { source: "file", image, path: "x" }, "too long": { source: "file", image: "A".repeat(2000000) },
      "a reference without ISBN": { source: "dnb" }, "a reference with a picture": { source: "dnb", isbn, image }, "an ISBN that is no text": { source: "dnb", isbn: 9783423282383 }
    };
    const { parity, acquisitions, listBooks } = window.library;
    const item = (await parity.listCatalog()).find(entry => entry.title === "Fiktion gespeichert");
    const before = JSON.stringify([await parity.listCatalog(), await acquisitions.overview()]);
    const today = new Date().toISOString().slice(0, 10), accepted = [];
    for (const [name, cover] of Object.entries(shapes)) {
      const copy = { title: "Fiktion abgelehnt", author: "", type: "book", isbn: "", publisher: "", year: "", language: "German", cover };
      for (const [way, send] of Object.entries({
        catalog: () => parity.saveCatalog({ ...item, cover }),
        invoice: () => acquisitions.saveInvoice({ supplier: "Fiktiv", date: today, shipping: 0, note: "", lines: [{ copy, price: 1 }] }),
        donation: () => acquisitions.addDonations({ date: today, donor: "", items: [{ copy }] })
      })) {
        const outcome = await send().then(() => "accepted", error => error.message);
        if (!outcome.includes("ERR_INPUT")) accepted.push(`${way}, ${name}: ${outcome}`);
      }
    }
    return { accepted, unchanged: before === JSON.stringify([await parity.listCatalog(), await acquisitions.overview()]), media: (await listBooks()).some(book => book.title === "Fiktion abgelehnt") };
  }, { image: stored.toString("base64"), isbn });
  assert.deepEqual(refused, { accepted: [], unchanged: true, media: false });

  const backup = join(directory, "backup.sqlite");
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, backup);
  assert.equal(await page.evaluate(() => window.library.parity.backup()), true);
  await app.close(); app = undefined;
  // The stored picture shows that the search finds a picture where there is one.
  assert.deepEqual((await holding(directory, stored)).sort(), ["MiniBiblio.sqlite", "backup.sqlite"]);
  assert.deepEqual(await holding(directory, national), [], "no picture of the German National Library on disk");

  // Without recorded answers a test profile refuses everything, like a computer without a connection.
  await open(false);
  addresses = await itemAddresses();
  assert.deepEqual(await size(addresses["Fiktion gespeichert"]), [120, 180], "a stored cover appears offline");
  assert.equal(await size(addresses["Fiktion verwiesen"]), null);
  console.log("Covers passed: stored cover shown offline, picture of the German National Library shown but in no file of the profile or backup.");
} finally {
  if (app) await app.close();
}
