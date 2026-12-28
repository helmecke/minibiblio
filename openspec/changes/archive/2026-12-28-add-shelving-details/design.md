# Design

## Context

See `proposal.md` for the motivation. What shapes the approach, on `main` at version 5:

- A catalog record is one row of `parity_catalog_items`. `category` is stored as `genre`; `location` and `publisher` exist already (`electron/records.ts`). `Records.addCatalogItem` fills absent optional values with null.
- The catalog form works on `Catalog`, whose values are strings (`src/domain.ts`); `CatalogEditor` renders its text fields from one list and holds one draft for `useUnsaved`. `electron/main.ts` accepts only the listed fields on `parity:saveCatalog`.
- The media list, Loans, lending from a person page and the copy picker of invoices and donations take `Book` (`src/api.ts`) from `listBooks()` and search with `searchMedia` (`src/media-search.ts`). `Book` has no media type and no shelving details.
- Each migration step commits on its own (`electron/migrations.ts`), so a library of version 3 or 4 that fails at a later step stays at the last completed version.
- The list order today is the order of `listBooks()`, `ORDER BY c.rowid`: oldest record first, apart from exact search matches. (`listCatalog()` sorts differently but does not feed the list.)
- Lending from a person page shows the first 6 matches, the copy picker the first 8 (`src/screens/Lending.tsx`, `src/screens/acquisitions/CopyLines.tsx`).
- Restore copies each table with `INSERT INTO main.t SELECT * FROM restore_source.t` (`electron/backup.ts`), which needs equal column counts and order.
- Legacy import accepts exactly its old columns (`electron/legacy.ts`); CSV update changes only the columns it reads (`electron/library.ts`).
- `tests/workspace-ui.mjs` requires eight complete rows at 1366 by 688 and nothing wider than the workspace.

`speed-up-cataloguing` and `review-unborrowed-media` are on `main`:

- `src/cataloguing.ts` has `copyDraft` (behind "Add another copy"), `valuesInUse` and `compareInventoryNumbers(a, b, today)`, which reads a short year against `today`. `CatalogEditor` receives `books` and offers native `datalist` suggestions for category and location.
- `src/collection-review.ts` has `unusedMedia`, which returns the copies longest unused first. `App` applies it, only in the view of all media in the desktop application (`reviewing`), before the availability filter and `searchMedia`; the empty list then has its own text.
- The list header is a grid: heading and add button, then view switches, filters and search. Below 1200 px the search has a row of its own (`src/style.css`); below 701 px everything stacks.
- `tests/media-search.mjs` runs only in `npm run test:browser`.

## Goals / Non-Goals

**Goals:**

- Four optional values on the existing record; no new table.
- Filtering and sorting as pure functions in the renderer, testable headless.
- A list that looks as today until staff use a filter.

**Non-Goals:**

- Database queries or indexes for search: the whole catalog is in the renderer already.
- Sortable column headers, a sort direction, multi-value filters.
- Anything in `proposal.md` under Out of Scope.

## Decisions

### Four nullable columns in version 6

`parity_catalog_items` gets `call_number TEXT`, `min_age INTEGER CHECK (min_age IS NULL OR (typeof(min_age) = 'integer' AND min_age BETWEEN 0 AND 99))`, `series TEXT` and `series_volume TEXT`, all nullable, added with `ALTER TABLE` in one transaction after `ensureSafetyCopy(db, path + ".before-v6", 5, …)` over the version 5 tables, with the checkpoint `schema-v6-before-commit`. `validateCatalog` enforces 50, 0–99 integer, 255 and 20. A plain range check would accept 1.5, and restore writes rows without `validateCatalog`; the type check keeps such a value out of the column whatever writes it. Legacy import needs no code: its rows lack the columns and get null.

*Alternative:* a separate table. It would avoid touching restore but add a join and a second write for four values of the same record.

### Restore names its columns

