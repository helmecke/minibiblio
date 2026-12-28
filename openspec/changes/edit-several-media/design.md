# Design

## Context

See `proposal.md` for motivation and dependencies. State of `main` today:

- The media list is rendered inline in `src/main.tsx`. `selection` is a set of record ids; search and filters keep it, `navigate` and `showMedia` clear it. `chosen` and `hidden` are derived from it and `filtered`. The selection bar exists when `mediaView === "all"` and `window.library` is present.
- `canRetire` (`isOnShelf`: not retired, no open loan, status not `borrowed`) disables the checkbox, prunes the selection when `books` changes, filters `chosen`, and disables Retire on the item page. `retire` in `electron/acquisitions.ts` already refuses a copy on loan (`ERR_RETIRE_ON_LOAN`), all or nothing. The canonical `retirement` spec still says that a copy on loan is not selectable.
- `src/RetireDialog.tsx` is the pattern for an action on the selection: a Base UI dialog, `busy` and `error` state, closing keeps the selection.
- `electron/records.ts` has `updateCatalogItem(id, changes)`, which validates the whole record and sets `updated_at`; `transaction` nests. `retiredOn(id)` tells a retired copy.
- `listBooks` (`electron/library.ts`) gives category (the stored `genre`) and location as empty strings where the record has null.
- Retiring is limited to `MAX_COPIES` (500) by the `list` helper of `electron/main.ts` and by `retire` in `electron/acquisitions.ts`.
- Undoing a return compares the loan, not the medium (`undoableReturn`), so changing details does not affect it. `src/spine.ts` derives the colour from the category.

From the earlier changes, merged:

- `add-shelving-details`: record columns `min_age` (integer or null) and `series`; `Book.minAge` and `Book.series` as strings, `Book.type`; age 0 to 99, series at most 255 characters; filters narrow `filtered`.
- `speed-up-cataloguing`: `valuesInUse` in `src/cataloguing.ts` with native `datalist` suggestions.

## Goals / Non-Goals

**Goals:**

- One library operation that applies a change to many records atomically, with the field list in one place.
- Reuse the selection bar, the dialog pattern, and the suggestions of the earlier changes.

**Non-Goals:**

- Undo, a change log, or an automatic safety copy.
- A generic bulk editor for arbitrary fields.

## Decisions

### A review step instead of undo

The dialog has two steps: choose, then review. The review lists the replaced values with their counts, the number of changing copies, how many of those are hidden, and that the change cannot be undone. The number of copies stands in a column of its own before each value: after it, "Regal 3 3×" reads as part of the value. A mistake that matters is then visible before it happens: unexpected values or hidden copies in the list.

Alternative: one-level Undo held in memory, like the return receipts in `electron/library.ts`. It would need stored previous values per copy, rules for when a later edit, CSV import, deletion, retirement, or restore invalidates them, a second bridge call, and a notice. It is the larger solution and is lost on closing the application anyway. Alternative: a safety copy before each edit. Restoring it would also throw away all other work since.

### One field list, three choices per field

The dialog holds one draft: for each field a choice `keep` (default), `set`, or `clear`, and a value. Each field is a row with a `select` for the choice; the value control appears only for `set`. Media type has no `clear`. So "leave unchanged" is a choice that is read, never an empty box, and clearing cannot happen by deleting text. Alternative: empty box means unchanged, plus a "clear" checkbox. Rejected: two controls that can contradict each other.

| Field | On `Book` and the bridge | Record column | Input |
| --- | --- | --- | --- |
| Category | `category` | `genre` | text, at most 100, suggestions |
| Location | `location` | `location` | text, at most 100, suggestions |
| Minimum age | `minAge` | `min_age` | number, 0 to 99 |
| Series | `series` | `series` | text, at most 255, suggestions |
| Media type | `type` | `type` | the fixed `catalogTypes` |

