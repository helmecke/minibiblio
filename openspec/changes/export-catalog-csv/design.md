# Design

## Context

- `electron/csv.ts` parses and previews. It reads six details (title, author, publisher, genre, inventory number, ISBN), detects `,` `;` or tab from the header line, accepts UTF-8 with or without BOM and Windows-1252, trims every cell and drops the ISBN "keine". It has no writer.
- The trimmed inventory number decides duplicates and updates (`electron/library.ts`), although numbers are unique as stored and may be space-padded (`src/domain.ts`).
- Recognised headers today: `titel|title`, `autor|author`, `verlag|publisher`, `genres|genre`, `inventarnr.|inventarnr|catalog_id|inventory_number`, `isbn`. The UI's "Kategorie", "Category" and "Inventory number" are not among them.
- `Library.importCsv` creates items without type (so `book`), year, description or location. In update mode `row.x || existing.x` keeps the stored value for an empty cell. Status is never set.
- The import bridge rejects more than 16 MiB (`MAX_CSV`, `electron/main.ts`), while one description may hold a million characters (`electron/records.ts`).
- Files leave the library through `Backups.writeOutside` (`electron/backup.ts`), which refuses the library file (`ERR_SAVE_TARGET`) and reports `ERR_FILE_WRITE`; `acquisitions:exportSummary` in `electron/main.ts` shows the save dialog first. Both messages exist in `src/i18n.ts`.
- `parity_catalog_items` also has `condition_notes`, `created_at` and `updated_at` (`electron/backup.ts`). Staff see none of them.
- `add-shelving-details` will have added `call_number` (50 characters), `min_age` (0 to 99), `series` (255) and `series_volume` (20) with their validation. This design only reads and writes them.
- Excel is not installed on the planning machine, so no Excel behaviour below is verified.

## Goals / Non-Goals

**Goals:** one writer and one reader that share their column table and protection rule.

**Non-Goals:** XLSX, a choice of columns or separators, streaming, atomic replacement of an existing export, changes to the preview table's columns. See proposal.md for scope.

## Decisions

### The export lives on the CSV screen, renamed "CSV-Dateien" / "CSV files"

Staff look for CSV there, and import and export of one format belong together. The screen (`src/screens/CsvImport.tsx`, id `csv`) gets two sections with headings, Export first because an import preview can be long. Alternatives: keeping "CSV-Import" hides the export; Settings splits CSV over two places; a button above the media list suggests that filters apply.

| Place | German | English |
| --- | --- | --- |
| Sidebar entry and breadcrumb | CSV-Dateien | CSV files |
| Section headings | Export, Import | Export, Import |
| Checkbox, off by default | Ausgesonderte Exemplare einschließen | Include retired copies |
| Button | Katalog exportieren | Export catalog |
| Success | CSV-Datei gespeichert. | CSV file saved. |
| Too large | CSV-Datei gespeichert. Sie ist größer als 16 MB und kann nicht wieder importiert werden. | CSV file saved. It is larger than 16 MB and cannot be imported again. |
| Export notice | Die Datei enthält nur Katalogdaten; Text in Katalogfeldern wird unverändert übernommen. Ein Import stellt Status, Aussonderung, Ausleihen und Cover nicht wieder her. | The file contains catalog data only; text in catalog fields is included as typed. An import does not restore status, retirement, loans or covers. |
| Preview, update mode | Werden überschrieben (leere Zellen nicht): … | Will be overwritten (not by empty cells): … |
| Preview | Zeilen ausgesonderter Exemplare: {count} | Rows of retired copies: {count} |
| Checkbox, off by default | Ausgesonderte Exemplare als verfügbar importieren | Import retired copies as available |
| Warnings | Jahr ist ungültig und wird nicht übernommen. / Medientyp ist unbekannt und wird nicht übernommen. / Altersangabe ist ungültig und wird nicht übernommen. | Year is invalid and is not imported. / Media type is unknown and is not imported. / Age is invalid and is not imported. |

The export checkbox is a choice for one action, so it is not registered with `useUnsaved`; the import checkbox joins the import's existing draft.

### One column table in `electron/csv.ts`

Columns in this order, written in the application's language (like the yearly PDF), each read under both headers and the earlier aliases:

