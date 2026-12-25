# Tasks

Start only after `apply-paper-design` is merged and archived; rebase this branch on `main` first and check the MODIFIED requirements here against the archived specs.

Every task ends with `npm run build` and `npm test` passing and is committed on its own. UI scripts need a current build and use disposable profiles. A test is changed only where a spec delta changes the behaviour it asserts; state which one in the commit.

`npm run test:browser` expects a dev server on `127.0.0.1:5173` that serves this checkout. Do not stop a server you did not start; if another checkout holds the port, say so and ask.

`tests/loans-ui.mjs` is one new Electron script that grows with the tasks in groups 2 and 3.

## 1. Library rules

- [ ] 1.1 Let `returnBook` return a return id and add `undoReturn` with the receipt and checks of `design.md`, the `ERR_UNDO` code and its German and English message; verify in `tests/library-rules.mjs` that Undo restores the stored loan row (except `updated_at`) and medium status for a normal and an imported overdue loan, with and without a return note and earlier notes; that it is refused, changing nothing, after a new loan (open or already returned), a retirement, a status change, a borrower status change, a second return, and a repeated Undo; that it still works after a title edit; and that legacy import drops the receipt. (AC12)
- [ ] 1.2 Add `checkoutMany`; verify in `tests/library-rules.mjs` that three media get loans with one due date and note, and that an on-loan, damaged, retired, or missing medium in any position, an inactive patron, a duplicate id, an empty list, and an invalid period leave loans and media unchanged, the medium cases reporting that medium's id. (AC14)
- [ ] 1.3 Add `listPatronLoans` and the membership number on borrowers, ordered by name; verify in `tests/library-rules.mjs` that open, overdue, returned, and lost loans of one of two equally named patrons are reported with item ids and derived status, and that only active patrons are borrowers. (AC13, AC15)

## 2. Bridge

- [ ] 2.1 Expose the return id, `undoReturn`, `checkoutMany`, and `listPatronLoans` through `electron/main.ts` with argument checks, `electron/preload.ts`, and `src/api.ts`, the last two desktop only; drop the receipt on restore; give `src/browser-api.ts` the return id and `undoReturn` with the same refusals that apply there; verify in `tests/loans-ui.mjs` that each call works over the bridge, malformed arguments are rejected with a code, and Undo is refused after a restore. (AC12, AC14)

## 3. Screens

- [ ] 3.1 Replace the borrower drop-down in the checkout dialog with the type-to-search field; update the borrower selection in `tests/browser.mjs`, `tests/desktop.mjs`, `tests/staff-circulation.mjs`, `tests/migrated.mjs`, `tests/installed.mjs`, `tests/review-ui.mjs`, and `tests/behavior/checkout.spec.mjs`; verify in `tests/loans-ui.mjs` by keyboard alone that the field is empty on every opening, confirm is disabled until a choice, editing the text clears it, equal names are told apart, and the first Escape closes the suggestions and the second the dialog; run the changed scripts, `npm run test:browser`, and `npm run test:behavior`. (AC15)
- [ ] 3.2 Remove the return dialog: return at once, add the return note field to the item page, the Undo notice, and the double-click guard; update the return steps in the existing tests; verify in `tests/loans-ui.mjs` that one activation returns, Undo has focus and restores due date and notes, the notice is visible in a scrolled window and survives navigation and a language switch, a refused Undo shows the message naming the medium, a double click returns one loan, a typed note is saved, and Ctrl+F asks before discarding it; add Return with Undo in browser mode to `tests/browser.mjs`; run the changed scripts and `npm run test:browser`. (AC12)
- [ ] 3.3 Add the Loans screen and sidebar entry, remove the on-loan view, and hide the view switch in browser mode; update the navigation, on-loan, and sidebar assertions in the UI scripts (among them `browser`, `desktop`, `staff-circulation`, `staff-shell`, `staff-management`, `overdue-ui`, `review-ui`, `keyboard-ui`, `acquisitions-ui`, `branding-ui`, `catalog-title-wrap`, `parity-ui`, `workspace-ui`, `screenshots-ui`); verify in `tests/loans-ui.mjs`, in both languages, the order with overdue first, borrower, due date, overdue mark in its own colour in both themes, search, count, Extend, Return, Back to the same search and scroll position, Ctrl+F from Loans, and no edit, delete, or retire on a medium opened there; add Loans in browser mode, with Extend and the overdue mark, to `tests/browser.mjs`; run all changed scripts and `npm run test:browser`. (AC11)
- [ ] 3.4 Add the person page with details, current and past loans, Extend, Return, Edit, and Delete; verify in `tests/loans-ui.mjs` current and past loans including a lost and an overdue one, the empty states, edit and cancel returning to the page, Delete refused with loan history, Back from a medium to the person and from the person to the unchanged list, Ctrl+F from the page, and no person page in browser mode; run `node tests/staff-patrons.mjs`, `node tests/parity-ui.mjs`, and `node tests/overdue-ui.mjs`. (AC13)
- [ ] 3.5 Add lending several media to the person page; verify in `tests/loans-ui.mjs` by keyboard that media are found by title and author, added and removed, unavailable ones cannot be added, one period and note apply to all, a medium lent elsewhere after it was added stops the whole lending with its title and reason and keeps the list, an inactive person has no lending section, chosen media survive opening a current loan and going Back, and Ctrl+F asks before discarding them. (AC14)

## 4. Guidance and acceptance

- [ ] 4.1 Update the affected statements in `DESKTOP.md` and `PARITY_REVIEW.md` (Loans, return without confirmation, person page, borrower choice); verify each against the running application.
- [ ] 4.2 Extend `tests/screenshots-ui.mjs` to Loans, the return notice, the person page, and the borrower suggestions; run it at 1366 by 688 in light and dark, look at every image for clipping and overflow, and fix what is found. (AC11, AC13)
- [ ] 4.3 Run `npm run build`, `npm test`, `npm run test:browser`, `npm run test:behavior`, `node tests/profile-isolation.mjs`, `npm run test:installer-safety`, every Electron UI script, and `openspec validate speed-up-circulation --strict`; for `migrated`, `preview-backup-restore`, and `installed`, run them if their fictional inputs or disposable VM exist and otherwise report them as not run. Review `git diff main -- tests` and confirm each changed assertion traces to a spec delta. (AC16)

## Workflow follow-up

- Check by eye on the small laptop that lending and returning suit daily work.
- Sync the spec deltas when archiving.
