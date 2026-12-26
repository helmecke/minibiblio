# Design

## Context

See `proposal.md` for motivation and dependencies. State of `main` today:

- The media list is rendered inline in `src/main.tsx`. `selection` is a set of record ids; search and the availability filter keep it, `navigate` and `showMedia` clear it, and an effect drops ids that fail `canRetire` after `books` changes. `chosen` and `hidden` are derived from it and `filtered`. The selection bar exists when `mediaView === "all"` and `window.library` is present.
- `src/RetireDialog.tsx` is the pattern for an action on the selection: a Base UI dialog, `busy` and `error` state, `onClose` keeps the selection.
- `electron/records.ts` has `updateCatalogItem(id, changes)`, which validates the whole record (`genre` and `location` up to 100 characters) and sets `updated_at`; `transaction` nests. `retiredOn(id)` tells a retired copy.
- `electron/library.ts` `listBooks` returns category (`genre`) and location but not the media type.
- `electron/main.ts` rejects IPC lists longer than `MAX_COPIES` (500, `src/acquisitions.ts`) in its `list` helper.
- Undoing a return compares the loan, not the medium (`undoableReturn`), so changing details does not affect it. `src/spine.ts` derives the colour from the category.

Assumed from the earlier changes, to be checked against their code when applying: `add-shelving-details` adds `min_age` and `series` to the record, `Book`, and `validateCatalog`, plus filters that narrow `filtered`; `speed-up-cataloguing` provides a way to suggest values in use; `print-labels` makes every non-retired copy selectable and keeps retiring refused for copies on loan.

## Goals / Non-Goals

**Goals:**

- One library operation that applies a change to many records atomically, with the field list in one place.
- Reuse the selection bar, the dialog pattern, and the suggestion control of the earlier changes.

**Non-Goals:**

- Undo, a change log, or an automatic safety copy.
- A generic bulk editor for arbitrary fields.

## Decisions

### A review step instead of undo

The dialog has two steps: choose, then review. The review lists the replaced values with their counts, the number of changing copies, how many of those are hidden, and that the change cannot be undone. A mistake that matters is then visible before it happens: unexpected values or hidden copies in the list.

Alternative: one-level Undo held in memory, like the return receipts in `electron/library.ts`. It would need stored previous values per copy, rules for when a later edit, CSV import, deletion, retirement, or restore invalidates them, a second bridge call, and a notice. It is the larger solution and is lost on closing the application anyway. Alternative: a safety copy before each edit. Restoring it would also throw away all other work since. See Open Questions.

### One field list, three choices per field

The dialog holds one draft: for each of category, location, minimum age, series, and media type a choice `keep` (default), `set`, or `clear`, and a value. Each field is a row with a `select` for the choice; the value control appears only for `set`. Media type has no `clear`. So "leave unchanged" is a choice that is read, never an empty box, and clearing cannot happen by deleting text. Alternative: empty box means unchanged, plus a "clear" checkbox. Rejected: two controls that can contradict each other.

Text values are trimmed. Category and location follow the 100-character limit; series and minimum age follow the rules of `add-shelving-details` (its validation and input control are reused, not repeated).

German and English labels:

| Use | German | English |
| --- | --- | --- |
| Button in the selection bar | Bearbeiten | Edit |
| Button in the selection bar | Angezeigte auswählen | Select all shown |
| Dialog title | Mehrere Medien bearbeiten | Edit several media |
| Field choices | Unverändert lassen / Setzen auf / Leeren | Leave unchanged / Set to / Clear |
| Field labels | Kategorie, Standort, Empfohlen ab (Alter), Reihe, Medientyp | Category, Location, Recommended from (age), Series, Media type |
| Step buttons | Weiter, Zurück, {count} Medien ändern (one: 1 Medium ändern) | Continue, Back, Change {count} media |
| Review count | {changed} von {selected} ausgewählten Medien werden geändert | {changed} of {selected} selected media will change |
| Review, hidden | {count} davon werden gerade nicht angezeigt | {count} of them are not displayed |
| Review, no value | (ohne Angabe) | (not set) |
| Review, cleared | wird geleert | will be cleared |
| Review, warning | Dies lässt sich nicht rückgängig machen. | This cannot be undone. |
| Nothing differs | Alle ausgewählten Medien haben diese Werte bereits. | All selected media already have these values. |
| Refused | Nichts wurde geändert: Ein ausgewähltes Medium ist nicht mehr vorhanden oder ausgesondert. | Nothing was changed: a selected item no longer exists or has been retired. |
| Success | {count} Medien geändert (one: 1 Medium geändert) | {count} media changed |

