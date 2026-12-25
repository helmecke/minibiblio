import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
try {
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  assert.equal(await page.getByLabel("Title", { exact: true }).getAttribute("required"), "");
  await page.getByLabel("Title", { exact: true }).fill("Fictional Catalog Item");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: /Fictional Catalog Item/ }).first().click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Updated Fictional Item");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("heading", { name: "Updated Fictional Item" }).waitFor();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Publisher", { exact: true }).fill("Fictional Press");
  await page.getByLabel("Language", { exact: true }).fill("German");
  await page.getByLabel("Location", { exact: true }).fill("Fictional Shelf 3");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const fact = async label => (await page.locator(".facts > div").filter({ has: page.getByText(label, { exact: true }) }).locator("strong").textContent()).trim();
  await page.getByRole("heading", { name: "Updated Fictional Item" }).waitFor();
  assert.deepEqual([await fact("Publisher"), await fact("Language"), await fact("Location")], ["Fictional Press", "German", "Fictional Shelf 3"]);
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  assert.equal(await page.getByRole("heading", { name: "Updated Fictional Item" }).count(), 1);
  const ids = await page.evaluate(async () => {
    await window.library.parity.savePatron({ first_name: "Fictional", last_name: "Patron", email: "", phone: "", address: "", birthdate: "", status: "active" });
    const item = (await window.library.parity.listCatalog()).find(entry => entry.title === "Updated Fictional Item");
    const patron = (await window.library.parity.listPatrons())[0];
    await window.library.checkout(item.id, patron.id, { dueDays: 14, notes: "" });
    return { item: item.id };
  });
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("alert").getByText("Entries with loan history cannot be deleted.").waitFor();
  assert.ok((await page.evaluate(() => window.library.parity.listCatalog())).some(item => item.id === ids.item));
  await page.locator(".sidebar nav").getByRole("button", { name: /Catalog/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Disposable Fictional Item");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: /Disposable Fictional Item/ }).first().click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByLabel("Search items").waitFor();
  assert.equal((await page.evaluate(() => window.library.parity.listCatalog())).some(item => item.title === "Disposable Fictional Item"), false);
  console.log("Staff catalog: create, edit open record, confirmation and loan-history restriction passed");
} finally {
  await app.close();
}
