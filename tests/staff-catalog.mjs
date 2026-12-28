import { _electron as electron } from "playwright";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
const launch = () => electron.launch({ args: ["."], env: { ...process.env, MINIBIBLIO_TEST_DIR: dir } });
let app = await launch();
let page;

/** The four shelving details: entered, suggested, counted as unsaved input, refused and kept across a restart. */
async function shelvingDetails() {
  const field = name => page.getByLabel(name, { exact: true });
  const names = ["Call number", "Recommended from (age)", "Series", "Volume"];
  const values = () => Promise.all(names.map(name => field(name).inputValue()));
  const fill = async entered => { for (const [index, name] of names.entries()) await field(name).fill(entered[index]); };
  const form = page.locator(".parity form");
  const add = async title => {
    await page.locator(".sidebar nav").getByRole("button", { name: "Catalog" }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await field("Title").fill(title);
  };
  const save = async () => { await page.getByRole("button", { name: "Save", exact: true }).click(); await form.waitFor({ state: "hidden" }); };
  const record = title => page.evaluate(async title => (await window.library.parity.listCatalog()).find(entry => entry.title === title), title);
  const offered = name => field(name).evaluate(input => [...(input.list?.options ?? [])].map(option => option.value));

  await add("Fictional Detective");
  await fill(["Kri Lin", "12", "Die drei ???", "2"]);
  await save();
  const stored = async title => { const entry = await record(title); return [entry.call_number, entry.min_age, entry.series, entry.series_volume]; };
  assert.deepEqual(await stored("Fictional Detective"), ["Kri Lin", "12", "Die drei ???", "2"]);

  // Another medium is offered the call number and series in use, and may take any other.
  await add("Fictional Sequel");
  assert.deepEqual([await offered("Call number"), await offered("Series")], [["Kri Lin"], ["Die drei ???"]]);
  assert.deepEqual(await values(), ["", "", "", ""], "nothing is made up");
  await field("Series").fill("Die");
  assert.ok((await offered("Series")).includes("Die drei ???"));
  await fill(["  Abc 1 ", "0", " Die drei ??? ", "3a"]);
  await save();
  assert.deepEqual(await stored("Fictional Sequel"), ["Abc 1", "0", "Die drei ???", "3a"]);
  await add("Fictional Plain");
  assert.deepEqual(await offered("Call number"), ["Abc 1", "Kri Lin"]);
  await save();
  assert.deepEqual(await stored("Fictional Plain"), ["", "", "", ""]);

  // A retired copy no longer offers its values.
  await page.evaluate(async () => {
    const item = (await window.library.parity.listCatalog()).find(entry => entry.title === "Fictional Sequel");
    await window.library.acquisitions.retire({ itemIds: [item.id], date: "2026-01-02", reason: "worn_out", note: "" });
  });
  await add("Fictional Refused");
  assert.deepEqual(await offered("Call number"), ["Kri Lin"]);

  // An age that is not allowed saves nothing, and the form keeps the input.
  for (const age of ["100", "-1", "1.5"]) {
    await field("Recommended from (age)").fill(age);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    assert.equal(await form.locator("input:invalid").count(), 1, `${age} is not accepted`);
    assert.equal(await field("Recommended from (age)").inputValue(), age);
    assert.equal(await record("Fictional Refused"), undefined);
  }
  // Past the form, the library refuses it too and the form stays.
  await field("Recommended from (age)").fill("100");
  await form.evaluate(element => { element.noValidate = true; });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".parity [role=alert]").waitFor();
  assert.equal(await field("Recommended from (age)").inputValue(), "100");
  assert.equal(await record("Fictional Refused"), undefined);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  // Each of the four alone counts as unsaved input.
  for (const [index, name] of names.entries()) {
    await page.locator(".sidebar nav").getByRole("button", { name: "Catalog" }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await field(name).fill(index === 1 ? "6" : "X");
    await page.keyboard.press("Control+f");
    await page.getByRole("dialog").waitFor();
    await page.getByRole("button", { name: "Keep editing" }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(await field(name).inputValue(), index === 1 ? "6" : "X");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  }

  // The item page shows what is filled, without even a label for what is empty; the age 0 is shown.
  const rows = () => page.locator(".details .facts > div").evaluateAll(items => items.map(item => [...item.children].map(part => part.textContent)));
  const labelled = async title => {
    await page.locator(".sidebar nav").getByRole("button", { name: "Catalog" }).click();
    await page.getByRole("button", { name: `${title} view`, exact: true }).click();
    return (await rows()).filter(([label]) => names.includes(label));
  };
  assert.deepEqual(await labelled("Fictional Detective"), [["Call number", "Kri Lin"], ["Recommended from (age)", "12"], ["Series", "Die drei ???"], ["Volume", "2"]]);
  assert.deepEqual(await labelled("Fictional Plain"), []);
  await page.evaluate(async () => {
    const { parity } = window.library;
    const item = (await parity.listCatalog()).find(entry => entry.title === "Fictional Plain");
    const { cover, ...stored } = item;
    await parity.saveCatalog({ ...stored, call_number: "Only call number" });
    await parity.saveCatalog({ ...stored, id: undefined, catalog_id: undefined, title: "Fictional Toddler", min_age: "0", series_volume: "3a" });
  });
  assert.deepEqual(await labelled("Fictional Plain"), [["Call number", "Only call number"]]);
  assert.deepEqual(await labelled("Fictional Toddler"), [["Recommended from (age)", "0"], ["Volume", "3a"]]);

  await app.close();
  app = await launch();
  page = await app.firstWindow();
  await page.getByLabel("Search items").waitFor();
  assert.deepEqual(await stored("Fictional Detective"), ["Kri Lin", "12", "Die drei ???", "2"], "kept after a restart");
  await page.getByRole("button", { name: /Fictional Detective/ }).first().click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await field("Title").waitFor();
  await page.waitForFunction(() => document.querySelector(".parity form input").value);
  assert.deepEqual(await values(), ["Kri Lin", "12", "Die drei ???", "2"]);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: /Updated Fictional Item|Back to Catalog/ }).first().click();
  await page.getByRole("button", { name: /Updated Fictional Item/ }).first().click();
}

try {
  page = await app.firstWindow();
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
  await shelvingDetails();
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
