# Design

## Context

See `proposal.md` for motivation and dependency. Relevant current state:

- `electron/migrations.ts` brings a library to version 5, with one safety copy per step (`ensureSafetyCopy`). `electron/backup.ts` lists the tables of each restorable version and refuses others. `add-shelving-details` lands first and takes the next version (6); this change takes the one after it (7).
- A copy is one row of `parity_catalog_items`; retirement is a row in `acq_retirements`. "On loan" means an open loan or the status `borrowed` (`Acquisitions.retire` in `electron/acquisitions.ts`, `canRetire` in `src/main.tsx`).
- Loans carry `checkout_date` and `return_date` as timestamps; `undoReturn` empties the return date again (`electron/library.ts`). An extension changes only the due date.
- `saveCatalog` allows the status `lost` for a copy that is neither on loan nor retired (`electron/library.ts`). No action sets it for a list of copies.
- Inventory numbers are unique but compared case-sensitively (`catalog_id UNIQUE`, `Records.catalogItemByNumber`).
- Administrative tools are the `tools` array in `src/main.tsx`; each is desktop only and shows `managementDesktopOnly` in browser mode. Their state is lost on leaving, and `src/screens/Screen.tsx` provides busy, error and notice handling.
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

A partial unique index allows one row without `finished_at`. Starting inserts an `expected` row for every copy of the chosen part that is neither retired nor `lost`. Location and category (`genre`) match the stored text exactly; the offered values are the distinct non-empty ones of copies that are not retired. Entering a copy sets `seen_at`, adding a row with `expected = 0` for one that was not expected.

Alternative: derive the expected copies live from the scope. Rejected: renaming a location or category while a stocktake runs would silently empty it, and copies added later would appear as missing.

Each expected, unretired copy is in exactly one group:

1. **seen**: `seen_at` set, or a loan of the copy has `checkout_date` or `return_date` at or after `started_at` (compared as moments, not text);
2. **on loan**: not seen, and on loan;
3. **not yet seen**: the rest.

Retired copies are filtered out on every read. `Records.removeCatalogItem` deletes a copy's stocktake rows, so deletion rules stay as they are.

### One entry, one outcome

The entry is trimmed and matched exactly, else case-insensitively if that finds exactly one copy. The outcome is the first of `retired`, `lost`, `onLoan`, `outside`, `alreadySeen`, `seen`; unknown numbers give `unknown` and store nothing. `alreadySeen` uses the seen rule above, so a copy returned today and then scanned reads "already seen". Problems rank above "already seen" so that a second scan repeats the warning. `outside` covers another location or category and copies added since the start; the result shows location and category.

The "to sort out" list is derived from the rows with `seen_at` whose copy is now retired, lost, on loan or not expected. So a warning missed while scanning is not lost, and it disappears once dealt with. Return reuses `returnLoan` of `src/main.tsx` (with its Undo notice). "Make available" calls a stocktake method that accepts only a copy that is `lost` and not retired. Retired and outside copies get no action; the list shows what to do elsewhere. Lists are not links to item pages: `staff-navigation` defines where a record returns to and which actions it offers, and the lists already show what is needed at the shelf.

### Finishing freezes a result

`finish(markLost)` runs in one transaction. Every id must be in "not yet seen", otherwise it fails with the new code `ERR_STOCKTAKE` and changes nothing; the screen reloads. The chosen copies get the status `lost` through `Records.updateCatalogItem` (copies already `lost` are left alone). `result` then stores, as JSON like `acq_closed_years.summary`, the counts and the missing copies (inventory number, title, author, location, call number, marked lost). The stocktake's item rows are deleted. The missing list is therefore kept, needs no references to copies, and holds no personal data.

Alternative: keep counts only. Rejected: staff search for missing copies after finishing, and the list costs little.

Cancel deletes the running stocktake and its rows. Changes made through the "to sort out" actions stay, because they were real.

### Screen

`src/screens/Stocktake.tsx`, a tool in the Management group after Reports, shows one of:

