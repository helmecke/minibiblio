# Design

## Context

- `electron/csv.ts` parses and previews. It reads six details (title, author, publisher, genre, inventory number, ISBN), detects `,` `;` or tab from the header line, accepts UTF-8 with or without BOM and Windows-1252, trims every cell and drops the ISBN "keine". It has no writer.
- The trimmed inventory number decides duplicates and updates (`electron/library.ts`), although numbers are unique as stored and may be space-padded (`src/domain.ts`).
- Recognised headers today: `titel|title`, `autor|author`, `verlag|publisher`, `genres|genre`, `inventarnr.|inventarnr|catalog_id|inventory_number`, `isbn`. These keep their order of preference, ahead of the new ones. The UI's "Kategorie", "Category" and "Inventory number" are not among them.
- `Library.importCsv` creates items without type (so `book`), year, description or location. In update mode `row.x || existing.x` keeps the stored value for an empty cell. Status is never set.
- The import bridge rejects more than 16 MiB (`MAX_CSV`, `electron/main.ts`), while one description may hold a million characters (`electron/records.ts`).
- Files leave the library through `Backups.writeOutside` (`electron/backup.ts`), which refuses the library file (`ERR_SAVE_TARGET`) and reports `ERR_FILE_WRITE`; `acquisitions:exportSummary` in `electron/main.ts` shows the save dialog first. Both messages exist in `src/i18n.ts`.
- `parity_catalog_items` also has `condition_notes`, `created_at` and `updated_at` (`electron/backup.ts`). Staff see none of them.
- `add-shelving-details` added `call_number` (50 characters), `min_age` (0 to 99), `series` (255) and `series_volume` (20) with their validation in `electron/records.ts`. This design only reads and writes them. The catalog form removes their surrounding spaces; an unedited export therefore holds none, and the format's exact reading leaves them as stored.
- `cataloguing` requires that a CSV update supplying no shelving value keeps the stored one; `retirement` says a CSV update reaches retired copies, which the default skip below narrows (see its delta).
- `catalog-list` rules (`electron/library.ts` `listBooks`) and backup validation (`validateSource` in `electron/backup.ts`) do not touch CSV or `writeOutside`.
- Excel is not installed on the development machine. The user checked by hand on 2026-12-28 (version not recorded) that German Excel shows the values of the check file unchanged when it is opened by double-click. No other Excel behaviour below is verified: not editing or saving, not other versions, not other spreadsheet programs.

## Goals / Non-Goals

**Goals:** one writer and one reader that share their column table, format marker and protection rule.

**Non-Goals:** XLSX, a choice of columns or separators, streaming, changes to the preview table's columns. See proposal.md for scope.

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
| Preview, update mode | Kann überschrieben werden (leere oder ungültige Zellen ändern nichts): … | Can be overwritten (empty or invalid cells change nothing): … |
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

The last two exist only when retired copies are included. The format marker column follows them. Type, status and reason values come from `translate` in `src/i18n.ts`. The table is an allowlist: the writer takes the catalog record and, for retired copies, only `retired_on` and `reason` from `acq_retirements`, with no other join. The retirement note, `condition_notes`, the timestamps and the placeholder colour are left out.

### Format: BOM, semicolons, CRLF, every cell quoted

German Excel uses `;` as list separator and needs the BOM to read UTF-8. Quoting every cell (quotes doubled) avoids a rule about when to quote, and the existing parser reads it, including line breaks inside cells.

### A leading tab protects a cell

The writer puts one tab in front of a text value, inside the quotes, when a spreadsheet would run or rewrite it:

- after any leading whitespace or control characters it begins with `=`, `+`, `-`, `@` or their full-width forms;
- it has a digit before its first letter ("1/26", "007", "(1984)", ",5", "€ 5");
- after any such characters it begins with a German or English month name or its usual abbreviation, in any case, then an optional separator of spaces or punctuation and a digit ("November 1918", "Dez. 24", "SEPT-1");
- apart from such characters it is only WAHR, FALSCH, TRUE or FALSE, in any case.

This is meant to stop formulas and to stop Excel turning titles and numbers into dates, amounts or truth values, which saving the file in Excel would then keep. Year, age and retirement date stay unprotected. One function decides this for writer and reader. A value it holds for still does with a tab before it, which is what makes the reader's removal of one tab reversible.

Alternatives: an apostrophe is shown literally by Excel when it opens a CSV; `="…"` is a formula itself and unreadable for other programs.

### A format marker column selects the exact reader

The writer adds a last column with the header `MiniBiblio-CSV 1` and empty cells. A file whose header row holds exactly that cell is read by the rules of that format; the number is its version. The marker names the format. It does not prove who wrote the file or that nobody changed it, and the exact round trip is promised only for the unedited export. A column of its own disturbs Excel least: a line above the header would break the header row, sorting and filtering. A changed set of columns or protection rule gets a new version, and released versions stay readable.

