# Design

## Context

See `proposal.md` for motivation and dependency. Relevant current state:

- `electron/migrations.ts` brings a library to version 6, with one safety copy per step (`ensureSafetyCopy`). `electron/backup.ts` lists the tables and columns of each restorable version and refuses others. Version 6 (`add-shelving-details`) only added catalog columns; this change takes version 7.
- A copy is one row of `parity_catalog_items`; retirement is a row in `acq_retirements`. "On loan" means an open loan or the status `borrowed` (`Acquisitions.retire` in `electron/acquisitions.ts`, `canRetire` in `src/main.tsx`).
- Loans carry `checkout_date` and `return_date` as timestamps; `undoReturn` empties the return date again (`electron/library.ts`). An extension changes only the due date.
- `saveCatalog` allows the status `lost` for a copy that is neither on loan nor retired (`electron/library.ts`). No action sets it for a list of copies.
- Inventory numbers are unique but stored untrimmed and compared exactly (`catalog_id UNIQUE`, `Records.catalogItemByNumber`).
- `print-labels` puts the stored number verbatim into the barcode, spaces included, and added `matchInventoryNumber(entry, copies)` in `src/inventory-match.ts`. `speed-up-cataloguing` added `compareInventoryNumbers` in `src/cataloguing.ts`.
- While a stocktake runs, copies also change through `editMany` (category, location, age, series, type; never the status) and through a CSV import (adds copies, or updates details of existing ones; never the status).
- Scanning happens with a phone: an app sends each code to a companion program on the computer, which types it at the cursor and presses Enter if set up so. Characters may arrive one by one or in one burst, and nobody may be looking at the screen.
- Administrative tools are the `tools` array in `src/main.tsx`, shown in the order of that array. Every entry is also shown in browser mode, where the tool shows `managementDesktopOnly` (Migration its own message). A tool's state is lost on leaving; `src/screens/Screen.tsx` provides busy, error and notice handling.
- `export-catalog-csv` renamed the CSV entry to "CSV files".
- Ctrl+F is blocked only for the dialogs that `src/main.tsx` knows; other input is protected by `useUnsaved` (`src/unsaved.ts`).
- Legacy import deletes every table it does not fill (`Library.replaceLegacy`).

## Goals / Non-Goals

**Goals:**

- Outcomes and lists are derived from the current records, so lending, returning and editing during a stocktake need no hooks.
- Scanning stays quick with 5,000 copies.

**Non-Goals:**

- A scan log (who entered what, how often), undo of a single entry, or a way to add expected copies to a running stocktake. Keeping the entries that found no copy is not such a log: it holds each of them once.

## Decisions

### Membership is stored at the start; state is derived

Three tables:

```
stocktakes(id, started_at, finished_at NULL, scope_kind 'all'|'location'|'category', scope_value, result NULL, missing NULL)
stocktake_items(stocktake_id, catalog_item_id, expected 0|1, seen_at NULL, PRIMARY KEY(both))
stocktake_entries(stocktake_id, entry, entered_at, PRIMARY KEY(stocktake_id, entry))
```

A partial unique index allows one row without `finished_at`. Starting inserts an `expected` row for every copy of the chosen part that is neither retired nor `lost`. Location and category (`genre`) are offered and matched with the value lists and folding of the catalog filters (`filterValues` and the folding in `src/catalog-list.ts`: trimmed, ignoring case), over copies that are not retired. Form suggestions are unaffected. Entering a copy sets `seen_at`, adding a row with `expected = 0` for one that was not expected.

Alternative: derive the expected copies live from the scope. Rejected: renaming a location or category while a stocktake runs would silently empty it, and copies added later would appear as missing.

Each expected, unretired copy is in exactly one group:

1. **seen**: `seen_at` set, or a loan of the copy has `checkout_date` or `return_date` at or after `started_at` (compared as moments, not text);
2. **on loan**: not seen, and on loan;
3. **not yet seen**: the rest.

Retired copies are left out of the three groups, the progress and the missing list, but stay in the warnings. So undoing a retirement brings an expected copy back with its `seen_at`. `Records.removeCatalogItem` deletes a copy's stocktake rows, so deletion rules stay as they are.

### One entry, one outcome

The entry reaches the main process untrimmed; a blank one is ignored. `matchInventoryNumber(entry, copies)` from `src/inventory-match.ts` is given all copies, retired included: an exact stored number wins, otherwise the numbers equal after trimming and ignoring case count. `several` gives the outcome `ambiguous`, naming them; `none` gives `unknown`. Neither records a copy; both keep the entry (see below). For `one` the outcome is the first of `retired`, `lost`, `onLoan`, `outside`, `alreadySeen`, `seen`. `alreadySeen` uses the seen rule above, so a copy returned today and then scanned reads "already seen". Problems rank above it so that a second scan repeats the warning. `outside` covers another location or category and copies added since the start; the result shows location and category.

