# Design

## Context

See `proposal.md` for motivation and dependency. Relevant current state:

- `electron/migrations.ts` brings a library to version 5, with one safety copy per step (`ensureSafetyCopy`). `electron/backup.ts` lists the tables of each restorable version and refuses others. `add-shelving-details` lands first, takes the next version (6) and makes restore name its columns; this change takes version 7.
- A copy is one row of `parity_catalog_items`; retirement is a row in `acq_retirements`. "On loan" means an open loan or the status `borrowed` (`Acquisitions.retire` in `electron/acquisitions.ts`, `canRetire` in `src/main.tsx`).
- Loans carry `checkout_date` and `return_date` as timestamps; `undoReturn` empties the return date again (`electron/library.ts`). An extension changes only the due date.
- `saveCatalog` allows the status `lost` for a copy that is neither on loan nor retired (`electron/library.ts`). No action sets it for a list of copies.
- Inventory numbers are unique but stored untrimmed and compared exactly (`catalog_id UNIQUE`, `Records.catalogItemByNumber`). `print-labels` puts the trimmed number into the barcode and defines the matching rule used below.
- Administrative tools are the `tools` array in `src/main.tsx`. Every entry is also shown in browser mode, where the tool shows `managementDesktopOnly` (Migration its own message). A tool's state is lost on leaving; `src/screens/Screen.tsx` provides busy, error and notice handling.
- `export-catalog-csv` renames the CSV entry to "CSV files" first.
- Ctrl+F is blocked only for the dialogs that `src/main.tsx` knows; other input is protected by `useUnsaved` (`src/unsaved.ts`).
- Legacy import deletes every table it does not fill (`Library.replaceLegacy`).

## Goals / Non-Goals

**Goals:**

- Outcomes and lists are derived from the current records, so lending, returning and editing during a stocktake need no hooks.
- Scanning stays quick with 5,000 copies.

**Non-Goals:**

- A scan log (who entered what, how often), undo of a single entry, or a way to add expected copies to a running stocktake.

## Decisions

### Membership is stored at the start; state is derived

Two tables:

```
stocktakes(id, started_at, finished_at NULL, scope_kind 'all'|'location'|'category', scope_value, result NULL)
stocktake_items(stocktake_id, catalog_item_id, expected 0|1, seen_at NULL, PRIMARY KEY(both))
```

A partial unique index allows one row without `finished_at`. Starting inserts an `expected` row for every copy of the chosen part that is neither retired nor `lost`. Location and category (`genre`) are offered and matched with the value lists and folding of the catalog filters (`src/catalog-list.ts` of `add-shelving-details`: trimmed, ignoring case), over copies that are not retired. Form suggestions are unaffected. Entering a copy sets `seen_at`, adding a row with `expected = 0` for one that was not expected.

Alternative: derive the expected copies live from the scope. Rejected: renaming a location or category while a stocktake runs would silently empty it, and copies added later would appear as missing.

Each expected, unretired copy is in exactly one group:

1. **seen**: `seen_at` set, or a loan of the copy has `checkout_date` or `return_date` at or after `started_at` (compared as moments, not text);
2. **on loan**: not seen, and on loan;
3. **not yet seen**: the rest.

Retired copies are filtered out on every read, so undoing a retirement brings an expected copy back with its `seen_at`. `Records.removeCatalogItem` deletes a copy's stocktake rows, so deletion rules stay as they are.

### One entry, one outcome

The entry reaches the main process as typed; a blank one is ignored. The copy is found over all copies, retired included, with the matching function of `print-labels`: the stored number equal to the entry, else the single number equal after trimming and ignoring case. Several such numbers give `ambiguous`, naming them; none gives `unknown`. Both store nothing. Otherwise the outcome is the first of `retired`, `lost`, `onLoan`, `outside`, `alreadySeen`, `seen`. `alreadySeen` uses the seen rule above, so a copy returned today and then scanned reads "already seen". Problems rank above it so that a second scan repeats the warning. `outside` covers another location or category and copies added since the start; the result shows location and category.

The warnings list is derived from the rows with `seen_at`: the copy is now retired, lost, on loan or has `expected = 0`. An entry shows the reasons that apply and disappears when none does; `expected = 0` never changes, so such a copy stays until the run ends. A warning missed while scanning is thus not lost. Only these rows are stored, not a log of entries. The screen keeps the last 20 outcomes in memory.

