# Proposal

## Why

Staff add media one by one and cannot see while doing so that the library already has the medium, so copies are catalogued twice by accident. A wanted second copy has to be typed in again, and category and location are retyped for every medium.

## What Changes

- While a medium is added, an ISBN that is already in the catalog is named with the title, inventory number, and status of each copy, retired ones included. This informs and never blocks saving. The same notice appears for new copies on invoices and donations.
- "Add another copy" (German "Weiteres Exemplar") on the item page and in that notice in the catalog form opens the add form filled from the existing record: bibliographic details, category, location, and cover. Inventory number, status, loans, origin, and retirement are not taken over; the status defaults to available.
- Saving another copy opens the new record, so that staff see its inventory number.
- The category and location fields of the catalog form suggest values already in use. Any other text can still be typed.
- A new medium in the catalog form is preset to the interface language instead of always "English".

All of this works offline. It is desktop only, like the catalog form; browser mode changes in nothing.

## Capabilities

### New Capabilities

- `cataloguing`: Help while adding media: the notice about copies with the same ISBN, adding another copy of a record, suggestions for category and location, and the preset language of a new medium.

### Modified Capabilities

None. Existing requirements stay true: the lookup still counts an untouched preset language as empty, and each medium keeps its own cover.

## Dependency

`review-unborrowed-media`, already merged: it added `src/cataloguing.ts` with the inventory number comparison, which this change uses and extends. Later changes build on this one: fields they add to a catalog record are taken over by "Add another copy" unless they exclude them.

## Impact

- **Renderer:** `src/screens/CatalogEditor.tsx`, `src/screens/LookupField.tsx`, `src/screens/acquisitions/CopyLines.tsx`, `src/main.tsx`, `src/cataloguing.ts`, `src/i18n.ts`, `src/parity.css`.
- **Library and bridge:** `saveCatalog` returns the record ID and can copy the cover of another record (`electron/library.ts`, `electron/records.ts`, `electron/main.ts`, `src/api.ts`, `src/domain.ts`).
- **Tests and documentation:** a new headless test and interface script, additions to the rule tests, `DESKTOP.md`, `PARITY_REVIEW.md`.
- No library format change, data migration, new internet request, or new runtime dependency.

## Out of Scope

Grouping copies under a title, merging or managing spellings of categories and locations, a notice while editing an existing medium or between the unsaved lines of one invoice, duplicate detection without an ISBN or in the CSV import, correcting the language of media already in the library, and adding or editing several media at once.
