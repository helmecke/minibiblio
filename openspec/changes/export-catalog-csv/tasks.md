# Tasks

`add-shelving-details` is merged into `main` and `main` into this branch before task 1.1. The MODIFIED requirements in `staff-navigation` are compared with the canonical spec again then.

Every task ends with `npm run build` and `npm test` passing and is committed on its own.

## 1. Import reads every detail

- [ ] 1.1 Move the header names into the column table of `design.md` in `electron/csv.ts`, read the new columns into `CsvPreviewRow` (`src/domain.ts`), add the three warnings with their messages (`src/validation.ts`, `src/i18n.ts`), and write the new fields in `Library.importCsv`. Verify in `tests/library-rules.mjs`: each German and English header and each earlier alias; a file with title and inventory number only imports as before; invalid year, type and age warn and import without the value; too long text is an error; update mode with empty cells and with missing columns keeps every stored detail, including a DVD's type and year 0. (spec: CSV import reads all catalog detail columns, Empty cells never clear a value)

## 2. Export

- [ ] 2.1 Add the CSV writer to `electron/csv.ts` and `exportCsv(includeRetired, language)` to `electron/library.ts`. Verify in `tests/library-rules.mjs`: BOM, `;`, CRLF; retired copies and their two columns only when asked; no borrower, donor, supplier, price, retirement note or cover in the output of a library that has all of them; tab protection for values starting with `=`, `+`, `-`, `@`, a full-width form or a digit, none for year, age and dates; for German and English, export then import into an empty library gives equal inventory numbers and details, with umlauts, `;`, quotes, a two-line description, "=1+1", "'=Zitat", "007", "1/26" and every media type, all copies available. (spec: export contents, format, formulas, state)
- [ ] 2.2 Add `parity:exportCsv` to `electron/main.ts`, `electron/preload.ts` and `src/api.ts`, saving through `backups.writeOutside`. Verify with 3.1 in `tests/parity-ui.mjs`: a saved file, a cancelled dialog writing nothing, the library file and an unwritable path refused with their messages, and malformed arguments rejected.

## 3. Screen

- [ ] 3.1 Add the Export section with checkbox, button, success message and notice to `src/screens/CsvImport.tsx`, with the Import heading; rename the sidebar entry to "CSV-Dateien" / "CSV files". Update the entry's name in `tests/browser.mjs`, `tests/staff-management.mjs`, `tests/acquisitions-ui.mjs`, `tests/parity-ui.mjs`, `tests/validation-ui.mjs`, `tests/screenshots-ui.mjs` and `tests/workspace-ui.mjs`, and the `.reading` positions in `tests/workspace-ui.mjs`. Verify with `node tests/parity-ui.mjs`, `node tests/staff-management.mjs`, `node tests/workspace-ui.mjs`, `node tests/validation-ui.mjs` and `npm run test:browser`; look at the CSV screen from `node tests/screenshots-ui.mjs` in both themes.

## 4. Documentation and acceptance

- [ ] 4.1 Describe export, round trip and its limits in `DESKTOP.md` and note the export in `PARITY_REVIEW.md`; check each statement against the running application (`npm run desktop:isolated`).
- [ ] 4.2 Open a German export in German Excel, containing "1/26", a 13-digit ISBN, "007", umlauts, a two-line description and titles starting with `=`, `+`, `-` and `@`: every value is shown as text in its own column, unchanged and not evaluated. Record the Excel version and result in the pull request; if it fails or no Excel is available, report that and leave the task open.

## Workflow follow-up

- Sync the spec deltas when archiving.