Suggestions are native `datalist`s filled by `valuesInUse` from the copies that are not retired, each spelling as written, with free text.

### One normalization for review and write

A new module `src/edit-several.ts` without React holds the five fields and their normalization, used by the dialog and by the library. A value is a string or `null`: an absent or empty value is `null`, `"0"` stays age 0, and nothing stored is trimmed, so that " Krimi" to "Krimi" is a change. Only an entered value is trimmed, and it must be non-empty and valid; an entered age is one or two digits, as `add-shelving-details` accepts, and becomes its canonical decimal string ("00" is "0") before the review, the stale check, and the write. `clear` is the explicit `null`. So the review counts exactly the copies the library writes, and a no-op never sets `updated_at`.

German and English labels:

| Use | German | English |
| --- | --- | --- |
| Button in the selection bar | Bearbeiten | Edit |
| Button in the selection bar | Angezeigte auswählen | Select all shown |
| Bar hint | {count} ausgeliehen – zum Aussondern abwählen | {count} on loan – unselect to retire |
| Dialog title | Mehrere Medien bearbeiten | Edit several media |
| Field choices | Unverändert lassen / Setzen auf / Leeren | Leave unchanged / Set to / Clear |
| Field labels | Kategorie, Standort, Empfohlen ab (Alter), Reihe, Medientyp | Category, Location, Recommended from (age), Series, Media type |
| Step buttons | Weiter, Zurück, {count} Medien ändern (one: 1 Medium ändern) | Continue, Back, Change {count} items (one: Change 1 item) |
| Review count | {changed} von {selected} ausgewählten Medien werden geändert (changed one: wird geändert) | {changed} of {selected} selected items will change |
| Review, hidden | {count} davon werden gerade nicht angezeigt (one: 1 davon wird gerade nicht angezeigt) | {count} of them are not displayed (one: 1 of them is not displayed) |
| Review, above the replaced values | Bisher | Replaces |
| Review, before each replaced value | {count} Medien (one: 1 Medium) | {count} items (one: 1 item) |
| Review, no value | (ohne Angabe) | (not set) |
| Review, cleared | wird geleert | will be cleared |
| Review, warning | Dies lässt sich nicht rückgängig machen. | This cannot be undone. |
| Nothing differs | Alle ausgewählten Medien haben diese Werte bereits. | All selected media already have these values. |
| Refused | Nichts wurde geändert: Ein ausgewähltes Medium wurde inzwischen geändert, gelöscht oder ausgesondert. | Nothing was changed: a selected item has since been changed, deleted, or retired. |
| Success | {count} Medien geändert (one: 1 Medium geändert) | {count} items changed (one: 1 item changed) |
| Retire hint | Höchstens 500 Medien auf einmal aussondern – Auswahl verkleinern | At most 500 media can be retired at once – select fewer |

Existing message keys are reused where the wording matches.

### The review is computed in the renderer

The review is a snapshot taken on entering it: the ids, the reviewed values, the counts, and the hidden count. It is what is shown and what is sent. A reload of the list that arrives later, asked for before the dialog opened, changes nothing in it; otherwise it would replace the reviewed values under a focused confirm button, and the library would accept the new ones. Going back and on takes a new snapshot.

A copy changes if at least one chosen field differs after normalization, compared exactly, so "krimi" to "Krimi" counts. The count and the replaced values come from the selected books; hidden ones are those not in `filtered`. Replaced values are listed per distinct stored value, in a scrolling list like `.retire-list`; the new value itself is not listed as replaced. A value with spaces around it is shown in quotation marks, so that the difference to the new one can be seen. Alternative: a preview call to the library. Rejected: the renderer has the data, and the write checks what was reviewed.

### One transaction that checks what was reviewed