`versionColumns` gets version 6, with the four columns only there; versions 3 to 5 keep their lists. Restore inserts with the column list of the backup's version on both sides, so that an older backup fills the old columns and leaves the new ones null. `SELECT *` would fail for every older backup once the table has more columns.

### Values travel as strings, like the year

`Catalog` gets `call_number`, `min_age`, `series`, `series_volume` as strings, empty when unset. `saveCatalog` trims them and converts the age like `yearValue` does (one or two digits, else `ERR_INPUT`). `Book` gets `callNumber`, `minAge`, `series`, `seriesVolume` (strings) and `type`, all optional and absent in browser fixtures. As input to `saveCatalog` the four are optional: a detail left out stays as stored, so a caller that does not know them clears nothing. `addCatalogItem` leaves empty ones out of its `INSERT`, because the upgrade from version 1 adds records before the version 6 columns exist.

What set filters add to the header, the "Not borrowed for" period and "Clear filters", stands in the summary line under the heading, which in a wide window spans the first header row: the controls row has no room for either. A series or call number shown under a title wraps within 24rem. A separate status region repeats the summary after a filter changes and stays empty while the search is typed. The steps to formats 2 and 3 reuse or add safety copies like the later steps, so that an interrupted upgrade from format 1 completes on the next start and an unreadable or differing copy of format 2 no longer stops the upgrade.

Restore refuses a source before it copies or replaces anything: SQLite's "corrupt" and "not a database" errors become `ERR_BACKUP_INVALID` (other errors pass through), and so does a version 6 backup whose four shelving columns hold what the application cannot have written. SQLite's integrity check accepts such values, such as the age 1.5. Older columns are not checked.

The form places the four inputs after location; the age is a number input with `min=0 max=99`, the others have `maxLength`. The item page adds one facts row per filled value, unlike the older rows, which show "—" when empty.

### Suggestions and further copies come from `speed-up-cataloguing`

Call number and series each get a native `datalist` with `valuesInUse` of the copies in `books` that are not retired, like category and location: each spelling as written. `copyDraft` drops only the identity, status and cover of a record and keeps every other `Catalog` value, so the four are taken over without a change there; a test pins that. The age and volume get no suggestions.

### New copies on invoices and donations get no new fields

`NewCopy` has neither category nor location today: a new line records what was bought or given, and shelving happens on the record afterwards. Adding four inputs per line would lengthen forms that hold up to 500 lines. `edit-several-media` later fills details for many copies at once.

### One search, two tiers

`searchMedia(books, query, order?)` returns exact inventory number and ISBN matches first, as now, and keeps the record ID as the stand-in for a missing inventory number (exact and word match). For the other matches, `order` decides:

| `order` | Order of the other matches | Caller |
| --- | --- | --- |
| absent | words all found in today's fields first, then those needing a new field, each in input order | Catalog at Standard; lending from a person page; the copy picker |
| `"input"` | input order, no tiers | Catalog at Standard with "Not borrowed for" on (longest unused first); Loans |
| a comparator | sorted together | a chosen sort order |

Loans then sorts by due date and title as today (`src/loans.ts`); its stable sort must not receive the tier order. The tiers keep the short pickers useful: a word such as "Roman" cannot push title matches out of the first six. Ranking by call number as an exact match is not added.

### Filtering and sorting live in `src/catalog-list.ts`

The module takes the books of the view after the availability filter and "Not borrowed for", plus the filter values, and returns those that pass the filters and, separately, those that pass all but the age filter and lack an age; it also builds the value lists and provides the comparator per sort key. `searchMedia` runs after all filters, so matching and ranking see only eligible copies: an exact number on a filtered-out copy cannot outrank or suppress a match among the listed ones. The unknown-age count is the number of query matches, by `searchMedia`, among the second group. Its test bundles it with esbuild, like `tests/isbn-lookup.mjs`, because it imports from `cataloguing.ts`.

