# Design

## Context

- `electron/csv.ts` parses and previews. It reads six details (title, author, publisher, genre, inventory number, ISBN), detects `,` `;` or tab from the header line, accepts UTF-8 with or without BOM and Windows-1252, and trims every cell. It has no writer.
- Recognised headers today: `titel|title`, `autor|author`, `verlag|publisher`, `genres|genre`, `inventarnr.|inventarnr|catalog_id|inventory_number`, `isbn`. The UI's own words "Kategorie", "Category" and "Inventory number" are not among them.
- `Library.importCsv` (`electron/library.ts`) creates items without type (so `book`), year, description or location, with the chosen default language. In update mode `row.x || existing.x` keeps the stored value for an empty cell. Status is never set.
- Files leave the library through `Backups.writeOutside` (`electron/backup.ts`), which refuses the library file by identity (`ERR_SAVE_TARGET`) and reports `ERR_FILE_WRITE`; `acquisitions:exportSummary` in `electron/main.ts` shows the save dialog first. Both error messages exist in `src/i18n.ts`. `electron/files.ts` only supplies name cleaning for stored attachments, which a fixed file name does not need.
- `parity_catalog_items` also has `condition_notes`, `created_at` and `updated_at` (`electron/backup.ts`, `electron/records.ts`). Staff see none of them; `condition_notes` is not even read.
- `add-shelving-details` will have added `call_number`, `min_age`, `series` and `series_volume` to the record, with their validation. This design only reads and writes them.
- Excel is not installed on the planning machine, so no Excel behaviour below is verified here.

## Goals / Non-Goals

**Goals:** one writer and one reader that share their column table, so that export and import cannot drift apart.

**Non-Goals:** XLSX, a choice of columns or separators, streaming, atomic replacement of an existing export, changes to the preview table's columns. See proposal.md for scope.

## Decisions

### The export lives on the CSV screen, renamed "CSV-Dateien" / "CSV files"

Import and export of the same format belong together, and staff look for CSV there. The screen (`src/screens/CsvImport.tsx`, id `csv`) gets two sections with headings, Export first because an import preview can be long. Alternatives: keep the name "CSV-Import" (hides the export), a button in Settings beside backup (splits CSV over two places), a button above the media list (suggests that filters and selection apply).

| New or changed text | German | English |
| --- | --- | --- |
| Sidebar entry and breadcrumb | CSV-Dateien | CSV files |
| Section headings | Export, Import | Export, Import |
| Checkbox, unchecked by default | Ausgesonderte Exemplare einschließen | Include retired copies |
| Button | Katalog exportieren | Export catalog |
| Success | CSV-Datei gespeichert. | CSV file saved. |
| Notice | Die Datei enthält keine Personen, Ausleihen, Spender, Preise oder Cover. Ein Import stellt Status, Aussonderung, Ausleihen und Cover nicht wieder her. | The file contains no people, loans, donors, prices or covers. An import does not restore status, retirement, loans or covers. |
| Warnings | Jahr ist ungültig und wird nicht übernommen. / Medientyp ist unbekannt und wird nicht übernommen. / Altersangabe ist ungültig und wird nicht übernommen. | Year is invalid and is not imported. / Media type is unknown and is not imported. / Age is invalid and is not imported. |

The checkbox is a choice for one action, not input that could be lost, so it is not registered with `useUnsaved`.

### One column table in `electron/csv.ts`

Columns in this order, written in the application's language, each read under both headers and the existing aliases:

| German | English | Record field | Import |
| --- | --- | --- | --- |
| Inventarnr. | Inventory number | catalog_id | required |
| Titel | Title | title | required |
| Autor | Author | author | |
| Verlag | Publisher | publisher | |
| Jahr | Year | year | 1 to 4 digits |
| ISBN | ISBN | isbn | "keine" means none, as today |
| Kategorie | Category | genre | |
| Medientyp | Media type | type | German or English name, or the stored code, any case |
| Sprache | Language | language | |
| Standort | Location | location | |
| Signatur | Call number | call_number | |
| Empfohlen ab (Alter) | Recommended age | min_age | the rule of `add-shelving-details` |
| Reihe | Series | series | |
| Band | Volume | series_volume | text |
| Beschreibung | Description | description | |
| Status | Status | status, or "retired" | ignored |
| Ausgesondert am | Retired on | retirement date | ignored |
| Aussonderungsgrund | Retirement reason | retirement reason | ignored |

