# Design

## Context

See `proposal.md` for motivation. The relevant current state:

- `src/main.tsx` renders the media list: the views All and Retired (`mediaView`), the "Only available media" checkbox, the search, and a selection bar in the All view. `filtered` is `searchMedia(books.filter(...), query)`; the hidden-selection count is derived from it. `navigate("catalog")` resets view and availability filter; opening a record keeps them.
- `canRetire` in `src/main.tsx` is: not retired, no open loan (`book.patron`), status not `borrowed`.
- `searchMedia` (`src/media-search.ts`) puts exact inventory number and ISBN hits first and otherwise keeps the input order.
- `Library.listBooks` (`electron/library.ts`) sends every copy with its full loan history (`checkoutAt`, `returnedAt`), but not its `created_at`. The renderer's `Book` (`src/api.ts`) has no added date.
- `created_at` of a catalog record is set when it is added (`addCatalogItem` in `electron/records.ts`): now for the catalog form, invoices, donations and CSV import (`importCsv` passes none); the exported value for a legacy import (`replaceLegacy`, required by `electron/legacy.ts`). `updateCatalogItem` never changes it, so CSV updates keep it. The upgrade from the version 1 preview format (`electron/migrations.ts`) stamped the upgrade time. Backup and restore carry it (`electron/backup.ts`).
- The origin date of a purchase or donation is typed by staff, is optional, and can be recorded or changed for an existing copy (`electron/acquisitions.ts`).

## Goals / Non-Goals

**Goals:** answer "what has nobody borrowed for N years" from data already stored, inside the existing list, without a library format change.

**Non-Goals:** a new screen or media view, a query in the database, storing anything, a general sorting control, and loan counts.

## Decisions

### A filter in the All view, not a third view

The result is a subset of all media that staff retire with the All view's selection bar. As a filter it keeps that bar, the search, the availability checkbox and the filters `add-shelving-details` adds (for example one category or location at a time) without any of them being repeated, and it needs no change to navigation or to the rule that changing the view clears the selection. Alternative: a third tab beside All and Retired. Rejected: selection, search and every later filter and bar action would have to be extended to it.

The control is a checkbox with the period beside it, next to "Only available media"; the period `select` is shown only while the box is checked. Its state lives in `App` next to `onlyAvailable`; `navigate("catalog")` turns it off. The chosen period stays until the application closes. In the Retired view and in browser mode the control is absent and the filter is not applied.

### The added date is the creation of the catalog record

`listBooks` sends `created_at` as `addedAt` (desktop only). It marks the moment from which the application could have recorded a loan of this copy, which is what "not borrowed for three years" needs: a copy catalogued last month cannot be shown to be unused, however old the book is. Alternative: the earlier of creation and origin date. Rejected: the origin is optional and typed by hand, and it would list copies whose loans the application never saw.

Consequences to state in `DESKTOP.md`:

- Loans from before MiniBiblio are unknown unless a legacy import brought them.
- A library that filled its catalog by CSV import gets an empty list until the chosen period has passed since the import. The empty-list text says why.
- A legacy import uses the creation date of the old system, which is when the record was entered there.
- Deleting a record and entering the copy again starts the period anew.

### A loan counts by the day it began

The last loan is the latest `checkoutAt` in the history, whatever its status, as a local date (`localDate`). `returnedAt` and extensions are ignored. The maximum is computed, not taken from the first history entry, because the stored strings can carry different time zone offsets. An undone return leaves an open loan, so the copy drops out.

A stored date without a time is that calendar day, any other the local day of its moment (`calendarDay`, also used for the two dates in a row). A copy whose added date or any loan date cannot be read is not listed, since it cannot be shown to be unused; an impossible day such as 30 February is not checked.

### The boundary is a real calendar date

The boundary is today's local date with the year reduced by the period, written `YYYY-MM-DD`; if today is 29 February and that year has none, it is 1 March, so that the hint never names an impossible date. A copy is eligible if `localDate(addedAt)` and the last loan date are both before it.

### One small module holds the rule

`src/collection-review.ts` takes the books, the period and `now` and returns the listed books in order: `lastLoan ?? addedAt` ascending, then title, then inventory number by `compareInventoryNumbers`. It also provides the last loan date and the boundary for the row and the hint. Its test for "on loan or retired" is the one `canRetire` uses today; `canRetire` calls it, so that a later change to what is selectable (`print-labels`) does not change this list.

`main.tsx` applies the module before `searchMedia`, so exact number and ISBN hits stay first and the existing ranking requirement holds. The availability filter applies as today.

This change offers no other order. `add-shelving-details`, which lands later, adds a sort choice: at "Standard" the order stays exact matches first, then longest unused, without its tier for matches in additional details; a chosen sort replaces the longest-unused order. Its filters also keep the empty text below while this filter is on.

### The order of inventory numbers

`src/cataloguing.ts` holds `compareInventoryNumbers(a, b, today = new Date())`, as `speed-up-cataloguing` describes it: a standard number is digits, "/" and a year of one, two or four digits, spaces around either part ignored. Standard numbers sort by year, then number, before all others, which sort in natural text order, as do standard numbers of equal year and number. A one- or two-digit year above the current two-digit year counts as 19xx, else as 20xx. Texts that compare equal that way, such as "1/26" and "01/26", are ordered by the text itself. Numbers beyond the exact range of `Number` are not handled. `today` sets that pivot, so that tests do not depend on the day they run.

### Labels

| English | German |
| --- | --- |
| Not borrowed for | Nicht ausgeliehen seit |
| Period (accessible name of the choice) | Zeitraum |
| 1 year; {count} years | 1 Jahr; {count} Jahren |
| Last loan | Letzte Ausleihe |
| Never lent | Nie ausgeliehen |
| Added | Erfasst am |
| No loan since {date}. Only loans recorded here count. | Keine Ausleihe seit {date}. Nur hier erfasste Ausleihen zählen. |
| No matching items. Newly added or imported media appear only after the period has passed. | Keine passenden Medien. Neu erfasste oder importierte Medien erscheinen erst nach Ablauf des Zeitraums. |

The hint joins the count line under the list heading. The two date columns come before the row arrow. Dates are written as the retirement date already is (`YYYY-MM-DD`).

### Layout

`.catalog-top` in `src/style.css` places the views, the availability filter and the search in three grid columns. The two filters share the middle column in one wrapping group, which later filters can join. Up to 1200 px the search would cover them, so there it takes its own row and the last column holds only the add button; Loans has no view tabs and is not affected.

## Risks / Trade-offs

- [The list is empty for years after a CSV start] → Honest by design; the empty text and `DESKTOP.md` say so.
- [A copy lent long before and returned only recently counts as unused] → Needs a loan longer than the period; the row and record show the history.
- [Copies used only in the library room, or worth keeping, are listed] → Staff decide; nothing happens without the retire dialog.
- [Another computation over all histories on each render] → A few thousand copies at most, the same order of work as the search.

## Migration Plan

No data or format change. Rollback reverts the commits.
