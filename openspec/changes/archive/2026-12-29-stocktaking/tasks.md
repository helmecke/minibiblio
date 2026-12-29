# Tasks

`speed-up-cataloguing`, `add-shelving-details`, `export-catalog-csv`, `edit-several-media` and `print-labels` are merged; the library is at format 6. Every task ends with `npm run build` and `npm test` passing and is committed on its own.

## 1. Library format

- [x] 1.1 Add the `stocktakes` and `stocktake_items` tables with the one-running index as the next migration, with safety copy over all tables of the previous version and checkpoint; update the version expectations in the existing tests; verify in `tests/library-rules.mjs` that a library from before stocktaking upgrades with unchanged records, shelving details and covers, that an interrupted or failed upgrade leaves the last completed format and the retry reuses the safety copy, that a format 5 library whose format 7 step fails stays at format 6 with unchanged records and a retry completes it, and that a safety copy differing from the library is kept and a second one written; run `node tests/crash-recovery.mjs`
- [x] 1.2 Accept the new version in `electron/backup.ts`, delete stocktake rows with their copy, and remove stocktakes on legacy import with the notice extended in both languages; verify in the rule tests that restoring backups of versions 3 to 6 over a running stocktake leaves none, that a round trip keeps a finished and a running stocktake including rows of copies not expected, that a failed restore keeps the current one, and that import removes them; run `node tests/backup-restore-ui.mjs`

## 2. Rules

- [x] 2.1 Add `electron/stocktake.ts` with `overview`, `start`, `cancel` and the grouping into seen, on loan and not yet seen; verify in a new `tests/stocktake-rules.mjs`, added to `npm test` and the Windows CI job, the three scopes with values differing in case and spaces, excluded retired and lost copies, copies added, renamed, deleted, retired and un-retired during the stocktake, lending, returning, extending and undoing a return, `borrowed` without a loan, legacy timestamps with offsets, the second start, a stale cancel, and reopening the library
- [x] 2.2 Add `scan` with `matchInventoryNumber` from `src/inventory-match.ts`; verify in `tests/stocktake-rules.mjs` every outcome and their precedence, exact before normalised, that the raw entry " A1" records only the copy " A1" beside "A1", ambiguity recording nothing, a stale run id, that entries change no copy, loan or retirement, and when warnings appear and disappear
- [x] 2.3 Add `finish` with the `ERR_STOCKTAKE` code and message; verify in `tests/stocktake-rules.mjs` that only chosen copies become lost, copies lost after the start are refused as a choice and counted apart, an empty list finishes without marking, a repeated id, a stale selection or a stale run id changes nothing, retired warnings remain while retired copies leave the counts, the result survives editing and deleting a copy, and it holds no borrower

## 3. Screen

- [x] 3.1 Expose the calls through `electron/main.ts`, `preload.ts` and `src/api.ts`, add the sidebar entry and the start and cancel views; verify in a new `tests/stocktake-ui.mjs` that malformed arguments are refused and a stocktake survives a restart and can be cancelled; update the sidebar assertions in `tests/staff-management.mjs`, `tests/acquisitions-ui.mjs` and `tests/workspace-ui.mjs`, and check the browser-mode message in `tests/browser.mjs`
- [x] 3.2 Add the "Scan" view with outcomes, progress and warnings; verify in `tests/stocktake-ui.mjs` by keyboard alone that the field is focused on opening, at least 200 entries typed without pause, as single characters and as bursts, are each recorded once with their outcome, typed input reaches the field after a click or Tab moved the focus, at most 20 outcomes are shown, every outcome is announced in both languages, the warnings offer no action, and a return made in Loans is reflected on coming back
- [x] 3.3 Add the "Not yet seen" and "On loan" views with sorting; verify in `tests/stocktake-ui.mjs` the order with empty values last and by `compareInventoryNumbers`, borrower and due date, an update after returning in Loans and reopening Stocktake, and after Undo in the return notice
- [x] 3.4 Add the finishing view and the finished stocktakes; verify in `tests/stocktake-ui.mjs` that nothing is selected at first, Ctrl+F asks before dropping a selection, declining the confirmation changes nothing, the confirmation names the number, and the result and its missing list are shown
- [x] 3.5 Add the screens to `tests/screenshots-ui.mjs`, verify them by eye in both themes and languages at 1366 by 688 and at widths of 1050, 900 and just above 700 pixels, and that `npm run test:theme` passes

## 4. Documentation and overall check

- [x] 4.1 Describe the stocktake, what counts as seen, and the upgrade and rollback in `DESKTOP.md`, referring to the scanner setup described for labels and saying that the scanner must send Enter and how to check it, the feature in `README.md`, and the new test commands in `AGENTS.md`; verify that the commands run as written
- [x] 4.2 Measure with 5,000 expected copies; verify that a scan shows its outcome within 200 ms and each view opens within 1 s, and record the figures in `DESKTOP.md`
- [x] 4.3 Run `npm run build`, `npm test`, `npm run test:browser` and all affected interface tests; verify that they pass

## 5. Entries that found no copy

- [x] 5.1 Keep unknown and ambiguous entries in the library (part of the format 7 step), in backups, gone with cancel, finish and legacy import, with `remove` in the rules; verify in `tests/stocktake-rules.mjs`, `tests/library-rules.mjs` and `node tests/crash-recovery.mjs`
- [x] 5.2 List them in the warnings with a remove button and name their number in the finishing view; verify in `tests/stocktake-ui.mjs` what each means, restart, removal by keyboard, focus, that no scanned code removes one, and scans within 200 ms with several hundred of them in `tests/stocktake-speed.mjs`
- [x] 5.3 Keep status and other translated words unbroken at 701 pixels in both languages; verify in `tests/stocktake-ui.mjs`, and describe the behaviour in `DESKTOP.md`

## 6. Review corrections

- [x] 6.1 Ask before cancelling and finishing in a dialog that no typed input can confirm; verify in `tests/stocktake-ui.mjs` with key events through Chromium, and once with Windows key messages
- [x] 6.2 Let no scanned code activate any control of a running stocktake, with Alt+Enter for the keyboard; verify in `tests/stocktake-ui.mjs`
- [x] 6.3 Refuse a backup with damaged stocktake data; verify in `tests/library-rules.mjs`
- [x] 6.4 Read a finished stocktake's missing copies only when it is opened; verify in `tests/stocktake-rules.mjs` and measure with 30 finished stocktakes in `tests/stocktake-speed.mjs`
- [x] 6.5 Clear the message of a failed entry with the next success and keep the entry listed; verify in `tests/stocktake-ui.mjs`

- [x] 6.6 Clear the scan field when a question opens, refuse a backup with two running stocktakes, check that a held Alt+Enter acts once, and complete the keyboard and phone notes in `DESKTOP.md`; verify in `tests/stocktake-ui.mjs` and `tests/library-rules.mjs`

## Workflow follow-up

- Archive the change on its branch with the canonical specs synced, after review.
