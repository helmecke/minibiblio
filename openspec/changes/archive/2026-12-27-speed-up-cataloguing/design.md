# Design

## Context

See `proposal.md` for motivation. The current state:

- `src/screens/CatalogEditor.tsx` adds (`itemId` "new") and edits. It gets `ParityApi` only, loads one record from `listCatalog`, and holds one draft registered with `useUnsaved`. `blankCatalog()` presets the language to "English". `src/screens/acquisitions/CopyLines.tsx` presets "German" or "English" from the interface.
- `useLookup` in `src/screens/LookupField.tsx` counts the preset language as empty while `languagePreset` is true and it is untouched (`mergeDetails` in `src/isbn-lookup.ts`, which also has `normalizeIsbn` and `toIsbn13`). `IsbnField` is shared by the catalog form and `CopyLines`.
- `listBooks` (`electron/library.ts`) already gives each copy its inventory number, title, ISBN, status, loan history, retirement, category (the stored `genre`), location, and cover version. `src/main.tsx` holds this as `books` and reloads it on opening Catalog and after every save; `Acquisitions.tsx` loads its own and passes it to `CopyLines`.
- `saveCatalog` returns nothing. A cover is one row per record in `item_covers` (`electron/records.ts`, `setCover`): a stored JPEG, or for the German National Library only an ISBN.
- `Status` (`src/Status.tsx`) shows retired, overdue, on loan, and the other states of a copy.
- `src/cataloguing.ts`, without React, holds `compareInventoryNumbers(a, b, today)`: numbers of the form number/year by year, then number, before all others in natural text order, and different texts never tie. `tests/library-rules.mjs` tests it.

## Goals / Non-Goals

**Goals:**

- Use the data the renderer already has; no new IPC call and no library format change.
- One place that says what another copy takes over, so that fields added later are included.

**Non-Goals:**

- A unique constraint or any other check on the ISBN in the library.
- A new suggestion component, or suggestions on invoice and donation lines, which have no category or location.
- Another copy from an invoice or donation form, from the list, or for several copies at once.

## Decisions

### Rules in `src/cataloguing.ts`

This change adds to the module, keeping it free of React and tested headlessly:

- `isbnKey(text)`: the text without spaces and hyphens. A valid ISBN gives its 13-digit form. Text that has the shape of an ISBN but a wrong check digit gives itself, so that records imported with such a number still match. Anything else gives nothing, so a half-typed number matches nothing.
- `copiesWithIsbn(books, isbn)`: the copies with the same key, those not retired first, each group ordered by `compareInventoryNumbers`; and the copy to take for "Add another copy": the last one in `books` order that is not retired, else the last one. `listBooks` orders by `rowid` and updates keep it (`Records.replace` is an `UPDATE`), so this is the copy last added to this library.
- `copyDraft(record)`: see below.
- `valuesInUse(values)`: the non-empty values, each exactly once, sorted for the interface language.

`searchMedia` keeps its own, looser comparison; changing search is not part of this.

### The notice sits under the ISBN field

A new `src/screens/KnownIsbn.tsx` renders inside `IsbnField`, after the lookup messages, in a `role="status"` region. Each copy is one line: inventory number, title, `Status`. A long list, such as a class set, scrolls within a limited height. `CatalogEditor` shows it only for a new medium and gets `books` as a prop from `src/main.tsx`; `CopyLines` already has `books`. No new data is loaded, and nothing is disabled by it.

The button is offered in the catalog form only while the form was not itself filled from a record. In `CopyLines` there is none: it would leave the invoice and drop its input.

Visible texts (German / English):

| Where | German | English |
|---|---|---|
| Notice heading | Diese ISBN ist schon im Katalog: | This ISBN is already in the catalog: |
| Button in the notice | Weiteres Exemplar von {number} | Add another copy of {number} |
| Button on the item page | Weiteres Exemplar | Add another copy |
| Heading of the form | Weiteres Exemplar von {number} | Another copy of {number} |
| Question before replacing input | Die bisherigen Eingaben durch die Angaben von Exemplar {number} ersetzen? | Replace what you entered with the details of copy {number}? |