- **No stocktake running:** the start form (scope and value) and the finished stocktakes; selecting one shows its counts and missing list.
- **Running:** progress, start date and scope, then the views "Scan" (field, latest outcome large, the previous ones below, "to sort out"), "Not yet seen" and "On loan", with "Finish" and "Cancel stocktake".
- **Finishing:** a view in the page, not a dialog, with checkboxes, "Select all", "Back" and "Finish stocktake". The selection registers with `useUnsaved`, so Ctrl+F asks before dropping it. The confirmation is `window.confirm`, as for other irreversible steps.

The scan field is never disabled. Each Enter takes the value, clears the field and calls `scan`; the main process is synchronous, so entries are handled in order. `scan` returns the outcome, the copy and the counts; the lists are loaded when their view is shown, and "to sort out" after each scan. The outcome area is a live region and uses the status colours of `src/theme.css`, with a different text and icon per outcome, so colour is not the only signal. The screen reloads when the loan revision of `src/main.tsx` changes.

### Bridge

A desktop-only `stocktake` member of `DesktopLibraryApi`: `overview()`, `start(scope)`, `scan(number)`, `makeAvailable(itemId)`, `finish(itemIds)`, `cancel()`, with argument checks in `electron/main.ts` as for other channels. Rules live in `electron/stocktake.ts`; shared types in `src/stocktake.ts`. `finish` accepts more than `MAX_COPIES` ids, up to the number of expected copies.

### German labels

| English | German |
| --- | --- |
| Stocktake (entry and title) | Inventur |
| Scope / Whole collection / Location / Category | Umfang / Gesamter Bestand / Standort / Kategorie |
| Start stocktake / Cancel stocktake | Inventur starten / Inventur abbrechen |
| Inventory number (field) | Inventarnummer |
| Scan / Not yet seen / On loan | Erfassen / Noch nicht gesehen / Ausgeliehen |
| Seen / Already seen / Unknown number | Gesehen / Schon gesehen / Unbekannte Nummer |
| Not part of this stocktake | Gehört nicht zu dieser Inventur |
| Marked as lost | Als verloren geführt |
| Retired | Ausgesondert |
| On loan according to the records | Laut Ausleihe verliehen |
| To sort out | Zu klären |
| Return / Make available | Zurückgeben / Als verfügbar führen |
| {seen} of {expected} seen | {seen} von {expected} gesehen |
| Finish / Finish stocktake | Abschließen / Inventur abschließen |
| Select all / Mark as lost | Alle auswählen / Als verloren markieren |
| Finished stocktakes | Abgeschlossene Inventuren |
| Expected / Missing / Marked as lost | Erwartet / Fehlend / Als verloren markiert |
| Sort by / Call number | Sortieren nach / Signatur |

Existing labels (`src/i18n.ts`) are reused where the wording is already there.

## Risks / Trade-offs

- [A checkout or return recorded without the copy in hand counts it as seen] → Accepted; this is the rule staff know from comparable programs.
- [A scanner set to another keyboard layout types `/` in an inventory number wrongly] → Every such entry shows as unknown with the typed text; `DESKTOP.md` says to match the layouts.
- [A volunteer does not look at the screen while scanning] → Problems stay in "to sort out".
- [A wrong entry counts a copy as seen] → Accepted; only an existing inventory number can be recorded. Cancelling starts over.
- [`staff-navigation` is changed by several planned changes] → Before apply and archive, reapply only the "Stocktake" insertion to the then canonical requirement text.

## Migration Plan

One additive step: safety copy `MiniBiblio.sqlite.before-v7.bak` (`ensureSafetyCopy` over the version 6 tables), two tables and the index, `user_version=7`. `backup.ts` accepts versions 3 to 7. Rollback is as described in `DESKTOP.md`: restore the safety copy under the earlier application version. Version numbers follow whatever `add-shelving-details` actually merged.

## Open Questions

Each is decided as stated; the owner may change it.

- Copies marked as lost before the start are not expected. A scan reports them.
- "To sort out" offers Return and "Make available", both explicit actions, beyond showing the outcome.
- The missing list of a finished stocktake is kept; finished stocktakes cannot be deleted.
- A missing copy can be marked as lost only while finishing; later through the item's edit form.
- No sound. Feedback is visual only.
- Only inventory numbers are accepted, not ISBNs.
- The entry sits after Reports in the Management group, although it is used during everyday work.
