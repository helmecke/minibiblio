import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// How the renderer turns pictures into covers, run in the application's own window. Requires a current build.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const bundle = (await build({ entryPoints: ["src/picture.ts"], bundle: true, write: false, format: "iife", globalName: "covers" })).outputFiles[0].text;
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: directory } });
try {
  const page = await app.firstWindow();
  await page.locator("tbody tr").first().waitFor();
  await page.evaluate(`${bundle}; window.covers = covers;`);
  const results = await page.evaluate(async () => {
    /** A picture whose left half is red and whose right half is blue. */
    async function drawn(width, height, type) {
      const canvas = new OffscreenCanvas(width, height), context = canvas.getContext("2d");
      context.fillStyle = "#c00000";
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = "#0000c0";
      context.fillRect(width / 2, 0, width / 2, height);
      return new Uint8Array(await (await canvas.convertToBlob({ type })).arrayBuffer());
    }
    /**
     * Inserts EXIF data as a phone writes it: the sensor lay on its side (orientation 6, turn right to view), and
     * where the photo was taken (a GPS block with a made-up latitude reference and a marker text).
     */
    function withExif(jpeg) {
      const entry = (tag, type, count, value) => [tag >> 8, tag & 255, 0, type, 0, 0, 0, count, ...value];
      const place = [..."FICTIONAL-PLACE\0"].map(character => character.charCodeAt(0));
      // "MM", 42, first directory at 8: two entries, so the GPS directory starts at 38 and its text at 68.
      const tiff = [77, 77, 0, 42, 0, 0, 0, 8,
        0, 2, ...entry(0x0112, 3, 1, [0, 6, 0, 0]), ...entry(0x8825, 4, 1, [0, 0, 0, 38]), 0, 0, 0, 0,
        0, 2, ...entry(0x0001, 2, 2, [78, 0, 0, 0]), ...entry(0x001c, 7, place.length, [0, 0, 0, 68]), 0, 0, 0, 0,
        ...place];
      const data = [..."Exif\0\0"].map(character => character.charCodeAt(0)).concat(tiff);
      return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (data.length + 2) >> 8, (data.length + 2) & 255, ...data, ...jpeg.slice(2)]);
    }
    async function read(base64) {
      if (base64 === null) return null;
      const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0);
      const colour = (x, y) => { const [r, g, b] = context.getImageData(x, y, 1, 1).data; return r > 150 && g < 80 && b < 80 ? "red" : b > 150 && r < 80 && g < 80 ? "blue" : r > 240 && g > 240 && b > 240 ? "white" : `${r},${g},${b}`; };
      const text = String.fromCharCode(...bytes);
      return { jpeg: bytes[0] === 0xff && bytes[1] === 0xd8, size: [bitmap.width, bitmap.height], bytes: bytes.length,
        top: colour(bitmap.width >> 1, 2), bottom: colour(bitmap.width >> 1, bitmap.height - 3), left: colour(2, bitmap.height >> 1),
        exif: text.includes("Exif"), place: text.includes("FICTIONAL-PLACE") };
    }
    const file = async bytes => read(await window.covers.coverFromFile(new Blob([bytes])));
    const photo = withExif(await drawn(1200, 800, "image/jpeg"));
    window.photo = photo;
    const big = new Uint8Array(20 * 1024 * 1024 + 1);
    big.set(photo);
    const largest = new Uint8Array(20 * 1024 * 1024);
    largest.set(photo);
    const transparent = new Uint8Array(await (await (() => { const canvas = new OffscreenCanvas(40, 60); canvas.getContext("2d"); return canvas; })().convertToBlob({ type: "image/png" })).arrayBuffer());
    return {
      marked: new TextDecoder("latin1").decode(photo).includes("FICTIONAL-PLACE"),
      photo: await file(photo), png: await file(await drawn(300, 900, "image/png")), webp: await file(await drawn(90, 120, "image/webp")),
      transparent: await file(transparent), big: await file(big), largest: (await file(largest)) !== null,
      text: await file(new TextEncoder().encode("no picture")), broken: await file(photo.slice(0, 40)),
      gif: await file(Uint8Array.from(atob("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="), character => character.charCodeAt(0)))
    };
  });
  assert.ok(results.marked, "the photo carries a place");
  // Turned upright: what was left is on top.
  const { photo, png, webp, transparent } = results;
  assert.deepEqual([photo.jpeg, photo.size, photo.top, photo.bottom, photo.exif, photo.place], [true, [400, 600], "red", "blue", false, false]);
  assert.deepEqual([png.jpeg, png.size, png.left], [true, [200, 600], "red"]);
  assert.deepEqual([webp.jpeg, webp.size, webp.left], [true, [90, 120], "red"], "a small picture is not enlarged");
  assert.deepEqual([transparent.size, transparent.top], [[40, 60], "white"]);
  assert.ok([photo, png, webp].every(result => result.bytes <= 1024 * 1024));
  assert.equal(results.big, null, "over 20 MB");
  assert.ok(results.largest, "20 MB is allowed");
  assert.deepEqual([results.text, results.broken, results.gif], [null, null, null]);
  // The same photo, saved through the form: what the library holds is upright and names no place.
  await page.locator(".catalog-top .primary").click();
  const form = page.locator(".parity-form");
  await form.getByLabel("Titel", { exact: true }).fill("Fiktives Foto");
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([window.photo], "foto.jpg", { type: "image/jpeg" }));
    const input = document.querySelector('.parity-form input[type="file"]');
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await form.locator(".cover-previews img").waitFor({ state: "attached" });
  await form.getByRole("button", { name: "Speichern", exact: true }).click();
  await form.waitFor({ state: "hidden" });
  const stored = await page.evaluate(async () => {
    const item = (await window.library.listBooks()).find(book => book.title === "Fiktives Foto");
    const response = await fetch(`minibiblio://app/cover/item/${encodeURIComponent(item.id)}?v=${encodeURIComponent(item.cover.version)}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    // As stored: no orientation in the file may be needed to show it upright.
    const bitmap = await createImageBitmap(new Blob([bytes]), { imageOrientation: "none" });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);
    const [top, bottom] = [2, bitmap.height - 3].map(y => context.getImageData(bitmap.width >> 1, y, 1, 1).data);
    const text = String.fromCharCode(...bytes);
    return { size: [bitmap.width, bitmap.height], redOnTop: top[0] > 150 && top[2] < 80, blueBelow: bottom[2] > 150 && bottom[0] < 80, exif: text.includes("Exif"), place: text.includes("FICTIONAL-PLACE") };
  });
  assert.deepEqual(stored, { size: [400, 600], redOnTop: true, blueBelow: true, exif: false, place: false });
  console.log("Cover pictures passed: rotated JPEG turned upright without its place, PNG and WebP reduced to JPEG, too large and unreadable files refused.");
} finally {
  await app.close();
}
