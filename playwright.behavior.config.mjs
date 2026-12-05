import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/behavior",
  outputDir: "./evidence/behavior-results",
  reporter: "list",
});