For this format the reader does not trim and keeps "keine", and removes one leading tab exactly where the rest of the cell is a value the writer protects. A stored value that itself starts with a tab is either protected (two tabs) or not protectable (kept), so this is exactly reversible. A blank title or inventory number is still an error, a blank language counts as not given, and nonblank values keep their edge spaces. Creating a copy, optional text that is only whitespace, such as a description, is stored as exported. Updating a copy, a blank or whitespace-only cell leaves the stored value unchanged. Year, age and media type are read ignoring edge spaces.

All other files, including one with the same column names but no marker, keep today's reading: trim and the "keine" rule. There, numbers that differ only in edge spaces still collide, as today.

### Import: warnings, errors, update and retired rows

An invalid year, media type or age gives a warning and no value; the row is imported, so files that already had such a column do not start failing. Too long text is an error ("Field is too long") with the limits of `electron/records.ts`, checked in the preview so that one row cannot roll back the whole import. New items take `book` and the default language where the file gives none. Update treats an empty or blank cell as not given and keeps the stored value with `??`, so year 0 and age 0 survive.

The preview returns the recognised columns; in update mode the screen lists their details as ones that can be overwritten. It does not work out which cells will change something. Each row knows whether it has a retirement date. `importCsv` skips those unless the optional boolean `import_retired` is true (counted as skipped), and the screen shows their number before the import. It defaults to false, so a caller that omits it still works. `CsvImportOptions` (`src/api.ts`), the option check of `parity:importCsv` (`electron/main.ts`, which rejects unknown options today) and `Library.importCsv` take it. Choosing another file resets the screen's checkbox. With it on, an existing retired copy matched in update mode gets the details and stays retired; status is never set.

### Import what was previewed

The screen reads the chosen file once, at the preview, keeps those bytes with the preview and imports them. A file changed afterwards, even with the same size and time, cannot write anything the preview did not show. The bridge already takes bytes, so the renderer adapter that took a `File` is gone.

### Saving

`parity:exportCsv(includeRetired, language)` checks both arguments, shows the save dialog with `minibiblio-katalog-YYYY-MM-DD.csv` (`minibiblio-catalog-…` in English) and writes with `backups.writeOutside`; it resolves to cancelled, saved, or saved but too large. The 16 MiB limit moves to `src/domain.ts` so that import check and export message share it. `writeOutside`, which also saves invoice files and the yearly PDF, writes a temporary file in the destination's folder, flushes it and renames it over the destination, sharing that step with `saveTo`. A failure removes the temporary file and leaves what stood there whole; a destination that another program holds without allowing its replacement, or that is read-only, gives `ERR_FILE_WRITE`. A destination that is a link is replaced by a file, not written through. Replacing a file creates a new one, which takes the permissions of its folder, so restrictions set on the old file alone are lost; backups have always worked this way. This is accepted: Node has no replacing call that keeps them, and writing in place would bring back the damaged export. An application killed while saving can leave a `.minibiblio-*.tmp` file in that folder, which may be deleted. Both refuse the library and its `-journal`, `-wal` and `-shm` files, present or not, by where the path leads and by file identity (`ERR_SAVE_TARGET`, for backups `ERR_BACKUP_TARGET`).

An empty string and NULL in an optional catalog field both mean "no value": `listBooks` and `listCatalog` turn NULL into the empty string, so list, filter, sorting and item page cannot tell them apart, and a round trip that turns one into the other changes nothing staff see.

The legacy migration stores nothing the export writes and the import refuses or changes: it inserts through `Records.addCatalogItem`, whose limits are those of the import.

Rows are in ascending order of `compareInventoryNumbers` (`src/cataloguing.ts`, from `speed-up-cataloguing`). Browser mode needs nothing: management screens already show "Verwaltung ist nur im Desktop verfügbar." (`src/main.tsx`).

## Risks / Trade-offs

- [Excel may not treat a tab-prefixed cell as described] → Acceptance gate, task 4.2, passed on 2026-12-28 for opening the check file by double-click.
- [Excel may drop the protection or reformat values on editing or saving] → No promise beyond opening the original export.
- [Excel may still rewrite a value the rule does not cover, such as a date spelled with another word first] → Accepted; protecting every cell would put tabs into all data.
- [Other programs see the leading tab] → Accepted for protected cells only.
- [A third-party file with a year, location or similar column is now read] → The preview lists what update mode can overwrite.
- [Replacing by rename fails where a program holds the destination open, or the folder does not allow new files] → Reported as not writable; the previous file stays.

## Migration Plan

No library format change and nothing to migrate. Rolling back removes the export; files already written stay readable for the previous version's details.