- **Values:** category, location and language lists hold the trimmed values of the current view's media, grouped without regard to case, sorted as German text; a chosen value stays listed even if no medium has it any more. Matching uses the same folding. Unlike the form suggestions, which show each spelling so that staff notice and correct them, a filter is for finding and joins them. Media type offers the fixed `catalogTypes`. Language is included because it costs one more list of the same kind.
- **Age:** `minAge` set and at most the entered number. Hiding media without an age is deliberate: listing them would offer unclassified adult titles to a child. The count line says how many are hidden, so an unfilled library does not look empty without explanation.
- **Sorting:** inventory numbers use `compareInventoryNumbers` from `speed-up-cataloguing`; no second rule is defined here (numbering restarts each year, `electron/library.ts`). Text uses one `Intl.Collator("de", { numeric: true, sensitivity: "base" })`. Missing values last; ties by title, then inventory number. Year compares numbers. Series compares series, then volume. A volume without a series sorts with "no series". Author compares the surname: the text as written if it contains a comma, otherwise its last word first, since records hold "First Last" (the ISBN lookup stores it so).
- **Standard order:** the input order is left alone. While "Not borrowed for" is on, that is its longest-unused order; any chosen sort replaces it and stays when that filter is turned off.

### Layout: sort beside the availability filter, filters on demand

The second row of the list header gains a "Sort by" select and a "Filters" button (`aria-expanded`). The button opens a further, wrapping row below that row and the search (which below 1200 px has its own), with the five filters; that row stays while one of them is set, so no filter is ever hidden. "Clear filters" appears whenever any filter, including availability and "Not borrowed for", is active, and also in the empty state. Without filters the header is as high as today, so eight rows still fit at 1366 by 688. With the filter row open, also together with "Not borrowed for", eight rows must still fit at 1366 by 768, the size the specification names.

While sorted by call number or series, the small line under the title starts with that value; no column is added.

State lives in `App` next to `onlyAvailable`; `navigate("catalog")` resets it, opening a record keeps it. Filters and sort are offered only with `window.library`. In browser mode the search also matches the new fields, of which the fixtures have only the category.

*Alternative:* five selects always visible. It costs a row on every visit and would break the eight-row limit.

### Labels

| English | German |
| --- | --- |
| Call number | Signatur |
| Recommended from (age) | Empfohlen ab (Alter) |
| Series | Reihe |
| Volume | Band |
| Filters | Filter |
| Category / Location / Language (existing) | Kategorie / Standort / Sprache |
| Media type (existing `type`) | Medientyp |
| Suitable for age | Geeignet für Alter |
| All (filter choice) | Alle |
| Clear filters | Filter zurücksetzen |
| {count} without a recommended age hidden | {count} ohne Altersangabe ausgeblendet |
| No medium matches the search and filters. | Kein Medium passt zu Suche und Filtern. |
| Sort by | Sortierung |
| Standard | Standard |
| Title / Author / Inventory number (existing fields) | Titel / Autor / Inventarnummer |
| Call number / Year / Series and volume | Signatur / Erscheinungsjahr / Reihe und Band |

The empty text applies while one of these filters or availability is active and "Not borrowed for" is off; with it on, the text of `collection-review` stays; without any filter, today's text stays.

## Risks / Trade-offs

- [The age filter shows little until ages are entered] → The hidden count explains it; `edit-several-media` speeds up filling.
- [A picture book "from 3" is also "suitable for 12"] → Only a minimum age is recorded; category narrows the result.
- [Surname guessing misorders names with several authors or suffixes] → Staff can write "Last, First"; no author records are in scope.
- [Free text splits one category into "Krimi" and "Krimis"] → Suggestions reduce it; correcting many copies is `edit-several-media`.
- [Older versions cannot open a version 6 library] → Safety copy, and the rollback steps in `DESKTOP.md`.

## Migration Plan

Upgrade happens on first start as above. Rollback: close the application and restore `MiniBiblio.sqlite.before-v6.bak` as `DESKTOP.md` describes; changes made after the upgrade are lost. `stocktaking` takes version 7 and will modify the upgrade requirement again.
