import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const require = createRequire(import.meta.url);
const electron = require("electron");
console.log(`Isolated fictional-data profile: ${directory}`);
const child = spawn(electron, ["."], {
  stdio: "inherit",
  // Testing by hand reaches the real services; a test profile refuses every request without this choice.
  env: { ...process.env, MINIBIBLIO_TEST_DIR: directory, MINIBIBLIO_TEST_LOOKUP: process.env.MINIBIBLIO_TEST_LOOKUP ?? "network" },
});
child.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
