import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
async function open() {
  const app = await electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
  const page = await app.firstWindow();
  await page.getByLabel("Medien suchen").waitFor();
  return { app, page };
}
let app;
try {
  let page;
  ({ app, page } = await open());
  await page.getByLabel("Medien suchen").fill("Wildes Grün");
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByRole("button", { name: /Medium ausleihen/ }).click();
  await page.getByRole("combobox", { name: "Person" }).fill("Max");
  await page.getByRole("option", { name: /Max Muster/ }).click();
  await page.getByLabel("Leihfrist").selectOption("7");
  await page.getByLabel("Notizen").fill("Fictional checkout note");
  await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
  await page.getByText("Max Muster", { exact: false }).first().waitFor();
  await app.close();
  ({ app, page } = await open());
  await page.getByRole("button", { name: "Ausgeliehen", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Hinzufügen", exact: true }).count(), 0);
  await page.getByLabel("Medien suchen").fill("Wildes Grün");
  await page.getByRole("button", { name: /Wildes Grün Johanna/ }).click();
  await page.getByText("Max Muster", { exact: false }).first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Bearbeiten", exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Löschen", exact: true }).count(), 0);
  await page.getByRole("button", { name: "Ausleihe verlängern" }).click();
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  await page.getByLabel("Notizen").fill("Fictional return note");
  await page.getByRole("button", { name: "Rückgabe bestätigen" }).click();
  await page.getByText("Max Muster · Zurückgegeben", { exact: false }).waitFor();
  await app.close();
  app = undefined;
  const db = new DatabaseSync(join(dir, "MiniBiblio.sqlite"), { readOnly: true });
  const loan = db.prepare("SELECT checkout_date, due_date, notes, status FROM parity_loans WHERE catalog_item_id=? ORDER BY rowid DESC LIMIT 1").get("MB-00127");
  assert.equal(loan.status, "returned");
  assert.match(loan.notes, /Fictional checkout note/);
  assert.match(loan.notes, /Fictional return note/);
  assert.ok((Date.parse(loan.due_date) - Date.parse(loan.checkout_date)) / 86400000 > 7);
  db.close();
  console.log("Staff circulation: checkout, restart, loan renewal, return, notes and history passed");
} finally {
  if (app) await app.close();
}