The last two columns exist only when retired copies are included. Media type, status and reason values come from `translate` in `src/i18n.ts`, which the main process already uses. The retirement note is free text that may name a person, so it is left out, as are `condition_notes`, the timestamps and the placeholder colour. Where `add-shelving-details` names a label differently, the import accepts both and the export uses that label.

Export language follows the application, like the yearly PDF. A fixed German header row was the alternative; reading both languages is needed anyway.

### Format: BOM, semicolons, CRLF, every cell quoted

German Excel uses `;` as list separator and needs the BOM to read UTF-8. Quoting every cell (quotes doubled) avoids a rule about when to quote, and the existing parser reads it, including line breaks inside cells.

### A leading tab protects a cell, and the trim on import removes it

A text cell gets a tab in front of its value, inside the quotes, when the value, after any leading whitespace, begins with a digit, `=`, `+`, `-`, `@` or their full-width forms. This stops formulas, and stops Excel turning "1/26" into a date, a 13-digit ISBN into `9,78E+12` and "007" into 7. Year, age and the retirement date stay unprotected: they are numbers and a date and should be read as such.

The importer already trims cells, so the tab disappears without any new import rule, and no value can be mistaken: a stored value never needs its own leading whitespace to survive an import, because the import never kept it.

Alternatives: an apostrophe prefix is shown literally by Excel when it opens a CSV and needs an escaping rule to stay reversible; `="…"` is a formula itself and unreadable for other programs. The tab is what OWASP recommends for Excel.

### Import: warnings for unreadable values, errors for too long ones

An invalid year, media type or age gives a warning and no value; the row is imported. Files that already had such a column, ignored until now, therefore never start failing. Too long text stays an error ("Field is too long"), as for author today, with the limits of `electron/records.ts`. New items take `book` and the default language where the file gives none. Update keeps the stored value with `??` for every new field, including type and language.

### Saving

`parity:exportCsv(includeRetired, language)` checks both arguments, shows the save dialog with `minibiblio-katalog-YYYY-MM-DD.csv` (`minibiblio-catalog-…` in English) and writes with `backups.writeOutside`; it resolves to false on cancel. Rows are ordered by inventory number as `listCatalog` does. Browser mode needs nothing: management screens already show "Verwaltung ist nur im Desktop verfügbar." (`src/main.tsx`).

## Risks / Trade-offs

- [Excel may not treat a tab-prefixed cell as described] → Task 4.2 checks the file in German Excel. If it fails, stop and ask the owner; do not switch schemes silently.
- [Excel may drop the protection or reformat values when the file is saved again] → The round trip is promised for the unchanged file only.
- [Excel may still read a text that starts with a month name, such as "Mai 2026", as a date] → Accepted; protecting every cell would put a tab into all data for other programs.
- [Other programs see the leading tab] → Accepted for protected cells only.
- [A third-party file that already has a year, location or similar column is now read, and update mode writes it] → Intended; the preview lists the detected columns.
- [`writeOutside` writes in place, so an interrupted export leaves a partial file] → Export again; the library is not touched.
- [The import accepts at most 16 MiB (`MAX_CSV`)] → Far above a small library's catalog; unchanged.
- [Exported retired copies return as available copies] → The box is off by default and the notice says so.

## Migration Plan

No library format change and nothing to migrate. Rolling back removes the export; files already written stay readable for the previous version's six details.

## Open Questions

- Sidebar name "CSV-Dateien" goes beyond "add an export": chosen here, needs the owner's nod in review.
- Should rows with a retirement date be skipped on import instead of coming back as available? Planned: import them, as the brief asks to state the loss, not to prevent it.
