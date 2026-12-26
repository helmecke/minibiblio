# Proposal

## Why

Details typed one record at a time drift apart: the same category ends up in three spellings, shelf locations are outdated after a reshelving, a whole series lacks its age recommendation. Today each record has to be opened and saved on its own.

## What Changes

- The selection bar of the media list gets "Edit": for all selected copies, set category, location, minimum age, series, or media type to one value in one step.
- Each of these fields is left unchanged unless staff choose otherwise. Category, location, minimum age, and series can also be cleared, by an explicit choice separate from leaving unchanged; media type can only be set.
- Before saving, a review step shows how many of the selected copies change, how many of those are currently not displayed, and which present values will be replaced. Saving changes all of them or none.
- The selection bar gets "Select all shown", so that a filtered or searched list can be selected in one step.
- Values already in use are suggested for category, location, and series. The spine colour follows the category.
- Copies on loan can be edited this way. Status, inventory number, title, ISBN, other details, origin, covers, and retirement are not touched.
- No undo: the review step is the safeguard (see `design.md`).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cataloguing`: added requirements for editing several media. The capability is introduced by the earlier change `speed-up-cataloguing`, so this change only adds to it.

## Dependencies

Landing order places this change after the following; it is applied only when they are merged and archived.

- `speed-up-cataloguing`: suggestions of values already in use.
- `add-shelving-details`: the fields minimum age ("Empfohlen ab (Alter)") and series ("Reihe"), the library format that stores them, and the media list filters used to find the affected copies.
- `print-labels`: the selection of any non-retired copy, including copies on loan, in the shared selection bar, with retiring still refusing copies on loan.

## Impact

- Renderer: `src/main.tsx` (selection bar), a new dialog component, `src/api.ts`, `src/i18n.ts`, stylesheets.
- Library and bridge: `electron/library.ts`, `electron/main.ts`, `electron/preload.ts`.
- Tests: `tests/library-rules.mjs`, a new Electron UI script, `tests/screenshots-ui.mjs`; `DESKTOP.md`.
- No database schema or library format change, no new dependency, desktop only.

## Out of Scope

Search and replace within text, merging records, editing other fields (including call number and series volume), status changes, retiring or deleting as part of an edit, and undo.
