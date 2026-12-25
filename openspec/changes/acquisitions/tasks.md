# Tasks

Acceptance criteria and their proof. "Rules" is `tests/acquisition-rules.mjs` (headless, `npm run test:acquisitions`, part of `npm test` and Windows CI). "UI" is `tests/acquisitions-ui.mjs` (Electron run on an isolated profile, `npm run test:acquisitions-ui`, manual). All test data is fictional; native dialogs and `shell.openPath` are replaced in the UI run.

| Id | Criterion | Proof | Tasks |
|---|---|---|---|
| AC1 | Invoice | Rules: invoice; UI: invoice | 3.1, 3.2 |
| AC2 | Donated media | Rules: donations; UI: donations | 4.1 |
| AC3 | Balance exact to the cent, negative warns only | Rules: money, balance; UI: budget | 2.1, 2.2, 3.1 |
| AC4 | Retirement and undo | Rules: retirement; UI: selection, retiring and undo in the catalog | 5.1, 5.2, 5.3 |
| AC5 | Yearly PDF without donor names or notes | Rules: summary data and HTML; UI: text of the generated PDF | 8.1, 8.2 |
| AC6 | Closing and reopening in every edit path | Rules: one case per writer; UI: closing | 7.1, 7.2 |
| AC7 | Upgrade, v3 restore, new backup | Rules: upgrade, backup, restore | 1.1, 1.2, 6.1 |
| AC8 | Legacy import | Rules: legacy replacement; UI: warning | 1.3, 9.1 |
| AC9 | Deletion protection | Rules: deletion | 3.1, 5.1, 7.1 |
| AC10 | German and English under Management, sidebar unchanged | UI: navigation in both languages | 2.2, 9.1 |
| AC11 | Invoice files including backup and restore | Rules: files; UI: attach, open, save | 6.1, 6.2 |

## 1. Stored data

- [ ] 1.1 (AC7) Add schema version 4 and the generalized safety-copy reuse as in design.md, and add `tests/acquisition-rules.mjs` with its `package.json` script, `npm test` entry and CI step; update the version assertions and the v2 simulation in existing tests. Verify with rules that a v3 library upgrades with `.before-v4.bak` and unchanged rows, that an interrupted upgrade completes on retry, and that `npm test` and `node tests/crash-recovery.mjs` pass.
- [ ] 1.2 (AC7) Accept version 3 and 4 sources in backup validation and restore all version 4 tables. Verify with rules that rows seeded directly in every `acq_` table survive backup and restore, that a v3 backup restores into a library with such rows leaving them empty, and that damaged or unsupported sources are still rejected.
- [ ] 1.3 (AC8) Make legacy replacement delete all `acq_` data and name that loss in the German and English confirmation. Verify with rules that the safety copy holds the earlier rows and none remain after import, and that an export with status `retired` is refused; `npm run test:legacy` passes.

## 2. Budget

- [ ] 2.1 (AC3) Add amount parsing, formatting and balance calculation in `src/acquisitions.ts` and money entries with the single dated opening balance in `Acquisitions`. Verify with rules covering comma and point input, more than two decimals, limits, sums such as 0.10 + 0.20, a second opening balance, records before, on and after the opening date, a negative balance, and edit and delete.
- [ ] 2.2 (AC3, AC10) Add the IPC and preload operations and the Acquisitions tool with balance, per-kind totals, money entries, not-counted marks and the negative warning. Verify with the UI run in German and English that the tool is under Management with three sidebar entries, entries can be added, corrected and deleted, the warning appears without blocking, and browser mode says desktop-only (`npm run test:browser` passes).

## 3. Invoices

- [ ] 3.1 (AC1, AC3, AC9) Add invoice save and delete with new and existing copies, the invoice part of the balance, and refusal to delete a copy on an invoice. Verify with rules covering totals with shipping, atomic rejection without consuming catalog IDs, origin exclusivity, removing a line, deleting an invoice and deletion protection.
- [ ] 3.2 (AC1) Add the invoice list and form with the copy picker, and show origin on the catalog record. Verify with the UI run that one save creates a new copy and links an existing one, the record shows supplier, date and price, an untouched copy shows "not recorded", and an invoice can be corrected and deleted.