### Another copy is the add form with a source record

`CatalogEditor` gets `copyOf?: string`. It loads that record from `listCatalog`, as editing does, and takes `copyDraft(record)` as both draft and baseline, so an untouched form is not unsaved input. `languagePreset` is false for it.

`copyDraft` drops `id`, `catalog_id`, and `cover`, sets `status` to "available", and keeps everything else. That status is a default: the form keeps its status control, and `saveCatalog` writes what staff chose. So the fields `add-shelving-details` adds (call number, minimum age, series, volume) are taken over without a change here. Loans, origin, and retirement are not part of a catalog record at all. The application has no field for the condition of a copy; return notes belong to loans. `description` counts as bibliographic.

`src/main.tsx` holds `copyOf` beside `catalogEditor` and keys the editor by both. Choosing the button in the notice sets `copyOf`, which mounts the form anew, so that a running lookup, offers, and a file being read are dropped with the old draft. Before that, `window.confirm` asks if the draft differs from its baseline in anything but the ISBN, or if a cover file is being read (`reading`), which is not in the draft yet. Declining changes nothing, so the read completes. Focus goes to the title field of the new form.

The item page shows the button where it shows Edit (Catalog, desktop). It is also offered for retired copies: replacing a worn-out book is a common reason.

Alternative: merge the record into the typed draft. Rejected: nobody can tell which value came from where.

### The cover is copied in the library, not through the renderer

`CatalogInput` gets `coverFrom?: string`, set by `copyDraft` when the record has a cover. `saveCatalog` applies it only when creating and only when `cover` is absent: it copies the source's `item_covers` row to the new record (source, ISBN, picture). For the German National Library that row holds the reference alone, so no picture can be stored. `cover: null` or a newly chosen or found cover takes precedence.

The form shows the source's cover with `itemCover(coverFrom, …)` and treats it like a saved cover, so removing it and offering a found one work as they do when editing. `electron/main.ts` allows `coverFrom` and checks it as an ID.

Alternative: the renderer reads the picture and sends it back as a new cover. Rejected: the content security policy and the DNB rule both stand against handling pictures that way, and re-encoding loses quality.

### `saveCatalog` returns the record ID

After saving another copy, the app reloads the books and selects the new record. Plain adding and editing return as today. A form that staff have left while it saved moves nothing: it only reloads the books. If the reload after another copy fails, the form is replaced by a message saying so, so that the copy cannot be saved twice; no retry is offered. A form whose record is gone is replaced the same way, with the way back to the catalog. Alternative: a notice naming the number. Rejected: staff usually need the record next, to write or check the number.

### Suggestions are a native `datalist`

The category and location inputs of `CatalogEditor` get a `list` with `valuesInUse` of the copies in `books` that are not retired. It filters while typing, works by keyboard, needs no styling or dependency, and leaves free text. Alternative: a Base UI combobox as in `BorrowerField`. Rejected: that one is made for choosing an entry, not for free text.

### The preset language follows the interface

`blankCatalog` takes the interface language, like `CopyLines`. The value is set when the form opens; switching the language while it is open keeps it, so that no input changes by itself. `languagePreset` stays true for a new medium without a source, so the lookup still treats the untouched preset as empty. The library's default for CSV and legacy data is unchanged.

### The ISBN row wraps

The ISBN label keeps at least the width of 13 digits, and the lookup button moves below it where both do not fit, as at 701 px.

## Risks / Trade-offs

- [A multi-volume work can carry one ISBN, so the notice names copies with other titles] → Each line shows the title; the notice only informs.
- [Stored ISBN text with additions such as two numbers is not matched] → Accepted; the field holds one ISBN.
- [A native suggestion list cannot be styled and its popup cannot be tested by script] → The test checks the options bound to the fields; the popup is checked by eye.
- [The source's cover is removed between filling and saving] → Not possible from one window: leaving the form drops it. The new copy would then have no cover.

## Migration Plan

No data migration. Rollback reverts the commits; records added by this change are ordinary records.
