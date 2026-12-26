# Tasks

`speed-up-cataloguing` and `add-shelving-details` are merged into this branch; labels order with `compareInventoryNumbers` of `src/cataloguing.ts`, and the call number field names are taken from the code.

Every task ends with `npm run build` and `npm test` passing and is committed on its own. UI scripts need a current build, use disposable profiles with fictional data, and replace `shell.openPath` as `tests/acquisitions-ui.mjs` does.

## 1. Label rules

- [ ] 1.1 Add `electron/code128.ts` and a new headless script `tests/label-rules.mjs`, run by `npm test`; verify that there are 107 distinct patterns, each of 11 modules (stop: 13) with an even number of bar modules, that known symbol and checksum values from the Code 128 standard match, that decoding the widths of "123/2026" and of all printable ASCII returns the input, and that other characters are refused.
- [ ] 1.2 Add `src/labels.ts` with the four presets, `planLabels`, module widths, start positions and spine lines; verify in `tests/label-rules.mjs` the measurements of the design table (each sheet fits A4), number/year order across two years, the skip reasons, the character limits 8, 11, 17 and 18, spine lines for "Kri Lin", for 50 characters as one word, as 25 one-letter parts and as wide characters (no character lost, within the area), the two "too long" reasons for 12 and 19 characters, and page and position counts for 65, 66 and a start of 7.
- [ ] 1.3 Add `src/inventory-match.ts` and use it in `src/media-search.ts`; verify in `tests/media-search.mjs` the three result kinds of `matchInventoryNumber`, collisions in case and in padding, a padded scan against its unpadded twin, several folded matches in input order, the record-id fallback without `catalogId`, inventory before ISBN before the other matches, which keep their existing order including direct before additional-detail matches, a list filtered first so that a hidden exact match leaves a visible folded match first, and that `openLoans` keeps its due-date order.

## 2. PDF and bridge

- [ ] 2.1 Add `electron/label-html.ts`, the margin option of `printPdf`, the base name of `writeForOpening`, the serialised `printPdf`, the `labels:open` handler in `electron/main.ts` with its checks, and `preload.ts` and `src/api.ts`; verify in a new `tests/labels-ui.mjs` over the bridge that each of the four sheets yields A4 pages with no extra blank page, that the text positions read with `pdfjs-dist` lie inside the expected label rectangles for first, last and a later start position, that titles with `<` and `&` appear literally, that a loaned copy is included, that 501 copies are accepted, that a label request and a yearly summary export started together each produce their own document, and that malformed arguments (also empty or duplicate id lists), unknown or retired copies and a plan without labels are refused with a code and open nothing.
- [ ] 2.2 Render one page of each kind and sheet to PNG in `tests/labels-ui.mjs`, with outlines; verify by looking at every image that nothing crosses a label edge (also for call numbers of wide characters and of emoji), that the long title ends in an ellipsis, and that the bars are sharp.

## 3. Screens

- [ ] 3.1 Make every non-retired copy selectable and disable Retire with its hint while a chosen copy is on loan; change the assertion in `tests/acquisitions-ui.mjs` that a copy on loan cannot be selected; verify in `tests/labels-ui.mjs` by keyboard: a loaned copy is selected, Retire is disabled with the hint in both languages, unselecting it enables Retire, a selected copy that is then lent stays selected, with all catalog filters applied a hidden exact number leaves the visible folded match first, and the item page of a loaned copy still has Retire disabled. Run `node tests/acquisitions-ui.mjs` and `node tests/keyboard-ui.mjs`.
- [ ] 3.2 Add `src/LabelDialog.tsx`, the "Labels" button in the selection bar and on the item page, the texts and remembered choices; verify in `tests/labels-ui.mjs`: skipped copies are named by number and title for each reason, confirm is disabled without a printable label or with a start outside the sheet, row, column, count and sheets follow the input, the PDF opens as `labels.pdf` and the selection stays, a failing opener shows the message and keeps the settings, Escape changes nothing and returns focus, kind and sheet survive a restart while start and outlines do not, and there is no button for retired copies or for media opened from Loans. Add to `tests/browser.mjs` that browser mode offers no labels, and the dialog to `tests/screenshots-ui.mjs`; look at its images in light and dark, and run `npm run test:browser` and `node tests/workspace-ui.mjs`.

## 4. Documentation and acceptance

- [ ] 4.1 Add a "Labels" section to `DESKTOP.md`: the four sheets, printing at 100 % with a plain-paper outline test, copies that get no label, loan and retirement behaviour of the selection, scanner keyboard layout and the text-editor check for "/", Ctrl+F before the next scan, and `node tests/labels-ui.mjs`; verify each statement against the running application.
- [ ] 4.2 Run `npm run build`, `npm test`, `npm run test:browser`, `npm run test:behavior`, every Electron UI script touched here, and `openspec validate print-labels --strict`; report any that did not run.

## Workflow follow-up

- Manual hardware check, which no automated test replaces: print outlines on plain paper at 100 % and hold them against each owned label sheet; print barcode labels on the smallest sheet used; scan them with the library's scanner, set to the German keyboard layout, into a text editor and into the media search, for a number containing "/".
- Sync the spec deltas when archiving.