## 4. Donated media

- [ ] 4.1 (AC2) Add donation records for new and existing copies, their list and form, and the donation origin on the catalog record. Verify with rules that origins stay exclusive, the balance is unchanged, records can be changed and removed and a deletable copy takes its record with it, and with the UI run that recording with and without a donor name shows on the records.

## 5. Retirement

- [ ] 5.1 (AC4, AC9) Add retire and undo, refuse checkout and status changes of retired copies, and remove the retirement when a deletable copy is deleted. Verify with rules covering several copies at once, atomic refusal with one on loan, undo restoring status, origin and history, a lost copy staying current until retired, and CSV update of a retired copy.
- [ ] 5.2 (AC4) Add the retired media view, the record's date, reason and note, "Retire" on the open record with the dialog, and "Undo retirement", without checkout there and with the status control disabled. Verify with the UI run in German and English that a retired copy is absent from the other views and their search, is found in the retired view with its history, returns after undo, and that a copy on loan cannot be retired.
- [ ] 5.3 (AC4) Add selection in the list of all media and retiring the selection through the same dialog, as in design.md. Verify with the UI run using only the keyboard that several copies are selected across two searches, the hidden count and the dialog list are right, filtering keeps and switching views clears the selection, and cancel changes nothing; with `npm run test:browser` that browser mode has no selection, retire action or retired view; and that `node tests/catalog-title-wrap.mjs` and `node tests/keyboard-ui.mjs` still pass with the added column.

## 6. Invoice files

- [ ] 6.1 (AC11, AC7) Add file storage, listing without contents, removal with their invoice, the 20 MB limit and the open allowlist. Verify with rules covering exactly 20 MB and one byte more, all-or-none for a selection, allowed and refused extensions including unusual names, and byte-identical contents after backup and restore.
- [ ] 6.2 (AC11) Add attach, open, save and remove on the saved invoice with dialogs in the main process and temp-folder cleanup. Verify with the UI run that a PDF is handed to the system from a generated name, another type offers only saving, the saved bytes match, and the temp folder is empty after restart. Note in `DESKTOP.md` that files enlarge backups and safety copies.

## 7. Year closing

- [ ] 7.1 (AC6, AC9) Add close and reopen and the `assertOpen` guard on every writer listed in design.md, including deletion protection for copies counted in a closed year, and reject adding, changing or deleting the opening balance while any year is closed. Verify with rules that an opening balance dated after a closed year is refused and that year's balances stay the same, that change and delete are refused and work after reopening every year, that close order, current year and latest-first reopening hold, that each writer is rejected for a closed year and for moving a record into or out of one, and that it succeeds after reopening.
- [ ] 7.2 (AC6) Add closing and reopening with confirmation and locked state in the lists and forms. Verify with the UI run that locked records cannot be changed from any section, the opening balance is disabled with its reason, a retirement of a closed year cannot be undone on the record and the dialog cannot date a retirement into it, files can still be opened and saved, and reopening restores editing.

## 8. Yearly summary

- [ ] 8.1 (AC5) Add the summary data and its escaped German and English HTML. Verify with rules that only the chosen year's records appear, the balances reconcile, the opening-year and earlier-year cases match the specs, markup in titles is escaped, no donor name or note occurs, and a closed year's summary data is identical before and after every kind of write dated in an open year, including a CSV update that changes no title.
- [ ] 8.2 (AC5) Add PDF export through the hidden window and the `pdfjs-dist` development dependency. Verify with the UI run that the extracted text of the generated PDF contains the expected records and totals in both languages and none of the seeded donor names or notes, and that attached files are not in it.

## 9. Integration

- [ ] 9.1 (AC8, AC10) Document the module, upgrade and rollback in `DESKTOP.md`, then verify that `npm run build`, `npm test`, `npm run test:desktop`, `npm run test:browser`, `npm run test:acquisitions-ui`, `node tests/parity-ui.mjs`, `node tests/backup-restore-ui.mjs` and `openspec validate acquisitions --strict` pass, extending the UI run to check the legacy import warning and every module text in German and English.

## Workflow follow-up

- Archive the change, syncing the canonical specs.
