import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
try {
  const page = await app.firstWindow();
  for (const size of [{ width: 1200, height: 800 }, { width: 620, height: 400 }]) {
    await page.setViewportSize(size);
    await page.locator(".sidebar nav").getByRole("button", { name: /Personen/ }).click();
    await page.locator(".parity-panel").waitFor();
    assert.equal(await page.locator(".parity-sidebar, .parity header").count(), 0);
    const layout = await page.locator("#main").evaluate(main => {
      const bounds = main.getBoundingClientRect();
      const workspace = main.parentElement.getBoundingClientRect();
      return { width: bounds.width, workspace: workspace.width, padding: getComputedStyle(main).padding, margin: getComputedStyle(main).margin };
    });
    assert.equal(layout.width, layout.workspace);
    assert.equal(layout.padding, "0px");
    assert.equal(layout.margin, "0px");
    await page.locator(".sidebar nav").getByRole("button", { name: /Katalog/ }).click();
    await page.getByLabel("Medien suchen").waitFor();
  }
  console.log("Staff shell: desktop workspace width, navigation and single chrome passed");
} finally {
  await app.close();
}