| German | English | Record field | Import |
| --- | --- | --- | --- |
| Inventarnr. | Inventory number | catalog_id | required |
| Titel | Title | title | required |
| Autor | Author | author | |
| Verlag | Publisher | publisher | |
| Jahr | Year | year | 1 to 4 digits |
| ISBN | ISBN | isbn | in other files "keine" means none |
| Kategorie | Category | genre | |
| Medientyp | Media type | type | German or English name, or the stored code, any case |
| Sprache | Language | language | |
| Standort | Location | location | |
| Signatur | Call number | call_number | |
| Empfohlen ab (Alter) | Recommended from (age) | min_age | 0 to 99 |
| Reihe | Series | series | |
| Band | Volume | series_volume | text |
| Beschreibung | Description | description | |
| Status | Status | status, or "retired" | ignored |
| Ausgesondert am | Retired on | retirement date | a filled cell marks a retired row |
| Aussonderungsgrund | Retirement reason | retirement reason | ignored |

The last two exist only when retired copies are included. Type, status and reason values come from `translate` in `src/i18n.ts`. The table is an allowlist: the writer takes the catalog record and, for retired copies, only `retired_on` and `reason` from `acq_retirements`, with no other join. The retirement note, `condition_notes`, the timestamps and the placeholder colour are left out.

### Format: BOM, semicolons, CRLF, every cell quoted

German Excel uses `;` as list separator and needs the BOM to read UTF-8. Quoting every cell (quotes doubled) avoids a rule about when to quote, and the existing parser reads it, including line breaks inside cells.

### A leading tab protects a cell

The writer puts one tab in front of a text value, inside the quotes, when the value, after any leading whitespace or control characters, begins with a digit, `=`, `+`, `-`, `@` or their full-width forms. This is meant to stop formulas and to stop Excel turning "1/26" into a date, an ISBN into `9,78E+12` and "007" into 7. Year, age and retirement date stay unprotected. One function decides this for writer and reader.

Alternatives: an apostrophe is shown literally by Excel when it opens a CSV; `="…"` is a formula itself and unreadable for other programs.

### The own export is recognised by its header line

A file is MiniBiblio's own when its first line, after the BOM, equals a header line the writer produces (German or English, with or without the retirement columns), character for character including the quotes. No marker column or checksum is needed: Excel quotes only where necessary, so a file saved again by it no longer matches. Header lines of released versions stay recognised if the columns ever change.

For an own file the reader does not trim, keeps "keine", and removes one leading tab exactly where the rest of the cell is a value the writer protects. A stored value that itself starts with a tab is either protected (two tabs) or not protectable (kept), so this is exactly reversible. All other files keep today's reading: trim, which also removes the tabs of a resaved export, and the "keine" rule. There, numbers that differ only in edge spaces still collide, as today.

### Import: warnings, errors, update and retired rows

An invalid year, media type or age gives a warning and no value; the row is imported, so files that already had such a column do not start failing. Too long text is an error ("Field is too long") with the limits of `electron/records.ts`, checked in the preview so that one row cannot roll back the whole import. New items take `book` and the default language where the file gives none. Update keeps the stored value with `??`, so year 0 and age 0 survive.

The preview returns the recognised details; in update mode the screen lists them. Each row knows whether it has a retirement date. `importCsv` skips those unless `import_retired` is true (counted as skipped, existing copies untouched), and the screen shows their number before the import. One boolean with one default, so it is cheap to change.

### Saving

`parity:exportCsv(includeRetired, language)` checks both arguments, shows the save dialog with `minibiblio-katalog-YYYY-MM-DD.csv` (`minibiblio-catalog-…` in English) and writes with `backups.writeOutside`; it resolves to cancelled, saved, or saved but too large. The 16 MiB limit moves to `src/domain.ts` so that import check and export message share it. Rows are ordered by inventory number as `listCatalog` does. Browser mode needs nothing: management screens already show "Verwaltung ist nur im Desktop verfügbar." (`src/main.tsx`).

## Risks / Trade-offs

- [Excel may not treat a tab-prefixed cell as described] → Acceptance gate, task 4.2. If it fails, stop and ask the owner.
- [Excel may drop the protection or reformat values on editing or saving] → No promise beyond opening the original export.
- [A text starting with a month name, such as "Mai 2026", may still be read as a date] → Accepted; protecting every cell would put tabs into all data.
- [Other programs see the leading tab] → Accepted for protected cells only.
- [A third-party file with a year, location or similar column is now read] → The preview lists what update mode overwrites.
- [`writeOutside` writes in place, so an interrupted export leaves a partial file] → Export again; the library is not touched.

## Migration Plan

No library format change and nothing to migrate. Rolling back removes the export; files already written stay readable for the previous version's details.

## Open Questions

- The owner is being asked whether skipping retired rows by default is right.
