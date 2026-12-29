# Proposal

## Why

A small library cannot check whether the copies in its records are still on the shelves. One to five people need to do this over days or weeks beside normal opening hours, and end with a list of what is missing.

## What Changes

- A new "Stocktake" entry in the Management group of the sidebar. The stocktake needs the desktop application; in browser mode the entry says so, like the other tools.
- Staff start a stocktake for the whole collection, one location or one category. One runs at a time; it survives closing the application and is part of backups.
- Staff enter inventory numbers one after another, by keyboard or with a scanner that types like one, and see at once what each means: seen, already seen, unknown, matching several copies, not part of this stocktake, marked lost, retired, or on loan according to the records. Warnings are informational: staff correct loans and status in the existing screens.
- Unknown numbers and numbers matching several copies stay in the warnings until the stocktake ends; staff can remove an entry they have dealt with.
- A copy lent or returned since the start counts as seen. Copies on loan are listed separately.
- Progress, and a list of the copies not yet seen, sortable by location and call number, to check at the shelves.
- On finishing, staff can mark chosen missing copies as lost. Nothing is marked without confirmation. Retiring stays a separate action.
- A finished stocktake keeps its dates, scope, counts and missing list. A running stocktake can be cancelled.
- **BREAKING**: the library format gains one version, so earlier application versions cannot open an upgraded library.

Out of scope: several computers at once, importing files from memory scanners, RFID, entering ISBNs, exporting or printing the lists, deleting or editing finished stocktakes, and sounds.

Builds on four changes that have landed:

- `speed-up-cataloguing`: the order of inventory numbers.
- `add-shelving-details`: the call number (Signatur), library format 6, on which this change builds format 7, and the matching of locations and categories.
- `export-catalog-csv`: the sidebar with "CSV files", which the navigation delta builds on.
- `print-labels`: how a scanned or typed inventory number finds a copy.

## Capabilities

### New Capabilities

- `stocktaking`: Running a stocktake, recording which copies are seen, listing what is missing, finishing or cancelling it, and keeping the results.

### Modified Capabilities

- `staff-navigation`: The Management group gains the Stocktake entry.
- `library-data`: Upgrade, backup, restore and legacy import cover stocktakes.

## Impact

- **Main process:** a new `electron/stocktake.ts`; changes to `migrations.ts`, `backup.ts`, `records.ts`, `library.ts` (legacy import), `main.ts` and `preload.ts`.
- **Renderer:** a new `src/screens/Stocktake.tsx` and `src/stocktake.ts`; changes to `src/main.tsx`, `api.ts`, `domain.ts`, `validation.ts`, `i18n.ts`, `LegacyImport` notice and styles.
- **Tests and documentation:** new rule and interface tests, updated version and navigation expectations, `DESKTOP.md`, `AGENTS.md`, CI.
- No new runtime dependency and no internet access.
