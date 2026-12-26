# Tasks

`add-shelving-details` is merged. Before starting, take its library format version and call number field from `main`, and reapply the `staff-navigation` delta to the canonical requirement. Every task ends with `npm run build` and `npm test` passing and is committed on its own.

## 1. Library format

- [ ] 1.1 Add the `stocktakes` and `stocktake_items` tables with the one-running index as the next migration, with safety copy and checkpoint; update the version expectations in the existing tests; verify in `tests/library-rules.mjs` that the previous version upgrades with unchanged records and that an interrupted or failed upgrade leaves it, and run `node tests/crash-recovery.mjs`
- [ ] 1.2 Accept the new version in `electron/backup.ts`, delete stocktake rows with their copy, and remove stocktakes on legacy import with the notice extended in both languages; verify in the rule tests that a round trip keeps a running and a finished stocktake, earlier backups restore without any, and import removes them; run `node tests/backup-restore-ui.mjs`

## 2. Rules

- [ ] 2.1 Add `electron/stocktake.ts` with `overview`, `start`, `cancel` and the grouping into seen, on loan and not yet seen; verify in a new `tests/stocktake-rules.mjs`, added to `npm test` and the Windows CI job, the three scopes, excluded retired and lost copies, copies added, renamed, retired and deleted during the stocktake, lending, returning, extending and undoing a return, `borrowed` without a loan, legacy timestamps with offsets, the second start, and reopening the library
- [ ] 2.2 Add `scan` and `makeAvailable`; verify in `tests/stocktake-rules.mjs` every outcome and their precedence, case and spaces, two numbers differing only in case, that entries change no copy, loan or retirement, the "to sort out" rows, and the refusals of `makeAvailable`
- [ ] 2.3 Add `finish` with the `ERR_STOCKTAKE` code and message; verify in `tests/stocktake-rules.mjs` that only chosen copies become lost, a stale selection changes nothing, the result survives editing and deleting a copy, and it holds no borrower

## 3. Screen

- [ ] 3.1 Expose the calls through `electron/main.ts`, `preload.ts` and `src/api.ts`, add the sidebar entry and the start and cancel views; verify in a new `tests/stocktake-ui.mjs` that malformed arguments are refused, a stocktake survives a restart and can be cancelled, and update `tests/workspace-ui.mjs` and `tests/browser.mjs` for the entry and browser mode
- [ ] 3.2 Add the "Scan" view with outcomes, progress and "to sort out"; verify in `tests/stocktake-ui.mjs` by keyboard alone that the field is focused on opening, fast successive entries are all recorded, every outcome is announced in both languages, Return with Undo and "Make available" work, and Ctrl+F leaves and coming back shows the same state
- [ ] 3.3 Add the "Not yet seen" and "On loan" views with sorting; verify in `tests/stocktake-ui.mjs` the order with empty values last, borrower and due date, and an update after a return from the notice
- [ ] 3.4 Add the finishing view and the finished stocktakes; verify in `tests/stocktake-ui.mjs` that nothing is selected at first, Ctrl+F asks before dropping a selection, declining the confirmation changes nothing, the confirmation names the number, and the result and its missing list are shown
- [ ] 3.5 Add the screens to `tests/screenshots-ui.mjs`, verify them by eye in both themes and at 1366 by 768, and that `npm run test:theme` passes

## 4. Documentation and overall check

- [ ] 4.1 Describe the stocktake, the scanner setup, what counts as seen, and the upgrade and rollback in `DESKTOP.md`, the feature in `README.md`, and the new test commands in `AGENTS.md`; verify that the commands run as written
- [ ] 4.2 Measure a scan and the three views with 5,000 expected copies; verify that a scan shows its outcome without noticeable delay and record the figures in `DESKTOP.md`
- [ ] 4.3 Run `npm run build`, `npm test`, `npm run test:browser` and all affected interface tests; verify that they pass

## Workflow follow-up

- Archive the change on its branch with the canonical specs synced, after review.
