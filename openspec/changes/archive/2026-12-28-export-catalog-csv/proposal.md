# Proposal: Export the catalog as CSV

## Why

A library can bring its catalog into MiniBiblio from CSV but cannot take it out again; the only copy of the data is a database file that no spreadsheet opens. Staff should be able to work with their catalog elsewhere and not be locked in.

## What Changes

- Staff export the whole catalog as one CSV file to a path they choose, with or without retired copies. It opens in German Excel and holds catalog fields only. Staff are told when the file is too large to be imported again.
- Formulas, and values German Excel would rewrite (inventory numbers, ISBNs, leading zeros, month names with a number, truth words), are protected. The file names its format and version in a last, empty column; the import then removes exactly that protection and takes every value as written, so an unedited export brings inventory numbers back exactly. Other files are read as before.
- CSV import also reads year, language, location, description, media type, call number, recommended age, series and volume, and the headers "Inventory number", "Kategorie" and "Category". In update mode the preview lists the details that can be overwritten.
- Status, loans and covers do not come back. Rows with a retirement date are skipped, with their number shown first; staff can choose to import them as available copies.
- The sidebar entry "CSV-Import" / "CSV import" becomes "CSV-Dateien" / "CSV files" and holds both export and import.

## Capabilities

### New Capabilities

- `catalog-export`: what the CSV export contains, how it is saved and protected, and what an import of it brings back.

### Modified Capabilities

- `staff-navigation`: the CSV entry in the Management group is renamed, also in the search shortcut's scenario.
- `retirement`: a CSV update reaches a retired copy through a row without a retirement date, or one that staff chose to import.

## Dependency

Builds on `speed-up-cataloguing`, whose inventory number order the export uses, and `add-shelving-details`, which added the call number, recommended age, series and volume fields. Both are merged. It needs nothing from later changes.

## Impact

- `electron/csv.ts`, `electron/library.ts`, `electron/backup.ts`, `electron/main.ts`, `electron/preload.ts`
- `src/api.ts`, `src/domain.ts`, `src/validation.ts`, `src/i18n.ts`, `src/screens/CsvImport.tsx`, `src/main.tsx`
- Tests that name the sidebar entry or the CSV screen layout; `DESKTOP.md`, `PARITY_REVIEW.md`
- No library format change, no new dependency, no network access.

## Out of Scope

MARC export, exporting borrowers or loans, exporting only a selection or a filtered list, XLSX, and restoring status, retirement, loans or covers from CSV. Backup and restore remain the way to keep a whole library.
