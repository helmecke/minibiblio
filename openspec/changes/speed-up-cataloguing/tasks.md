# Tasks

Every task ends with `npm run build` and `npm test` passing and is committed on its own. Interface scripts need a current build and use test profiles. A test is changed only where the spec delta changes what it asserts.

`tests/cataloguing-ui.mjs` is one new Electron script that grows with groups 2 and 3.

## 1. Rules and library

- [x] 1.1 Add `isbnKey`, `copiesWithIsbn` (ordering with the existing `compareInventoryNumbers`), `copyDraft`, and `valuesInUse` to `src/cataloguing.ts`, and `coverFrom` to `CatalogInput`; verify with a new headless `tests/cataloguing.mjs`, added to `npm test` and the Windows CI job: ISBN-10 against ISBN-13, spaces and hyphens, a wrong check digit matching only itself, partial input matching nothing, order and chosen copy with and without retired ones, a copy draft without ID, inventory number, or cover, with status "available" and every other field, and suggestions that keep different spellings
- [x] 1.2 Let `saveCatalog` return the record ID and copy the cover named by `coverFrom` for a new record without `cover`; pass it through `electron/main.ts` with its check, `electron/preload.ts`, and `src/api.ts`; verify in `tests/library-rules.mjs` that a stored cover and a DNB reference are copied identically (the latter without a picture), that `cover: null` and a new cover take precedence, that editing ignores `coverFrom`, that changing the source's cover leaves the copy's, and that the returned ID names the saved record

## 2. Catalog form

- [x] 2.1 Preset a new medium's language from the interface language; verify in `tests/cataloguing-ui.mjs` that the add form holds "German" in the German and "English" in the English interface, that an untouched preset is replaced by a looked-up language and a typed one is not, and that `node tests/isbn-lookup-ui.mjs` passes
- [x] 2.2 Add `src/screens/KnownIsbn.tsx` to `IsbnField` for new media in the catalog form and for new copies in `CopyLines`, with its texts in both languages; verify in `tests/cataloguing-ui.mjs` title, number, and status of available, on-loan, and retired copies for differently written ISBNs, no notice for unknown or partial input or while editing, saving despite the notice without a question, the notice on an invoice and a donation line, each without a copy button, a long list that scrolls, and that no request is made
- [x] 2.3 Add the `datalist` suggestions to the category and location fields; verify in `tests/cataloguing-ui.mjs` the offered values, two spellings both offered, a value of retired copies only left out, and a new value saved and offered for the next medium; open the popup by hand in both themes with `npm run desktop:isolated`

## 3. Another copy

- [x] 3.1 Add `copyOf` to `CatalogEditor` and `src/main.tsx` and the button on the item page: filled form with its heading, copied cover, and the new record opened after saving; verify in `tests/cataloguing-ui.mjs` that a copy of a lent, purchased record and of a retired one has all details but a new number, status available, no history, origin, or retirement; that a changed status is saved; that a stored cover appears and can be removed or replaced; that a DNB cover is shown and stored as reference only; that cancel adds nothing, an untouched form raises no question on Ctrl+F and a changed one does; and that browser mode offers no button (`npm run test:browser`)
- [x] 3.2 Add the button to the notice; verify in `tests/cataloguing-ui.mjs` that with only the ISBN entered it fills the form at once from the last added copy that is not retired, that with other input it asks, that declining keeps the draft and accepting replaces it, that it asks while a chosen cover file is still being read and the picture appears after declining, that the form of another copy shows the notice without the button, that focus is on the title, and that a lookup still running does not change the new form

## 4. Guidance and overall check

- [x] 4.1 Describe the notice, another copy, suggestions, and the preset language in `DESKTOP.md`, and update affected statements in `PARITY_REVIEW.md`; verify each against the running application
- [x] 4.2 Add the notice and the form of another copy to `tests/screenshots-ui.mjs`; verify by eye in both themes at 1366 by 688 that nothing is clipped, and that `npm run test:theme` passes
- [x] 4.3 Run `npm run build`, `npm test`, `npm run test:browser`, `npm run test:behavior`, `node tests/cataloguing-ui.mjs`, `node tests/isbn-lookup-ui.mjs`, `node tests/covers-ui.mjs`, `node tests/acquisitions-ui.mjs`, `node tests/staff-catalog.mjs`, `node tests/workspace-ui.mjs`, and `openspec validate speed-up-cataloguing --strict`; verify that all pass

## 5. Review findings

- [x] 5.1 Say that a record is gone instead of an empty workspace, keep the view when a save ends after its form was left, and do not offer a saved copy again when the list cannot be reloaded; verify each in `tests/cataloguing-ui.mjs`, with a double click on Save, the list position after Back, and two new copies on one invoice
- [x] 5.2 Keep thirteen digits visible in the ISBN field; verify at every width in `tests/cataloguing-ui.mjs`
- [x] 5.3 Make the order test of `tests/cataloguing.mjs` independent of the year, and describe the preset language in `DESKTOP.md`

## Workflow follow-up

- Archive the change on its branch with the canonical spec synced, after review.