The warnings list is derived from the rows with `seen_at`: the copy is now retired, lost, on loan or has `expected = 0`. An entry shows the reasons that apply and disappears when none does; `expected = 0` never changes, so such a copy stays until the run ends. A warning missed while scanning is thus not lost. The screen keeps the last 20 outcomes in memory.

The list has no actions. Staff return a loan in Loans or on the item page, and change a lost status in the edit form; the run is unaffected by leaving. Alternative: Return and "Make available" buttons. Rejected: Return acts on whichever loan is open when clicked, a legacy `borrowed` copy has no loan to return, and a copy outside the run would stay listed after either action. Lists are not links to item pages: `staff-navigation` defines where a record returns to and which actions it offers.

### Entries that found no copy are kept

An `unknown` or `ambiguous` entry is stored in `stocktake_entries` exactly as typed, once per text; entering it again only moves it to the front. No inventory number is longer than 20 characters, so an entry is kept up to 200 characters and then cut, marked with "…": it is never refused or dropped. The row refers to no copy. What it means is read from the records when shown, with the same matching as an entry: no copy (still unknown), several (named), or exactly one, because staff catalogued it or corrected a number. Then the row asks to enter the number again; the copy does not count as seen by itself. An entry that records a copy removes every kept entry that now means that copy.

The warnings list these entries below the copies, each with one button that removes it, without confirmation: it discards only a note. `remove(runId, entry)` is refused for a stocktake no longer running. After removing, the focus is in the scan field. By keyboard it is pressed like every control of a running stocktake (see Screen).

The finishing view names how many are still open and does not block finishing. Finishing and cancelling delete them; the result does not keep them. To group the 5,000 numbers once per call rather than once per entry, `matchInventoryNumber` is given the candidates with the same folded number.

Alternative: keep every such scan with its time. Rejected: the same label read twice would need two removals.

### Finishing freezes a result

`finish(runId, markLost)` runs in one transaction. Every id must be in "not yet seen" and not `lost`; the list may be empty. A repeated id is refused with `ERR_INPUT` before anything is counted or written. Otherwise, an id that does not qualify makes it fail with the new code `ERR_STOCKTAKE` and changes nothing; the screen reloads. A copy marked lost after the start stays in the missing list but cannot be selected. The chosen copies get the status `lost` through `Records.updateCatalogItem`. `result` then stores, as JSON like `acq_closed_years.summary`, the counts ("marked as lost" being the number changed here), and `missing` the missing copies (inventory number, title, author, location, call number, and whether finishing marked it or it was already lost). The stocktake's item and entry rows are deleted. The missing list is therefore kept, needs no references to copies, and holds no personal data.

Alternative: keep counts only. Rejected: staff search for missing copies after finishing, and the list costs little.

Cancel deletes the running stocktake and its rows. `scan`, `finish` and `cancel` carry the run's id and fail with `ERR_STOCKTAKE` if it is not the running one.

### Screen

`src/screens/Stocktake.tsx`, a tool in the Management group after Reports (listed in browser mode too, with `managementDesktopOnly`), shows one of:

- **No stocktake running:** the start form (scope and value) and the finished stocktakes; selecting one shows its counts and missing list.
- **Running:** progress, start date and scope, then the views "Scan" (field, latest outcome large, the previous ones below, warnings), "Not yet seen" and "On loan", with "Finish" and "Cancel stocktake".
- **Finishing:** a view in the page, not a dialog, with checkboxes, "Select all", "Back" and "Finish stocktake". The selection registers with `useUnsaved`, so Ctrl+F asks before dropping it.

The overview carries the counts of finished stocktakes only. `missing(id)` reads one list when it is opened: with years of history, reading all lists on every view switch took more than a second.

The scan field is never disabled. Each Enter takes the value, clears the field and calls `scan`; the main process is synchronous, so entries are handled in order. `scan` returns the outcome, the copy, the counts, the warnings and the kept entries, so that one entry is one call; the lists of copies not yet seen and on loan are loaded when their view is shown. The outcome area is a live region and uses the status colours of `src/theme.css`, with a different text and icon per outcome, so colour is not the only signal. The screen reloads when the loan revision of `src/main.tsx` changes. "Not yet seen" orders by location then call number, or by call number, missing values last, then by inventory number with `compareInventoryNumbers`; "On loan" orders by due date like Loans.

While the "Scan" view is shown, typed input reaches the field wherever the focus is: a character, or a paste, that would go to a button or to nothing moves the focus to the field first, and a click leaves the focus in the field. Otherwise a code scanned after a click elsewhere would be lost, and its Enter would press whatever button had the focus. The message of a failed entry goes with the next that works; the failed entry stays listed, also beyond the last 20.

### Keys and questions

