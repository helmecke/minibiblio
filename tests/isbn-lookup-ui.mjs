import { _electron as electron } from "playwright";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// The lookup and the cover in the catalog form, with fictional data and recorded answers. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const fixtures = "tests/fixtures/lookup";
// The same answers, with those for one edition held back long enough to type or leave meanwhile.
const recordings = await mkdtemp(join(tmpdir(), "minibiblio-test-answers-"));
await cp(fixtures, recordings, { recursive: true });
const slow = "9780141439518";
const index = JSON.parse(await readFile(join(recordings, "index.json"), "utf8"));
for (const [address, answer] of Object.entries(index)) if (address.includes(slow)) answer.delay = 1500;
// One edition for which Open Library fails while the German National Library answers.
const halfKnown = "9783833936340";
for (const command of ["data", "details"]) index[`https://openlibrary.org/api/books?bibkeys=ISBN:${halfKnown}&format=json&jscmd=${command}`] = { fail: true };
await writeFile(join(recordings, "index.json"), JSON.stringify(index));

const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory, MINIBIBLIO_TEST_LOOKUP: recordings } });
try {
  const page = await app.firstWindow();
  await page.locator("tbody tr").first().waitFor();
  const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true }).click();
  const button = name => page.getByRole("button", { name, exact: true }).click();
  const field = name => page.locator(".parity-form").getByLabel(name, { exact: true });
  const value = name => field(name).inputValue();
  const messages = page.locator(".lookup-status p");
  const offers = page.locator(".offer span");
  const preview = name => page.locator(".cover-previews").getByRole("img", { name, exact: true });
  const lookUp = () => button("Angaben suchen");
  /** For an ISBN the library has: the notice about its copies stands above the cover, which loads once in view. */
  const coverInView = async (name = "Cover") => {
    await finished();
    await previewsLoaded(name);
    await preview(name).waitFor();
  };
  /** Scrolls on every look, to a preview still without its picture: each answer to a lookup replaces the frames. */
  const previewsLoaded = name => page.waitForFunction(name => {
    const covers = [...document.querySelectorAll(".cover-previews .cover")];
    covers.find(cover => !cover.querySelector("img"))?.scrollIntoView({ block: "nearest" });
    return Boolean(document.querySelector(`.cover-previews img[alt="${name}"]`));
  }, name);
  const finished = () => page.waitForFunction(() => document.querySelector(".isbn-row button").getAttribute("aria-disabled") !== "true");
  /** What has the focus: the text of its label or its own. */
  const focused = () => page.evaluate(() => (document.activeElement.closest("label") ?? document.activeElement).textContent);
  const outlined = () => page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== "none");
  /** What the status says about offers, whichever of its texts it is. */
  const offering = async () => (await messages.allTextContents()).filter(text => text.includes("angeboten"));
  const offersValues = "Abweichende Angaben werden zur Übernahme angeboten.";
  const offersCover = "Ein gefundenes Cover wird zur Übernahme angeboten.";
  const offersBoth = "Abweichende Angaben und ein gefundenes Cover werden zur Übernahme angeboten.";
  const add = async () => { await nav("Katalog"); await page.locator(".catalog-top .primary").click(); await field("ISBN").waitFor(); };
  const record = title => page.evaluate(async wanted => (await window.library.parity.listCatalog()).find(entry => entry.title === wanted), title);
  const requests = async () => {
    try { return (await readFile(join(directory, "lookup-requests.log"), "utf8")).trim().split("\n").length; }
    catch (error) { if (error.code === "ENOENT") return 0; throw error; }
  };
  const save = async () => { await button("Speichern"); await page.locator(".parity-form").waitFor({ state: "hidden" }); };

  // An ISBN alone is saved as typed, and a wrong one is named without a request.
  await add();
  await field("ISBN").fill("978-3-551-55167-3");
  await lookUp();
  await messages.getByText("Die ISBN ist nicht gültig.").waitFor();
  await field("Titel").fill("Fiktion ohne Suche");
  await save();
  assert.equal((await record("Fiktion ohne Suche")).isbn, "978-3-551-55167-3");
  assert.equal(await requests(), 0, "no request");

  // A new medium is filled, also in place of the preset language, and saved with its cover.
  await add();
  await field("ISBN").fill("978-3-551-55167-2");
  await lookUp();
  await messages.getByText("Angaben gefunden.").waitFor();
  assert.deepEqual([await value("Titel"), await value("Autor/in"), await value("Verlag"), await value("Jahr"), await value("Sprache")],
    ["Harry Potter und der Stein der Weisen", "J. K. Rowling", "Carlsen", "1998", "German"]);
  assert.deepEqual([await value("Kategorie"), await value("Standort"), await value("Beschreibung"), await offers.count()], ["", "", "", 0]);
  await coverInView();
  assert.match(await preview("Cover").getAttribute("src"), /^data:image\/jpeg;base64,/);
  assert.deepEqual([await focused(), await offering()], ["Angaben suchen", []]);
  await save();
  assert.equal((await record("Harry Potter und der Stein der Weisen")).cover.source, "openlibrary");

  // An existing medium keeps what was entered, is offered the rest, and keeps its own picture.
  await page.getByRole("button", { name: "Harry Potter und der Stein der Weisen ansehen", exact: true }).click();
  await button("Bearbeiten");
  await field("Autor/in").fill("Rowling");
  await field("Verlag").fill("");
  await page.getByLabel("Bilddatei als Cover").setInputFiles({ name: "fiktion.jpg", mimeType: "image/jpeg", buffer: await readFile(join(fixtures, "dnb-cover.jpg")) });
  await coverInView();
  await save();
  const own = (await record("Harry Potter und der Stein der Weisen")).cover;
  assert.equal(own.source, "file");
  await button("Bearbeiten");
  await lookUp();
  await coverInView("Gefundenes Cover");
  assert.deepEqual([await value("Autor/in"), await value("Verlag")], ["Rowling", "Carlsen"]);
  assert.deepEqual(await offers.allTextContents(), ["Gefunden: J. K. Rowling"]);
  await messages.getByText(offersBoth).waitFor();
  // By keyboard, so that the outline has to show.
  await page.getByRole("button", { name: "Autor/in übernehmen: J. K. Rowling" }).press("Enter");
  assert.deepEqual([await value("Autor/in"), await offers.count()], ["J. K. Rowling", 0]);
  assert.deepEqual([await focused(), await outlined()], ["Autor/in", true]);
  assert.deepEqual(await offering(), [offersCover], "only the found cover is still offered");
  await save();
  assert.deepEqual((await record("Harry Potter und der Stein der Weisen")).cover, own, "the own picture stays");
  await button("Bearbeiten");
  await lookUp();
  await page.getByRole("button", { name: "Cover übernehmen" }).press("Enter");
  assert.equal(await preview("Gefundenes Cover").count(), 0);
  assert.deepEqual([await focused(), await outlined(), await offering()], ["Cover entfernen", true, []]);
  await save();
  assert.equal((await record("Harry Potter und der Stein der Weisen")).cover.source, "openlibrary");

  // Removal takes effect on saving only.
  await button("Bearbeiten");
  await lookUp();
  await coverInView("Gefundenes Cover");
  await button("Cover entfernen");
  assert.equal(await preview("Cover").count(), 0);
  assert.equal(await focused(), "Cover übernehmen");
  await button("Abbrechen");
  assert.ok((await record("Harry Potter und der Stein der Weisen")).cover, "cancelled");
  await button("Bearbeiten");
  await button("Cover entfernen");
  assert.equal(await focused(), "Bilddatei als Cover");
  await save();
  assert.equal((await record("Harry Potter und der Stein der Weisen")).cover, undefined);
  await page.locator(".detail-head .spine").waitFor();

  // A file that is no picture leaves the previous cover.
  await add();
  await field("Titel").fill("Fiktives Spiel");
  await page.locator(".parity-form select").first().selectOption("other");
  const choose = buffer => page.getByLabel("Bilddatei als Cover").setInputFiles({ name: "datei.jpg", mimeType: "image/jpeg", buffer });
  await choose(await readFile(join(fixtures, "cover.jpg")));
  await coverInView();
  const before = await preview("Cover").getAttribute("src");
  // On a small laptop, with the file field at the lower edge of the window, the message is still in view.
  const windowSize = page.viewportSize();
  await page.setViewportSize({ width: 1366, height: 688 });
  await page.getByLabel("Bilddatei als Cover").evaluate(input => input.scrollIntoView({ block: "end" }));
  await choose(Buffer.from("no picture"));
  const alert = page.getByRole("alert").filter({ hasText: "Dieses Bild kann nicht verwendet werden." });
  await alert.waitFor();
  await page.waitForTimeout(200);
  const box = await alert.boundingBox(), input = await page.getByLabel("Bilddatei als Cover").boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 688, `the message is in view: ${Math.round(box.y)}`);
  assert.ok(box.y >= input.y && box.y - (input.y + input.height) < 40, "beside the file field");
  if (windowSize) await page.setViewportSize(windowSize);
  assert.equal(await preview("Cover").getAttribute("src"), before);
  await save();
  const game = await record("Fiktives Spiel");
  assert.deepEqual([game.type, game.isbn, game.cover.source], ["other", "", "file"]);

  // The German National Library: its picture is shown, only the reference is saved.
  await add();
  await field("ISBN").fill("9783423282383");
  await lookUp();
  // A picture loads once it is in view; the form is longer than the window.
  await coverInView();
  await page.locator(".cover-previews .cover.shown").waitFor();
  assert.equal(await preview("Cover").getAttribute("src"), "minibiblio://app/cover/dnb/9783423282383");
  await page.getByText("Es wird nicht gespeichert", { exact: false }).waitFor();
  assert.equal(await preview("Cover").getAttribute("draggable"), "false");
  // A picture that could not be loaded is asked for again after the next lookup.
  await preview("Cover").dispatchEvent("error");
  await preview("Cover").waitFor({ state: "detached" });
  await lookUp();
  await coverInView();
  await page.locator(".cover-previews > div").first().locator(".cover.shown").waitFor();
  await save();
  assert.equal((await record("Die Erfindung des Countdowns")).cover.source, "dnb");

  // One source fails and the other finds the medium.
  await add();
  await field("ISBN").fill(halfKnown);
  await lookUp();
  await messages.getByText("Eine Quelle war nicht erreichbar.", { exact: false }).waitFor();
  assert.equal(await value("Titel"), "Gregs Tagebuch. 3. Jetzt reicht's!");
  await button("Abbrechen");

  // A language that staff typed is theirs, also in a new medium.
  await add();
  await field("Sprache").fill("French");
  await field("ISBN").fill("9783551551672");
  await lookUp();
  await coverInView();
  assert.equal(await value("Sprache"), "French");
  assert.ok((await offers.allTextContents()).includes("Gefunden: German"));
  await button("Abbrechen");

  // A replaced cover shows at once, on the item page and in the list.
  await add();
  await field("Titel").fill("Fiktion Wechselbild");
  const jpeg = (width, height) => page.evaluate(([width, height]) => {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    canvas.getContext("2d").fillRect(0, 0, width, height / 2);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  }, [width, height]).then(base64 => Buffer.from(base64, "base64"));
  const choosePicture = async (width, height) => {
    const before = await preview("Cover").count() ? await preview("Cover").getAttribute("src") : null;
    await choose(await jpeg(width, height));
    // Scrolled to on every look: the picture loads once in view, and its frame is replaced by each new one.
    await page.waitForFunction(previous => { document.querySelector(".cover-previews .cover")?.scrollIntoView({ block: "nearest" }); const image = document.querySelector(".cover-previews img"); return image && image.getAttribute("src") !== previous; }, before);
  };
  const shownPicture = async place => {
    // Pictures load when they come into view.
    await page.locator(`${place} .cover`).scrollIntoViewIfNeeded();
    const image = page.locator(`${place} .cover.shown img`);
    await image.waitFor();
    return image.evaluate(element => [element.getAttribute("src"), element.naturalWidth, element.naturalHeight]);
  };
  const row = "tbody tr:has-text('Fiktion Wechselbild')";
  const openItem = () => page.getByRole("button", { name: "Fiktion Wechselbild ansehen", exact: true }).click();
  await choosePicture(120, 180);
  await save();
  await nav("Katalog");
  const [listBefore, ...listSize] = await shownPicture(row);
  await openItem();
  const [headBefore] = await shownPicture(".detail-head");
  assert.deepEqual(listSize, [120, 180]);
  await button("Bearbeiten");
  await choosePicture(60, 90);
  await save();
  const [headAfter, ...headSize] = await shownPicture(".detail-head");
  assert.notEqual(headAfter, headBefore);
  assert.deepEqual(headSize, [60, 90], "the item page shows the new picture");
  await nav("Katalog");
  const [listAfter, ...listNow] = await shownPicture(row);
  assert.notEqual(listAfter, listBefore);
  assert.deepEqual(listNow, [60, 90], "and so does the list");

  // Several titles, nothing found, no connection.
  await add();
  await field("ISBN").fill("9783150000014");
  await lookUp();
  await messages.getByText("Unter dieser ISBN sind mehrere Titel verzeichnet.", { exact: false }).waitFor();
  await field("ISBN").fill("9783000002007");
  assert.equal(await messages.count(), 0, "another ISBN drops the messages");
  await field("Titel").fill("Fiktiv eingetippt");
  await lookUp();
  await messages.getByText("Zu dieser ISBN wurde nichts gefunden.").waitFor();
  assert.deepEqual([await value("Titel"), await messages.count()], ["Fiktiv eingetippt", 1]);
  await field("ISBN").fill("9783000002014");
  await lookUp();
  await messages.getByText("Die Kataloge sind nicht erreichbar.", { exact: false }).waitFor();
  assert.deepEqual([await value("Titel"), await messages.count()], ["Fiktiv eingetippt", 1]);
  await save();
  assert.ok(await record("Fiktiv eingetippt"), "saved without a connection");

  // Typing during a lookup stays, and the found value is offered.
  await add();
  await field("ISBN").fill(slow);
  await lookUp();
  await messages.getByText("Suche läuft…").waitFor();
  // The button keeps the focus and does nothing while it is busy.
  assert.equal(await focused(), "Angaben suchen");
  const asked = async () => (await readFile(join(directory, "lookup-requests.log"), "utf8")).split(String.fromCharCode(10)).filter(line => line.includes(slow) && line.includes("jscmd=data")).length;
  await page.keyboard.press("Enter");
  await field("Titel").fill("Mein Titel");
  await finished();
  assert.equal(await asked(), 1, "one lookup only");
  assert.deepEqual([await value("Titel"), await value("Autor/in"), await value("Sprache")], ["Mein Titel", "Jane Austen", "English"]);
  assert.deepEqual(await offers.allTextContents(), ["Gefunden: Pride and Prejudice"]);
  await button("Abbrechen");

  // A result for a changed ISBN, or for a closed form, is ignored.
  const wait = () => page.waitForTimeout(2500);
  await add();
  await field("ISBN").fill(slow);
  await lookUp();
  await field("ISBN").fill("9783000002007");
  // Ready again at once, well before the answer arrives.
  await page.waitForFunction(() => document.querySelector(".isbn-row button").getAttribute("aria-disabled") !== "true", undefined, { timeout: 500 });
  await wait();
  assert.deepEqual([await value("Titel"), await value("Autor/in"), await messages.count()], ["", "", 0]);
  await field("ISBN").fill(slow);
  await lookUp();
  await button("Abbrechen");
  await add();
  await wait();
  assert.deepEqual([await value("Titel"), await value("ISBN"), await messages.count()], ["", "", 0]);
  await button("Abbrechen");

  // What a lookup filled is unsaved input: cancelling leaves the library alone, the search shortcut asks first.
  const count = () => page.evaluate(async () => (await window.library.parity.listCatalog()).length);
  const media = await count();
  await nav("Katalog");
  await page.getByRole("button", { name: "Fiktion ohne Suche ansehen", exact: true }).click();
  await button("Bearbeiten");
  await field("ISBN").fill("9783551551672");
  await field("ISBN").fill("978-3-551-55167-3");
  await page.keyboard.press("Control+f");
  await page.locator(".search input").waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "unchanged, so no question");
  await add();
  await field("ISBN").fill("9783551551672");
  await lookUp();
  await coverInView();
  await page.keyboard.press("Control+f");
  await page.getByRole("dialog").waitFor();
  await button("Weiter bearbeiten");
  assert.equal(await value("Titel"), "Harry Potter und der Stein der Weisen");
  await button("Abbrechen");
  assert.equal(await count(), media, "cancelling stores nothing");

  // Only the newest cover action takes effect. Files named "held" are decoded when the test lets them.
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.held = [];
    window.createImageBitmap = async (source, options) => {
      if (source.name?.startsWith("held")) await new Promise(resolve => window.held.push(resolve));
      return decode(source, options);
    };
  });
  const [large, small] = await Promise.all(["cover", "dnb-cover"].map(name => readFile(join(fixtures, `${name}.jpg`))));
  const pick = async (name, buffer) => {
    const waiting = await page.evaluate(() => window.held.length);
    await page.getByLabel("Bilddatei als Cover").setInputFiles({ name, mimeType: "image/jpeg", buffer });
    if (name.startsWith("held")) await page.waitForFunction(count => window.held.length > count, waiting);
  };
  /** Lets the oldest held file be decoded, and gives the form time to react. */
  const release = async () => { await page.evaluate(() => window.held.shift()()); await page.waitForTimeout(500); };
  const saveable = () => page.getByRole("button", { name: "Speichern", exact: true }).isEnabled();
  const source = () => preview("Cover").getAttribute("src");
  await add();
  await pick("klein.jpg", small);
  await coverInView();
  const newest = await source();
  await pick("held-gross.jpg", large);
  assert.equal(await saveable(), false, "no saving while a file is read");
  await pick("klein.jpg", small);
  await page.waitForTimeout(500);
  assert.equal(await saveable(), true);
  await release();
  assert.equal(await source(), newest, "the later file stays");
  await pick("held-gross.jpg", large);
  await pick("held-zweites.jpg", small);
  await release();
  assert.equal(await saveable(), false, "the first file does not speak for the second");
  await release();
  assert.deepEqual([await saveable(), await source()], [true, newest]);
  await pick("held-kaputt.jpg", Buffer.from([0xff, 0xd8, 0xff, 0x00]));
  await pick("klein.jpg", small);
  await release();
  assert.equal(await page.getByRole("alert").count(), 0, "the replaced file is not complained about");
  await pick("held-gross.jpg", large);
  await button("Cover entfernen");
  assert.equal(await saveable(), true);
  await release();
  assert.equal(await preview("Cover").count(), 0, "removed stays removed");
  // A found cover does not take the place of a file that is being read, but taking it over does.
  await pick("held-gross.jpg", large);
  await field("ISBN").fill("9783423282383");
  await lookUp();
  await button("Cover übernehmen");
  assert.equal(await saveable(), true);
  await release();
  assert.equal(await source(), "minibiblio://app/cover/dnb/9783423282383");
  await button("Abbrechen");

  // A cover chosen and removed again leaves nothing to ask about.
  await add();
  await pick("klein.jpg", small);
  await coverInView();
  await button("Cover entfernen");
  await page.keyboard.press("Control+f");
  await page.locator(".search input").waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "nothing changed, so no question");

  // What was said about an unusable picture stays until the next cover action, also when a lookup fills a cover.
  await add();
  await pick("datei.jpg", Buffer.from("no picture"));
  const unusable = page.getByRole("alert").filter({ hasText: "Dieses Bild kann nicht verwendet werden." });
  await unusable.waitFor();
  await field("ISBN").fill("9783551551672");
  await lookUp();
  await coverInView();
  assert.equal(await unusable.count(), 1, "a lookup is no cover action");
  await lookUp();
  await coverInView("Gefundenes Cover");
  assert.equal(await unusable.count(), 1);
  await button("Cover übernehmen");
  assert.equal(await unusable.count(), 0, "taking over a cover is one");
  await button("Abbrechen");

  // The status speaks of the offers that are shown: none once staff have typed the offered value themselves.
  await add();
  await field("Autor/in").fill("Rowling");
  await field("ISBN").fill("9783551551672");
  await lookUp();
  await coverInView();
  assert.deepEqual(await offering(), [offersValues]);
  await field("Autor/in").fill("J. K. Rowling");
  assert.deepEqual([await offers.count(), await offering()], [0, []]);
  await field("Autor/in").fill("Rowling");
  assert.deepEqual(await offering(), [offersValues]);
  await button("Abbrechen");

  // In English.
  await button("English");
  await page.locator(".catalog-top .primary").click();
  await page.getByLabel("ISBN", { exact: true }).fill("9783000002007");
  await button("Look up details");
  await messages.getByText("Nothing was found for this ISBN.").waitFor();
  await page.getByLabel("Picture file as cover").waitFor();
  console.log("ISBN lookup UI passed: filling, offers, own and found covers, removal, messages, typing during a lookup, late results, cancel and the question before discarding.");
} finally {
  await app.close();
}
