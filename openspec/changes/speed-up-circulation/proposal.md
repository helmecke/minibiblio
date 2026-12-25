# Proposal

## Why

Lending, taking back, and looking up who has what are slower than they need to be: loans hide inside Catalog, every return asks for confirmation, a borrower has to be picked from a list that already names the first person, and several media for one person are lent one at a time. One or two regular users on a small laptop do lending, lookup, and record keeping in about equal parts, and find media by title or author without a scanner.

## What Changes

- **BREAKING** (navigation): Loans becomes its own sidebar entry between Catalog and Patrons. It lists open loans, overdue first, with borrower, due date, Extend, and Return in each row. The on-loan view leaves Catalog; All and Retired stay.
- **BREAKING** (return): Return takes effect at once, without a confirmation dialog, and offers Undo. A return note is entered on the item page before returning.
- Undo restores the same loan with its due date and notes, and is refused with a message when the medium or the loan has changed since. Every return made since the application was opened can be undone: the latest from the return notice, any of them from the medium's item page.
- A person page (desktop only) shows the person's details, current loans, and past loans.
- Staff lend from the person page, several media in one go with one loan period. All or nothing: if one medium cannot be lent, none are, and the application names it and the reason.
- A borrower is chosen by typing. Nobody is preselected.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `circulation`: the Loans list, return without confirmation and its Undo, loans on the person page, lending several media at once, choosing a borrower by typing; overdue marking covers Loans and the person page instead of the on-loan view.
- `staff-navigation`: a Loans sidebar entry, media views without "on loan", the person page, returning from a record to where it was opened, and the catalog search shortcut with the new screens and lending input.
- `workspace-presentation`: the Loans list shows its count, identifies browser test data, has no introduction block, and has square corners.
- `retirement`: the scenario that switched to the on-loan view to clear the selection uses Loans.

## Dependency

This is release 2. It is implemented only after the change `apply-paper-design` is merged and archived. The spec deltas here are written against the specs as they read after that change, including its direct sidebar entries, Ctrl+F with its question before discarding changed input, returning from a record, and overdue marking.

## Impact

- Renderer: `src/main.tsx`, new Loans and person page screens, `src/screens/Patrons.tsx`, `src/i18n.ts`, `src/validation.ts`, stylesheets.
- Library and bridge: `electron/library.ts`, `electron/main.ts`, `electron/preload.ts`, `src/api.ts`, `src/browser-api.ts`, `src/domain.ts`.
- Tests that use the on-loan view, the return dialog, or the borrower drop-down; a new UI script for this change.
- `DESKTOP.md`, `PARITY_REVIEW.md`.
- No database schema change, data migration, or new dependency. Loan periods and their limits, who may borrow, how extending counts, retirement, closed years, deletion restrictions, backup, restore, legacy import, and migration safeguards are unchanged.

## Out of Scope

Cover images, barcode scanning, combined search, an overview dashboard, reservations, and fees.