Existing message keys are reused where the wording matches.

### The review is computed in the renderer

A copy changes if at least one chosen field differs from its present value, compared exactly, so "krimi" to "Krimi" counts. `Book` has category, location, and, after `add-shelving-details`, minimum age and series; add the media type to `Book` in `listBooks` unless it is there by then. The count and the replaced values come from the selected books; hidden ones are those not in `filtered`. Replaced values are listed per distinct stored value, in a scrolling list like `.retire-list`; the new value itself is not listed as replaced. Alternative: a preview call to the library. Rejected: `books` is reloaded after every change and there is one window.

### One transaction in the library

`Library.editMany(itemIds, changes)` takes distinct ids and an object holding only the fields to change: a string or number to set, `null` to clear; `type` cannot be `null`. An empty object, an empty or duplicate id list, or an unknown field is `ERR_INPUT`. In one `records.transaction` it reads each copy, throws `ERR_NOT_FOUND` if it is missing and `ERR_RETIRED` if it is retired, and calls `updateCatalogItem` only for copies that differ, so others keep their `updated_at`. It returns the number changed. `saveCatalog` is not used: it takes whole records and covers, and its status rules do not apply because status is never passed.

The bridge method is `editMany` on `ParityBridge`, desktop only; `electron/main.ts` allows only the five fields. `src/browser-api.ts` is not touched.

### No limit of 500 for editing

"Select all shown" on a library of a few thousand copies can exceed `MAX_COPIES`. A category clean-up must not be split into batches, and one SQLite transaction over a few thousand rows is quick. The `editMany` handler therefore checks its array without the `list` helper's cap (still every id with `id`). See Open Questions for retiring.

### The selection bar and select all

"Edit" sits beside the actions already in the bar, disabled without a selection. "Select all shown" is in the bar, adds every selectable copy of `filtered` to the selection, and is disabled when all of them are selected or none is shown. A button rather than a header checkbox: with hidden selected copies a tri-state checkbox cannot say clearly what a second click removes. If an earlier change already offers this action, it is reused.

### After saving, refusal, and Ctrl+F

On success the dialog closes, books are reloaded, the selection is cleared (as after retiring), the notice confirms the number, and focus goes to the selection bar. On `ERR_NOT_FOUND` or `ERR_RETIRED` the dialog stays on the review, shows the refusal, and reloads the books, so the selection effect drops the vanished copy and the counts are current; staff confirm again or cancel. Ctrl+F is ignored while the dialog is open, like the retire dialog, so no `useUnsaved` registration is needed.

## Risks / Trade-offs

- [A wrong confirmed edit overwrites differing values for good] → Review with replaced values and counts; backup and restore in Settings remain.
- [Hidden selected copies are changed by accident] → The review names their number.
- [Clearing or changing a series leaves volume numbers behind] → Accepted; volume is per copy and outside this change.
- [A record with an invalid stored value elsewhere blocks the whole edit] → All write paths validate with `validateCatalog`, so this needs a damaged file; the edit then fails without partial effect.
- [Earlier changes name things differently] → The first task checks the assumptions in Context before code is written.

## Migration Plan

No data or format change. Rollback reverts the commits.

## Open Questions

None blocks implementation; each states the choice this plan makes.

- Undo is not offered. If the owner wants one despite the review step, it would be a separate follow-up.
- Series volume is kept when the series is changed or cleared.
- Editing accepts more than 500 copies, retiring does not (`electron/acquisitions.ts`). After "Select all shown", retiring more than 500 is refused with the general input message, unless an earlier change has handled this.
