# Proposal

## Why

Details typed one record at a time drift apart: the same category ends up in three spellings, shelf locations are outdated after a reshelving, a whole series lacks its age recommendation. Today each record has to be opened and saved on its own.

## What Changes

- The selection bar of the media list gets "Edit": for all selected copies, set category, location, minimum age, series, or media type to one value in one step.
- Each of these fields is left unchanged unless staff choose otherwise. Category, location, minimum age, and series can also be cleared, by an explicit choice separate from leaving unchanged; media type can only be set.
- Before saving, a review step shows how many of the selected copies change, how many of those are currently not displayed, and which present values will be replaced. Saving changes all of them or none, and nothing if a copy or a reviewed value has changed meanwhile.
- The selection bar gets "Select all shown", so that a filtered or searched list can be selected in one step.
- Every copy that is not retired can be selected, including copies on loan. Retiring is not offered while the selection holds a copy on loan, and the application says how many there are.
- Retiring is not offered while more than 500 copies are selected, and the application says why. Selecting and editing have no such limit.
- Values already in use are suggested for category, location, and series. The spine colour follows the category.
- Copies on loan can be edited this way. Status, inventory number, title, ISBN, other details, origin, covers, and retirement are not touched.
- No undo: the review step is the safeguard.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cataloguing`: added requirements for editing several media. The capability is introduced by the earlier change `speed-up-cataloguing`.
- `retirement`: copies on loan become selectable, though they still cannot be retired; at most 500 copies can be retired at once, and the selection says so instead of failing in the dialog.

## Dependencies

Applied only when these are merged and archived:

- `speed-up-cataloguing`: the `cataloguing` capability and suggestions of values in use.
- `add-shelving-details`: minimum age ("Empfohlen ab (Alter)"), series ("Reihe"), the media type on listed media, the library format that stores the fields, and the media list filters.

Both are merged and archived. This change therefore brings the selection of any non-retired copy with it.

## Impact

- Renderer: `src/main.tsx` (selection bar), a new dialog and a new field rule module, `src/api.ts`, `src/domain.ts`, `src/validation.ts`, `src/i18n.ts`, stylesheets.
- Library and bridge: `electron/library.ts`, `electron/main.ts`, `electron/preload.ts`.
- Tests: `tests/library-rules.mjs`, a new Electron UI script, `tests/acquisitions-ui.mjs` (a copy on loan was not selectable), `tests/browser.mjs`, `tests/screenshots-ui.mjs`; `DESKTOP.md`.
- No database schema or library format change, no new dependency, desktop only.

## Out of Scope

Search and replace within text, merging records, editing other fields (including call number and series volume), status changes, retiring or deleting as part of an edit, and undo.
