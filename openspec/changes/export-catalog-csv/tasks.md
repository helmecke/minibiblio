# Tasks

`add-shelving-details` is merged into `main` and `main` into this branch before task 1.1. The MODIFIED requirements in `staff-navigation` are compared with the canonical spec again then.

Every task ends with `npm run build` and `npm test` passing and is committed on its own.

## 1. Import reads every detail

- [ ] 1.1 Move the header names into the column table of `design.md` in `electron/csv.ts`, read the new columns into `CsvPreviewRow` with the recognised details and the retirement mark (`src/domain.ts`), add the three warnings (`src/validation.ts`, `src/i18n.ts`), and write the new fields in `Library.importCsv`, with `import_retired`. Verify in `tests/library-rules.mjs`: each German and English header and earlier alias; a file from elsewhere is still trimmed and drops "keine"; invalid year, type and age warn, and on update keep stored values including year 0 and age 0; too long text is an error; update with empty cells and missing columns keeps every detail; retired rows are skipped by default and imported as available when chosen.

## 2. Export

- [ ] 2.1 Add the writer, the protection rule, the own-file recognition and `exportCsv(includeRetired, language)` (`electron/csv.ts`, `electron/library.ts`). Verify in `tests/library-rules.mjs`: BOM, `;`, CRLF; retired copies and their columns only when asked; only allowlisted fields in the output of a library with borrowers, donor, supplier, price, retirement note and cover; tab protection for formula characters, also after leading whitespace and control characters, full-width forms and digits, none for year, age and dates. For German and English, export then import into an empty library and in update mode gives exactly equal numbers and details, with "  1/26" beside "1/26", a padded title, umlauts, `;`, quotes, a two-line description, "=1+1", "'=Zitat", a title starting with a tab, "keine", "007" and every media type. The same file with an unquoted header is read as from elsewhere.
- [ ] 2.2 Add `parity:exportCsv` to `electron/main.ts`, `electron/preload.ts` and `src/api.ts`, saving through `backups.writeOutside`, with the shared size limit in `src/domain.ts`. Verify with 3.1 in `tests/parity-ui.mjs`: a saved file, a cancelled dialog writing nothing, a file over 16 MB saved with the too-large message, the library file and an unwritable path refused with their messages, and malformed arguments rejected.

## 3. Screen

- [ ] 3.1 In `src/screens/CsvImport.tsx` add the Export section (checkbox, button, messages, notice) and the Import heading, the list of overwritten details, and the retired-row count and checkbox as part of the unsaved draft; rename the sidebar entry to "CSV-Dateien" / "CSV files". Update the entry's name in `tests/browser.mjs`, `tests/staff-management.mjs`, `tests/acquisitions-ui.mjs`, `tests/parity-ui.mjs`, `tests/validation-ui.mjs`, `tests/screenshots-ui.mjs` and `tests/workspace-ui.mjs`, and the `.reading` positions in `tests/workspace-ui.mjs`. Verify the preview list, count and default skip in `tests/parity-ui.mjs`; run it, `node tests/staff-management.mjs`, `node tests/workspace-ui.mjs`, `node tests/validation-ui.mjs` and `npm run test:browser`; look at the CSV screen from `node tests/screenshots-ui.mjs` in both themes.

## 4. Documentation and acceptance

- [ ] 4.1 Describe export, round trip and its limits in `DESKTOP.md` and note the export in `PARITY_REVIEW.md`; check each statement against the running application (`npm run desktop:isolated`).
- [ ] 4.2 Acceptance gate, before the pull request is marked ready: open the original German export in German Excel. It contains "1/26", "  1/26", a 13-digit ISBN, "007", umlauts, a two-line description, legitimate apostrophes, quotes and semicolons, and titles starting with `=`, `+`, `-`, `@` and full-width forms, also after spaces, tabs and line breaks. Every value is shown as text in its own cell and none is evaluated. Record the Excel version and result in the pull request; if it fails or no Excel is available, report that and leave the task open.

## Workflow follow-up

- Sync the spec deltas when archiving.