A scanner types characters, spaces, Tab, Enter and line feeds (which Windows turns into Ctrl+Enter), at any moment and unwatched. So while a running stocktake is shown, Enter and Space, alone or with Ctrl, Shift or Meta, activate no button, link, select or checkbox of the window, the sidebar included. No typed text produces Alt: Alt+Enter activates the focused control, and the screen says so. Arrow keys work in a select as usual.

Cancelling and finishing ask in a dialog in the page, with buttons that name the step. The declining button has the focus. Enter and Escape decline; Space does nothing, because a space inside a code would close the question and leave the rest of the code to be recorded as another number. The other button takes a pointer click or Alt+Enter. The dialog is modal, is not dismissed by a click beside it, and belongs to the running stocktake's component, so it goes with it. While it is open nothing typed is redirected to the scan field. The chosen ids are taken when it opens, and the scan field is cleared: the first half of a code cut off by the question would otherwise be joined by the next one.

Alternative: the operating system's box (`dialog.showMessageBox`) with the declining button as default. Rejected: a Tab from a scanner moves to the confirming button and the next Enter presses it, which the application cannot prevent there.

### Bridge

A desktop-only `stocktake` member of `DesktopLibraryApi`: `overview()`, `start(scope)`, `scan(runId, entry)`, `remove(runId, entry)`, `finish(runId, itemIds)`, `cancel(runId)`, `missing(id)`, with argument checks in `electron/main.ts` as for other channels. Rules live in `electron/stocktake.ts`; shared types in `src/stocktake.ts`. `finish` accepts more than `MAX_COPIES` ids, up to the number of expected copies.

### German labels

| English | German |
| --- | --- |
| Stocktake (entry and title) | Inventur |
| Scope / Whole collection / Location / Category | Umfang / Gesamter Bestand / Standort / Kategorie |
| Start stocktake / Cancel stocktake | Inventur starten / Inventur abbrechen |
| Inventory number (field) | Inventarnummer |
| Scan / Not yet seen / On loan | Erfassen / Noch nicht gesehen / Ausgeliehen |
| Seen / Already seen / Unknown number | Gesehen / Schon gesehen / Unbekannte Nummer |
| Number matches several copies | Nummer passt zu mehreren Medien |
| Already lost | Bereits als verloren geführt |
| Not part of this stocktake | Gehört nicht zu dieser Inventur |
| Marked as lost | Als verloren geführt |
| Retired | Ausgesondert |
| On loan according to the records | Laut Ausleihe verliehen |
| Warnings | Hinweise |
| Entry / Remove | Eingabe / Entfernen |
| Now one copy: {title} · {number}. Please scan it again. | Passt jetzt zu {title} · {number}. Bitte noch einmal scannen. |
| 1 unknown or ambiguous entry is still open. / {count} … are | 1 unbekannte oder mehrdeutige Eingabe ist noch offen. / {count} … Eingaben sind |
| {seen} of {expected} seen | {seen} von {expected} gesehen |
| Finish / Finish stocktake | Abschließen / Inventur abschließen |
| Select all / Mark as lost | Alle auswählen / Als verloren markieren |
| Finished stocktakes | Abgeschlossene Inventuren |
| Expected / Missing / Marked as lost | Erwartet / Fehlend / Als verloren markiert |
| Sort by / Call number | Sortierung / Signatur |

Existing labels (`src/i18n.ts`) are reused where the wording is already there.

## Risks / Trade-offs

- [A checkout or return recorded without the copy in hand counts it as seen] → Accepted; this is the rule staff know from comparable programs.
- [A scanner set to another keyboard layout types `/` wrongly] → Such entries show as unknown with the typed text; `print-labels` documents the setup.
- [A volunteer does not look at the screen while scanning] → Problems stay in the warnings, including unknown and ambiguous numbers.
- [A code is scanned while a question is open] → It declines the question or is ignored, and is not recorded; `DESKTOP.md` says to scan it again.
- [Enter and Space do not work as usual on controls of a running stocktake] → Accepted for safety; the screen and `DESKTOP.md` name Alt+Enter.
- [A wrong entry counts a copy as seen] → Accepted; only an existing inventory number can be recorded. Cancelling starts over.

## Migration Plan

One additive step: safety copy `MiniBiblio.sqlite.before-v7.bak` (`ensureSafetyCopy` over all version 6 tables), three tables and the index in one transaction with the checkpoint `schema-v7-before-commit`, `user_version=7`. `backup.ts` accepts versions 3 to 7 and refuses a version 7 file whose stocktake values the application cannot have written (types, dates, the counts and missing copies as JSON, more than one running stocktake), before anything is replaced; only 7 lists the stocktake tables, children first (`stocktake_entries`, `stocktake_items`, `stocktakes`, then the existing ones), so that restore clears them before catalog rows and inserts parents before children. Version 6 columns and covers are restored as before. Rollback is as described in `DESKTOP.md`. The format sequence is 5, 6 (`add-shelving-details`), 7 (this change).
