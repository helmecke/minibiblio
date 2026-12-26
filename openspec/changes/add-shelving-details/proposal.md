# Proposal

## Why

A record says what a medium is, but not where it goes on the shelf or for whom it is. Staff cannot answer "a crime story for a twelve-year-old that is available now": the search ignores category and location, the only filter is availability, and the list cannot be sorted.

## What Changes

- Every copy can have a call number ("Signatur"), a recommended minimum age ("Empfohlen ab (Alter)"), a series ("Reihe") and a volume ("Band"). All are optional, entered in the catalog form and shown on the item page only where filled.
- The catalog form suggests call numbers and series already in use. Nothing is generated from a classification.
- "Add another copy" takes over the four details.
- The search also finds call number, series, category, location and publisher. Exact inventory number and ISBN matches stay first.
- The media list gets filters for category, location, media type, language and "suitable for age", combined with the availability filter, with one action that clears all filters. Media without a recommended age are hidden by the age filter, and the list says how many.
- The media list can be sorted by title, author, inventory number, call number, year, and series with volume. The default order does not change.
- The library format moves from version 5 to 6. Existing libraries are upgraded after a safety copy, earlier backups stay restorable, and legacy imports leave the new details empty.

## Capabilities

### New Capabilities

- `catalog-list`: Filtering and sorting the media list, and the order of search results from the additional details.

### Modified Capabilities

- `cataloguing` (introduced by `speed-up-cataloguing`): the shelving details of a copy, their suggestions, and their transfer to a further copy. Added requirements only.
- `workspace-presentation`: the search covers the additional fields.
- `library-data`: the upgrade requirement covers the new version; backup, restore and legacy import handling of the new details is added.

## Dependency

- `speed-up-cataloguing` must land first: this change extends its "Add another copy" and reuses its suggestions and inventory number comparison.
- `review-unborrowed-media` lands before this one. Its "Not borrowed for" filter combines with the filters here, and a chosen sort order replaces its ordering.

## Impact

- **Library and bridge:** `electron/migrations.ts`, `backup.ts`, `records.ts`, `library.ts`, `main.ts`; `src/domain.ts`, `src/api.ts`. Older application versions cannot open an upgraded library.
- **Renderer:** `src/screens/CatalogEditor.tsx`, `src/main.tsx`, `src/media-search.ts` (also used by Loans, lending from a person page and the copy picker of Acquisitions), a new `src/catalog-list.ts`, `src/i18n.ts`, `src/style.css`.
- **Tests and documentation:** version expectations in existing tests, a new headless and a new interface test, `DESKTOP.md`, `PARITY_REVIEW.md`.
- No new internet request or runtime dependency.

## Out of Scope

CSV import or export of the new fields (`export-catalog-csv`), editing several media at once (`edit-several-media`), labels (`print-labels`), the new fields on invoice and donation lines, filling series or age from the ISBN lookup, a managed list of categories or locations, a title/copy split, keywords, saved searches, remembered filters or sort order after a restart, and filters or sorting in browser mode.
