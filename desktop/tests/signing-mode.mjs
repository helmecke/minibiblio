import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Keep this test environment free of signing credentials. The preflight must
// fail before the build or electron-builder can inspect any certificate.
const signedCommand = JSON.parse(readFileSync("package.json", "utf8")).scripts["package:win:signed"];
assert.ok(signedCommand.startsWith("node scripts/require-windows-signing.mjs && npm run build && electron-builder"));
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  TEMP: process.env.TEMP,
  TMP: process.env.TMP
};
const result = spawnSync(process.execPath, ["scripts/require-windows-signing.mjs"], {
  cwd: process.cwd(), env, encoding: "utf8", windowsHide: true
});
const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
assert.equal(result.status, 1, "signed package preflight must reject missing signer configuration");
assert.match(output, /requires WIN_CSC_LINK/);
assert.doesNotMatch(output, /> minibiblio-circulation@.* build/);
assert.doesNotMatch(output, /electron-builder\s+version=/);
assert.doesNotMatch(output, /CSC_KEY_PASSWORD=|WIN_CSC_KEY_PASSWORD=/);
console.log("Signed mode: missing WIN_CSC_LINK failed before build/electron-builder; test supplied no signing credentials.");