The list has no actions. Staff return a loan in Loans or on the item page, and change a lost status in the edit form; the run is unaffected by leaving. Alternative: Return and "Make available" buttons. Rejected: Return acts on whichever loan is open when clicked, a legacy `borrowed` copy has no loan to return, and a copy outside the run would stay listed after either action. Lists are not links to item pages: `staff-navigation` defines where a record returns to and which actions it offers.

### Finishing freezes a result

`finish(runId, markLost)` runs in one transaction. Every id must be in "not yet seen" and not `lost`, otherwise it fails with the new code `ERR_STOCKTAKE` and changes nothing; the screen reloads. A copy marked lost after the start stays in the missing list but cannot be selected. The chosen copies get the status `lost` through `Records.updateCatalogItem`. `result` then stores, as JSON like `acq_closed_years.summary`, the counts ("marked as lost" being the number changed here) and the missing copies (inventory number, title, author, location, call number, and whether finishing marked it or it was already lost). The stocktake's item rows are deleted. The missing list is therefore kept, needs no references to copies, and holds no personal data.

Alternative: keep counts only. Rejected: staff search for missing copies after finishing, and the list costs little.

Cancel deletes the running stocktake and its rows. `scan`, `finish` and `cancel` carry the run's id and fail with `ERR_STOCKTAKE` if it is not the running one.

### Screen

`src/screens/Stocktake.tsx`, a tool in the Management group after Reports (listed in browser mode too, with `managementDesktopOnly`), shows one of:

- **No stocktake running:** the start form (scope and value) and the finished stocktakes; selecting one shows its counts and missing list.
- **Running:** progress, start date and scope, then the views "Scan" (field, latest outcome large, the previous ones below, warnings), "Not yet seen" and "On loan", with "Finish" and "Cancel stocktake".
- **Finishing:** a view in the page, not a dialog, with checkboxes, "Select all", "Back" and "Finish stocktake". The selection registers with `useUnsaved`, so Ctrl+F asks before dropping it. The confirmation is `window.confirm`, as for other irreversible steps.

The scan field is never disabled. Each Enter takes the value, clears the field and calls `scan`; the main process is synchronous, so entries are handled in order. `scan` returns the outcome, the copy and the counts; the lists are loaded when their view is shown, and the warnings after each scan. The outcome area is a live region and uses the status colours of `src/theme.css`, with a different text and icon per outcome, so colour is not the only signal. The screen reloads when the loan revision of `src/main.tsx` changes. "Not yet seen" orders by location then call number, or by call number, missing values last, then by inventory number as the catalog sorts it (`add-shelving-details`); "On loan" orders by due date like Loans.

### Bridge

A desktop-only `stocktake` member of `DesktopLibraryApi`: `overview()`, `start(scope)`, `scan(runId, entry)`, `finish(runId, itemIds)`, `cancel(runId)`, with argument checks in `electron/main.ts` as for other channels. Rules live in `electron/stocktake.ts`; shared types in `src/stocktake.ts`. `finish` accepts more than `MAX_COPIES` ids, up to the number of expected copies.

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
- [A label holds the trimmed number, so of two numbers differing only in padding it finds the unpadded one] → Accepted; this follows the shared matching rule and needs two near-identical numbers.
- [A volunteer does not look at the screen while scanning] → Problems stay in the warnings.
- [A wrong entry counts a copy as seen] → Accepted; only an existing inventory number can be recorded. Cancelling starts over.
- [`export-catalog-csv` changes its navigation text while being applied] → Reapply only the "Stocktake" insertion to the then canonical requirement.

## Migration Plan

One additive step: safety copy `MiniBiblio.sqlite.before-v7.bak` (`ensureSafetyCopy` over all version 6 tables), two tables and the index in one transaction with the checkpoint `schema-v7-before-commit`, `user_version=7`. `backup.ts` accepts versions 3 to 7; only 7 lists the stocktake tables, children first (`stocktake_items`, `stocktakes`, then the existing ones), so that restore clears them before catalog rows and inserts parents before children. Version 6 columns and covers are restored as before. Rollback is as described in `DESKTOP.md`. Version numbers follow whatever `add-shelving-details` actually merged.

## Open Questions

- Warnings are informational, without Return or "Make available". The owner is being asked; shortcuts would be an addition to this design.
