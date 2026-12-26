# Tasks

Start after `speed-up-cataloguing` and `review-unborrowed-media` are on `main`.

## 1. Library format version 6

- [ ] 1.1 Add the four columns as migration to version 6 with safety copy, second copy name and checkpoint; verify in `tests/library-rules.mjs` that libraries of versions 3 to 5 upgrade with unchanged records and covers, that a failure at the version 6 step leaves a version 3 or 4 library at version 5 with unchanged records and a retry completes it, that a changed version 5 safety copy is kept and a second one written, and that the column refuses 1.5 and 100
- [ ] 1.2 Accept backups of versions 3 to 6 in `electron/backup.ts` and restore with named columns; verify with rule tests that a round trip returns the four values, that version 3, 4 and 5 backups restore with them empty, and that a damaged or unknown version and a version 6 backup holding the age 1.5 are refused with the library unchanged
- [ ] 1.3 Update the version expectations in the existing tests and the upgrade and rollback section of `DESKTOP.md`; verify that `npm test`, `node tests/crash-recovery.mjs`, `node tests/backup-restore-ui.mjs` and `node tests/preview-backup-restore.mjs` pass

## 2. Shelving details of a copy

- [ ] 2.1 Store and return the four values (types, `Records` limits, `saveCatalog`, `listCatalog`, `listBooks` with media type, IPC field list); verify in `tests/library-rules.mjs` trimming, ages 0 and 99, refusal of 100, -1, 1.5 and over-long texts, that CSV update keeps them, and in `tests/legacy-validation.mjs` or the rule tests that a legacy import leaves them empty
- [ ] 2.2 Add the inputs with suggestions for call number and series to `CatalogEditor` in both languages; verify in `tests/staff-catalog.mjs` that they save, are offered again and count as unsaved input
- [ ] 2.3 Show filled values on the item page; verify in `tests/staff-catalog.mjs` that empty ones have no label and age 0 is shown
- [ ] 2.4 Confirm that "Add another copy" carries the four values over (`copyDraft` in `src/cataloguing.ts` keeps them); verify with a case in the headless test and in the interface script that `speed-up-cataloguing` added

## 3. Search, filters and sorting

- [ ] 3.1 Extend `searchMedia` with the new fields, the two tiers and the `order` argument, and pass `"input"` from `src/loans.ts`; verify in `tests/media-search.mjs` that existing cases, including the record ID, pass unchanged and new ones cover each new field, exact matches first while sorted, and one query matching in both tiers with and without `"input"`; verify that query's due-date order in Loans in `tests/catalog-list.mjs`
- [ ] 3.2 Write `src/catalog-list.ts` with filters, value lists, the group lacking only an age (for the hidden count) and comparators (inventory numbers through `compareInventoryNumbers`, with mixed-year and custom numbers); verify with a new `tests/catalog-list.mjs` covering every scenario of the `catalog-list` spec that needs no interface, and that `npm test` and the Windows CI job run it and `tests/media-search.mjs`
- [ ] 3.3 Add the sort select, the filter button and row, "Clear filters", the hidden count, the empty state and the value under the title to the media list, searching only after all filters; verify with a new `tests/catalog-list-ui.mjs` covering combined filters, clearing all, turning off only "Not borrowed for" with a sort kept, both empty texts, selection, the hidden count beside a query and other filters, return from a record, reset on opening Catalog, search order with "Not borrowed for" at Standard and sorted, both languages, and that browser mode offers neither (`npm run test:browser`)
- [ ] 3.4 Fit the layout; verify in `tests/workspace-ui.mjs` eight complete rows at 1366 by 688 without filters and at 1366 by 768 with the filter row open, also with "Not borrowed for" on, nothing wider than the workspace in that state also at 620 pixels, and that `npm run test:theme` passes

## 4. Documentation and overall check

- [ ] 4.1 Describe the details, search, filters, sorting and the treatment of media without an age in `DESKTOP.md` and `PARITY_REVIEW.md`, and the new test commands; verify that the documented commands run as written
- [ ] 4.2 Add filled details and an open filter row to `tests/screenshots-ui.mjs`; verify media list, item page and catalog form by eye in both themes and languages
- [ ] 4.3 Run `npm run build`, `npm test` and all affected interface tests, including `tests/acquisitions-ui.mjs` and `tests/loans-ui.mjs`; verify that they pass

## Workflow follow-up

- Archive the change on its branch with the canonical specs synced, after review.
