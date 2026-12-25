import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless regression tests with fictional data in disposable directories. Electron is never launched.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-review-"));
async function load(entry) {
  const outfile = join(directory, `${entry.replace(/\W/g, "-")}.cjs`);
  await build({ entryPoints: [entry], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
}

test("zoom shortcuts work without the application menu, including the numpad", async () => {
  const { zoomLevel } = await load("electron/zoom.ts");
  const press = (key, code, extra = {}) => zoomLevel({ type: "keyDown", key, code, control: true, meta: false, alt: false, ...extra }, 1);
  assert.equal(press("+", "BracketRight"), 1.5);
  assert.equal(press("=", "Equal"), 1.5);
  assert.equal(press("+", "NumpadAdd"), 1.5);
  assert.equal(press("-", "Slash"), 0.5);
  assert.equal(press("-", "NumpadSubtract"), 0.5);
  assert.equal(press("0", "Digit0"), 0);
  assert.equal(press("0", "Numpad0"), 0);
  assert.equal(press("Insert", "Numpad0"), 0);
  assert.equal(press("+", "NumpadAdd", { control: false }), undefined);
  assert.equal(press("}", "Digit0", { alt: true }), undefined);
  assert.equal(press("+", "NumpadAdd", { type: "keyUp" }), undefined);
  assert.equal(press("a", "KeyA"), undefined);
});
