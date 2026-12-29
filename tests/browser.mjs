import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", headless: true });
try {
  const page = await browser.newPage();
  async function tabTo(selector) {
    for (let i = 0; i < 30; i++) {
      if (await page.locator(selector).evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Could not reach ${selector} with Tab`);
  }
  page.on("pageerror", e => console.error("Browser page error:", e));
  await page.goto(process.env.BROWSER_TEST_URL || "http://127.0.0.1:5173/");
  await page.locator("tbody tr").first().waitFor();
  for (const { language, labels, group, search, available, placeholder } of [
    {
      language: "de", labels: ["Katalog", "Ausleihe", "Personen", "Erwerbung", "Berichte", "Inventur", "CSV-Dateien", "Einstellungen", "Migration"],
      group: "Medienansicht", search: "Medien suchen", available: "Nur verfügbare Medien", placeholder: "Titel, Autor, Inventarnr., ISBN, Person"
    },
    {
      language: "en", labels: ["Catalog", "Loans", "Patrons", "Acquisitions", "Reports", "Stocktake", "CSV files", "Settings", "Migration"],
      group: "Media view", search: "Search items", available: "Only available media", placeholder: "Title, author, inventory no., ISBN, borrower"
    }
  ]) {
    if (language === "en") await page.getByRole("button", { name: "English", exact: true }).click();
    const navigation = page.locator(".sidebar nav");
    assert.deepEqual((await navigation.locator("button").allTextContents()).map(text => text.trim()), labels);
    await navigation.getByRole("button", { name: labels[0] }).click();
    // Only the media list is left here, so there is nothing to switch.
    assert.equal(await page.getByRole("group", { name: group, exact: true }).count(), 0);
    assert.equal(await page.getByRole("textbox", { name: search, exact: true }).getAttribute("placeholder"), placeholder);
    assert.equal(await page.getByRole("checkbox", { name: available, exact: true }).isChecked(), false);
    for (const label of labels) {
      const button = navigation.getByRole("button", { name: label });
      await button.focus();
      await page.keyboard.press("Enter");
      assert.equal(await button.getAttribute("aria-current"), "page");
    }
    assert.equal(await page.locator(".parity-sidebar").count(), 0);
  }
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  await page.locator(".sidebar nav").getByRole("button", { name: "Personen" }).click();
  await page.getByText("Personenverwaltung ist nur im Desktop verfügbar.").waitFor();
  for (const label of ["Erwerbung", "Berichte", "Inventur", "CSV-Dateien", "Einstellungen", "Migration"]) {
    await page.locator(".sidebar nav").getByRole("button", { name: label, exact: true }).click();
    await page.getByText(/nur im Desktop verfügbar/).waitFor();
    assert.equal(await page.getByRole("button", { name: "Katalog exportieren" }).count(), 0);
    // Stocktaking needs the desktop application, as the other tools say.
    assert.equal(await page.getByRole("button", { name: "Inventur starten" }).count(), 0);
  }
  await page.locator(".sidebar nav").getByRole("button", { name: "Katalog" }).click();
  assert.equal(await page.getByRole("button", { name: "Hinzufügen", exact: true }).count(), 0);
  assert.equal(await page.title(), "MiniBiblio");
  // Retiring belongs to the desktop application: no selection, retire action or retired view here.
  assert.equal(await page.locator("tbody input[type=checkbox]").count(), 0);
  // Neither is there a selection to fill or to edit.
  for (const name of ["Angezeigte auswählen", "Bearbeiten", "Etiketten"]) assert.equal(await page.getByRole("button", { name, exact: true }).count(), 0, name);
  // Labels need the desktop: not in the list above, and not on a record.
  await page.locator("tbody .book-link").first().click();
  await page.locator(".detail-head").waitFor();
  assert.equal(await page.getByRole("button", { name: "Etiketten", exact: true }).count(), 0);
  await page.locator(".back").click();
  assert.equal(await page.getByRole("button", { name: /Ausgesondert|Aussondern/ }).count(), 0);
  // Neither are filters and sorting: only the availability filter is offered. The search matches the category here too.
  assert.equal(await page.getByRole("button", { name: /^Filter/ }).count(), 0);
  assert.equal(await page.getByRole("combobox").count(), 0);
  assert.equal(await page.getByRole("checkbox").count(), 1);
  const mediaSearch = page.getByRole("textbox", { name: "Medien suchen", exact: true });
  await mediaSearch.fill("kinderbuch karte");
  assert.deepEqual(await page.locator("tbody .book-link strong").allTextContents(), ["Eine Karte für morgen"]);
  await mediaSearch.fill("");
  await page.locator("tbody .book-link").first().click();
  assert.equal(await page.getByRole("button", { name: /Aussonder/ }).count(), 0);
  // Neither is there a form to add another copy in.
  await page.locator(".detail-head").waitFor();
  assert.equal(await page.getByRole("button", { name: /Weiteres Exemplar/ }).count(), 0);
  await page.getByRole("button", { name: "Zurück zu Katalog" }).click();
  const catalogIds = await page.locator("tbody tr td:nth-child(4)").allTextContents();
  assert.equal(catalogIds.length, 56);
  assert.equal(new Set(catalogIds).size, 56);
  const availability = page.getByRole("checkbox", { name: "Nur verfügbare Medien" });
  assert.equal(await availability.isChecked(), false);
  assert.equal(await page.getByRole("checkbox", { name: "Nicht ausgeliehen seit" }).count(), 0);
  await availability.check();
  const statuses = page.locator("tbody .status");
  assert.equal(await statuses.count(), 54);
  assert.deepEqual([...new Set((await statuses.allTextContents()).map(text => text.trim()))], ["Verfügbar"]);
  assert.match(await page.locator(".catalog-top").innerText(), /54 Medien angezeigt/);
  const nav = name => page.locator(".sidebar nav").getByRole("button", { name, exact: true }).click();
  await nav("Ausleihe");
  assert.equal(await statuses.count(), 2);
  assert.equal(await availability.count(), 0);
  await nav("Katalog");
  assert.equal(await page.getByText("Fiktive Testbibliothek", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Fiktiver Beispielbestand", { exact: false }).count(), 1);
  const wordSearch = page.getByLabel("Medien suchen");
  await wordSearch.fill("  Johanna  Wild Grün ");
  assert.equal(await page.locator("tbody tr").count(), 1);
  assert.match(await page.locator("tbody").innerText(), /Wildes Grün/);
  await wordSearch.fill("Johanna Wild fehlt");
  assert.equal(await page.locator("tbody tr").count(), 0);
  await wordSearch.fill("9783000001278");
  assert.equal(await page.locator("tbody tr").count(), 1);
  assert.match(await page.locator("tbody").innerText(), /Wildes Grün/);
  await wordSearch.fill("");
  for (const viewport of [{ width: 1542, height: 895 }, { width: 611, height: 400 }]) {
    await page.setViewportSize(viewport);
    const layout = await page.evaluate(() => {
      const main = document.querySelector("#main");
      const sidebar = document.querySelector(".sidebar");
      main.scrollTop = main.scrollHeight;
      sidebar.scrollTop = sidebar.scrollHeight;
      window.scrollTo(0, 100);
      return {
        mainScroll: main.scrollTop,
        pageScroll: window.scrollY,
        headerTop: document.querySelector(".topbar").getBoundingClientRect().top,
        footerBottom: document.querySelector(".workspace > footer").getBoundingClientRect().bottom,
        sidebarTop: sidebar.getBoundingClientRect().top,
        sidebarBottom: sidebar.getBoundingClientRect().bottom,
        sidebarScroll: sidebar.scrollTop,
        sidebarMaxScroll: sidebar.scrollHeight - sidebar.clientHeight
      };
    });
    assert.ok(layout.mainScroll > 0);
    assert.equal(layout.pageScroll, 0);
    assert.equal(layout.headerTop, 0);
    assert.equal(layout.footerBottom, viewport.height);
    assert.equal(layout.sidebarTop, 0);
    assert.equal(layout.sidebarBottom, viewport.height);
    assert.equal(layout.sidebarScroll, layout.sidebarMaxScroll);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator("#main").evaluate(el => { el.scrollTop = 0; });
  await page.locator(".sidebar").evaluate(el => { el.scrollTop = 0; });
  for (const [entry, heading, label, query, expected, fictional] of [
    ["Katalog", "Medienübersicht", "Medien suchen", "Wildes Grün", "1 Medium angezeigt", /Fiktiver Beispielbestand/],
    ["Ausleihe", "Aktuelle Ausleihen", "Ausleihen suchen", "Zwischen den Zeilen", "1 Ausleihe angezeigt", /Fiktive Beispielausleihen/]
  ]) {
    await nav(entry);
    assert.equal(await page.locator(".sidebar nav").getByRole("button", { name: entry, exact: true }).getAttribute("aria-current"), "page");
    assert.equal(await page.getByRole("heading", { name: heading }).count(), 1);
    assert.equal(await page.locator(".page-heading, .demo-banner, .table-footer, .search kbd").count(), 0);
    assert.equal(await page.locator(".catalog-panel").evaluate(el => getComputedStyle(el).borderRadius), "0px");
    const search = page.getByLabel(label);
    await search.fill(query);
    assert.equal(await page.locator("tbody tr").count(), 1);
    assert.match(await page.locator(".catalog-top").innerText(), new RegExp(expected));
    assert.match(await page.locator(".catalog-top").innerText(), fictional);
    await search.fill("");
  }
  await page.getByRole("button", { name: /Katalog/ }).first().click();
  await page.reload();
  await page.locator("tbody tr").first().waitFor();
  assert.equal(await page.getByLabel("Medien suchen").evaluate(el => el === document.activeElement), true, "the search has focus at start");
  for (let i = 0; i < 30 && !await page.locator("a.skip").evaluate(el => el === document.activeElement); i++) await page.keyboard.press("Shift+Tab");
  assert.equal(await page.locator("a.skip").evaluate(el => el === document.activeElement), true);
  await tabTo(".search input");
  assert.equal(await page.getByLabel("Medien suchen").evaluate(el => el === document.activeElement), true);
  assert.equal(await page.locator(".search").evaluate(el => getComputedStyle(el).outlineWidth), "3px");
  await page.keyboard.insertText("Grün");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  assert.equal(await page.getByRole("heading", { name: "Wildes Grün" }).count(), 1);
  await tabTo(".detail-head button");
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  // The dialog focuses its field a frame after it appears. A Tab before that lands on a focus guard, whose
  // own queued focus move then takes the focus away while the name is typed.
  await page.locator(".dialog input[role=combobox]:focus").waitFor();
  await page.keyboard.type("Max");
  await page.getByRole("option", { name: /Max Muster/ }).waitFor();
  await page.keyboard.press("Enter");
  assert.equal(await page.getByRole("combobox", { name: "Person" }).inputValue(), "Max Muster · LIB-0002");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("button", { name: /Medium ausleihen/ }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  assert.equal(await page.getByRole("combobox", { name: "Person" }).inputValue(), "", "nobody is preselected");
  await page.getByRole("combobox", { name: "Person" }).fill("Max");
  await page.getByRole("option", { name: /Max Muster/ }).click();
  await page.getByRole("button", { name: "Ausleihe bestätigen" }).click();
  await page.getByText("Max Muster", { exact: false }).first().waitFor();
  await page.getByRole("button", { name: "Zurück zu Katalog" }).click();
  const search = page.getByLabel("Medien suchen");
  assert.equal(await search.inputValue(), "Grün");
  await nav("Ausleihe");
  const loanSearch = page.getByLabel("Ausleihen suchen");
  await loanSearch.fill("Grün");
  assert.equal(await page.locator("tbody tr").count(), 1);
  assert.match(await page.locator(".catalog-top").innerText(), /1 Ausleihe angezeigt/);
  assert.match(await page.locator("tbody").innerText(), /Max Muster/);
  const detail = page.locator("tbody .book-link").filter({ hasText: "Wildes Grün" });
  await detail.click();
  await page.getByRole("button", { name: "Zurück zu Ausleihen" }).click();
  assert.equal(await loanSearch.inputValue(), "Grün");
  await detail.click();
  await page.getByRole("button", { name: "Ausleihe verlängern" }).click();
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  const history = page.locator(".history p").first();
  const lentUntil = /Fällig: [\d-]+/.exec(await history.innerText())[0];
  await page.getByLabel("Rückgabenotiz").fill("Fiktive Notiz");
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).press("Enter");
  const undo = page.locator(".return-notice").getByRole("button", { name: "Rückgängig" });
  await undo.and(page.locator(":focus")).waitFor();
  await page.getByText("Max Muster · Zurückgegeben", { exact: false }).waitFor();
  assert.equal(await page.getByLabel("Rückgabenotiz").count(), 0);
  await undo.click();
  await page.getByText("Max Muster · Ausgeliehen", { exact: false }).waitFor();
  assert.ok((await history.innerText()).includes(lentUntil), "Undo keeps the due date");
  assert.equal(await page.locator(".return-notice").count(), 0);
  assert.equal(await page.getByLabel("Rückgabenotiz").inputValue(), "");
  // The item page offers the Undo too, without the notice.
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  await page.locator(".return-notice").getByRole("button", { name: "Meldung schließen" }).click();
  await page.getByRole("button", { name: "Rückgabe zurücknehmen" }).click();
  await page.getByRole("button", { name: /Rückgabe erfassen/ }).click();
  await page.getByText("Max Muster · Zurückgegeben", { exact: false }).waitFor();
  assert.match(await page.locator(".detail-head .status").innerText(), /Verfügbar/);
  await page.getByRole("button", { name: "Zurück zu Ausleihen" }).click();
  assert.equal(await page.locator("tbody tr").count(), 0);
  assert.match(await page.locator(".catalog-top").innerText(), /0 Ausleihen angezeigt/);
  await page.reload();
  await page.locator("tbody tr").first().waitFor();
  const row = title => page.locator("tbody tr").filter({ hasText: title });
  const colour = locator => locator.evaluate(element => getComputedStyle(element).color);
  // All media and the item page mark it too, in a colour of its own.
  const overdue = row("Zwischen den Zeilen").locator(".status"), lent = row("Eine Karte für morgen").locator(".status");
  assert.equal((await overdue.innerText()).trim(), "Überfällig");
  assert.equal((await lent.innerText()).trim(), "Ausgeliehen");
  const lentColour = await colour(lent);
  assert.notEqual(await colour(overdue), lentColour);
  await page.getByRole("button", { name: "Zwischen den Zeilen ansehen", exact: true }).click();
  const badge = page.locator(".detail-head .status");
  assert.equal((await badge.innerText()).trim(), "Überfällig");
  assert.notEqual(await colour(badge), lentColour);
  await page.getByRole("button", { name: "Zurück zu Katalog" }).click();
  await nav("Ausleihe");
  assert.equal((await row("Zwischen den Zeilen").locator(".status").innerText()).trim(), "Überfällig");
  assert.equal((await row("Eine Karte für morgen").locator(".status").innerText()).trim(), "Ausgeliehen");
  await row("Zwischen den Zeilen").locator(".book-link").click();
  await page.getByText("Anna Beispiel · Überfällig ·", { exact: false }).waitFor();
  const inSevenDays = await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() + 7);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  });
  await page.getByRole("button", { name: "Ausleihe verlängern" }).click();
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  await page.getByText(`Fällig: ${inSevenDays}`, { exact: false }).waitFor();
  await page.getByText("Anna Beispiel · Ausgeliehen ·", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Zurück zu Ausleihen" }).click();
  assert.equal((await row("Zwischen den Zeilen").locator(".status").innerText()).trim(), "Ausgeliehen");
  // Extending in the row: new date and state; it is still due first, so the order stays.
  await page.reload();
  await page.locator("tbody tr").first().waitFor();
  await nav("Ausleihe");
  const titles = () => page.locator("tbody .book-link strong").allTextContents();
  assert.deepEqual(await titles(), ["Zwischen den Zeilen", "Eine Karte für morgen"]);
  const extend = page.getByRole("button", { name: "Verlängern: Zwischen den Zeilen" });
  await extend.press("Enter");
  await page.getByText("Die Ausleihe wurde verlängert.").waitFor();
  await extend.and(page.locator(":focus")).waitFor();
  assert.equal((await row("Zwischen den Zeilen").locator(".due").innerText()).trim(), inSevenDays);
  assert.equal((await row("Zwischen den Zeilen").locator(".status").innerText()).trim(), "Ausgeliehen");
  assert.deepEqual(await titles(), ["Zwischen den Zeilen", "Eine Karte für morgen"]);
  console.log("Browser: overdue label, extension from today and cleared label passed");
  console.log("Browser: shared views, search retention, counts, detail/back, keyboard focus, checkout, renewal, return and history passed");
} finally { await browser.close(); }