`Library.editMany(items, changes)` takes `changes`, only the fields to change (a string to set, `null` to clear; `type` cannot be `null`), and per selected copy its id and `before`: the normalized values of those same fields as the review showed them. An empty list or change set, duplicate ids, an unknown field, or a `before` with other keys than `changes` is `ERR_INPUT`. In one `records.transaction` it reads each copy and refuses with `ERR_NOT_FOUND` if it is missing, `ERR_RETIRED` if it is retired, and the new code `ERR_CHANGED` if a normalized stored value differs from `before`, also for a copy that would not change. It calls `updateCatalogItem` only for copies that differ and returns their number. `saveCatalog` is not used: it takes whole records and covers, and its status rules do not apply because status is never passed.

The bridge method is `editMany` on `ParityBridge`, desktop only; `electron/main.ts` allows only the five fields. `src/browser-api.ts` is not touched.

### Copies on loan can be selected

`canRetire` stays the rule for retiring. Selecting, pruning, and `chosen` use "not retired" instead. In the bar, Retire is disabled while any chosen copy fails `canRetire`, with the hint of the table. Alternative: retire the others and skip copies on loan. Rejected: it silently differs from what was selected, and retiring is all or nothing. The library rule is unchanged.

### The 500 limit stays with retiring only

"Select all shown" can exceed 500, and a clean-up must not be split into batches, so the `editMany` handler checks its array without the cap of the `list` helper (still every id with `id`). In the selection bar, Retire is disabled while more than `MAX_COPIES` copies are chosen, hidden ones included, with its own hint, beside the on-loan hint if both apply. The selection is kept. The bridge and `retire` keep their limit and the on-loan refusal unchanged. Alternative: let the retire dialog fail. Rejected: it ends in the general input message after date and reason were entered.

### The selection bar and select all

"Edit" sits beside the actions already in the bar, disabled without a selection. The hints stand in the announced count at the left, in room reserved for them, so that selecting moves neither buttons nor rows. "Select all shown" is in the bar, adds every selectable copy of `filtered` to the selection, and is disabled when all of them are selected or none is shown. A button rather than a header checkbox: with hidden selected copies a tri-state checkbox cannot say clearly what a second click removes. Selecting and "Clear selection" move the focus to the bar, because the button that had it is disabled then.

### After saving, refusal, and Ctrl+F

On success the dialog closes, books are reloaded, the selection is cleared (as after retiring), the notice confirms the number, and focus goes to the selection bar. On `ERR_NOT_FOUND`, `ERR_RETIRED`, or `ERR_CHANGED` the dialog stays on the review, reloads the books, takes a new snapshot of them, shows it with the refusal, and moves the focus to the summary, so that a held or second Enter does not confirm it; staff confirm again or cancel. With no selected copy left or nothing differing, there is nothing to confirm. If that reload fails, the books are known to be out of date: the review cannot be confirmed, and going on from the first step reloads before it takes a snapshot. A later successful reload removes the message that the library could not be loaded. Ctrl+F is ignored while the dialog is open, like the retire dialog, so no `useUnsaved` registration is needed.

Because nothing can be undone, the dialog differs from the retire dialog in three ways. A click beside it does not close it, so that the second click of a double click cannot drop the draft. It cannot be closed while a save runs, so that nobody takes a running change for cancelled. Reaching the review puts the focus on its summary, not on the confirming button, and that button ignores the second click of a double click and a held key.

## Risks / Trade-offs

- [A wrong confirmed edit overwrites differing values for good] → Review with replaced values and counts; backup and restore in Settings remain.
- [Hidden selected copies are changed by accident] → The review names their number.
- [Clearing or changing a series leaves volume numbers behind] → Accepted; volume is per copy, and clearing it implicitly would discard data.
- [A record with an invalid stored value elsewhere blocks the whole edit] → All write paths validate with `validateCatalog`, so this needs a damaged file; the edit then fails without partial effect.
- [Earlier changes end up naming things differently] → The first task checks Context against their code.

## Migration Plan

No data or format change. Rollback reverts the commits.
