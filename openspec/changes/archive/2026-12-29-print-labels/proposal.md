# Proposal

## Why

New media need a spine label and a barcode before they go on the shelf, and MiniBiblio cannot make either, so volunteers retype inventory numbers and call numbers into another program. The application already produces A4 PDFs offline and already holds everything a label shows.

## What Changes

- From the media list selection and from a copy's item page, staff make a PDF of labels on A4 label sheets. It opens in the computer's PDF viewer, where they print it.
- Two kinds: a spine label with the call number, and a barcode label with a Code 128 barcode of the inventory number, the number in plain text and the title.
- Four sheet presets taken from the manufacturer's die templates, a first free label for partly used sheets, optional label outlines for a test print, and remembered kind and sheet.
- A copy without a call number gets no spine label, and a number that cannot be drawn scannably on the chosen sheet gets no barcode label. The dialog names these copies before the PDF is made.
- Media search tells apart inventory numbers that differ only in case or surrounding spaces, and ranks an inventory number match before an ISBN match among what view and filters show. Loans keep their order.
- The user documentation says how to print without scaling and how to scan into the search with a phone (a scanner app that sends to a program on the computer) or a hardware scanner, and how to check inventory numbers containing "/".

## Capabilities

### New Capabilities

- `label-printing`: spine and barcode labels for selected copies or one copy, sheet presets, partly used sheets, and scanning a printed barcode into the search.

### Modified Capabilities

- `workspace-presentation`: which copy an entered inventory number matches, and its rank before ISBN matches.

## Impact

- Renderer: `src/main.tsx` (selection bar, item page), a new label dialog, a new shared label module and inventory number matcher, `src/i18n.ts`, `src/api.ts`, `src/media-search.ts`, stylesheets.
- Desktop: `electron/main.ts`, `electron/preload.ts`, `electron/library.ts`, `electron/files.ts`, a new label page builder and Code 128 encoder.
- Tests: a headless label rules test, a new Electron UI script, `tests/media-search.mjs`, `tests/screenshots-ui.mjs`.
- `DESKTOP.md`.
- No new dependency, no database or library format change, no network request.

## Dependency

Implemented after `speed-up-cataloguing`, which adds the inventory number order that labels follow, and `add-shelving-details`, which adds the call number ("Signatur") to copies. `edit-several-media` is implemented before this change after all: it made every copy that is not retired selectable, which this change only uses. `stocktaking` relies on the rule for finding a copy by its inventory number.

## Out of Scope

Borrower cards, RFID, roll and label printers, a label designer or custom sheet sizes, printing directly from the application, scanner handling beyond the existing search, and labels in browser mode.
