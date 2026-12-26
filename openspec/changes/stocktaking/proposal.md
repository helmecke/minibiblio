# Proposal

## Why

A small library cannot check whether the copies in its records are still on the shelves. One to five people need to do this over days or weeks beside normal opening hours, and end with a list of what is missing.

## What Changes

- A new "Stocktake" entry in the Management group of the sidebar (desktop only).
- Staff start a stocktake for the whole collection, one location or one category. One runs at a time; it survives closing the application and is part of backups.
- Staff enter inventory numbers one after another, by keyboard or with a scanner that types like one, and see at once what each number means: seen, already seen, unknown, not part of this stocktake, marked lost, retired, or on loan according to the records.
- A copy lent or returned since the start counts as seen. Copies on loan are listed separately.
- Progress, and a list of the copies not yet seen, sortable by location and call number, to check at the shelves.
- On finishing, staff can mark chosen missing copies as lost. Nothing is marked without confirmation. Retiring stays a separate action.
- A finished stocktake keeps its dates, scope, counts and missing list. A running stocktake can be cancelled.
- **BREAKING**: the library format gains one version, so earlier application versions cannot open an upgraded library.

Out of scope: several computers at once, importing files from memory scanners, RFID, entering ISBNs, exporting or printing the lists, deleting or editing finished stocktakes, and sounds.

Depends on `add-shelving-details` (landing before this change): it adds the call number (Signatur) and takes the library format version that this change builds on.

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
