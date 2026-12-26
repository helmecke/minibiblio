# Proposal

## Why

New media need a spine label and a barcode before they go on the shelf, and MiniBiblio cannot make either, so volunteers retype inventory numbers and call numbers into another program. The application already produces A4 PDFs offline and already holds everything a label shows.

## What Changes

- From the media list selection and from a copy's item page, staff make a PDF of labels on A4 label sheets. It opens in the computer's PDF viewer, where they print it.
- Two kinds: a spine label with the call number, and a barcode label with a Code 128 barcode of the inventory number, the number in plain text and the title.
- Four sheet presets taken from the manufacturer's die templates, a first free label for partly used sheets, optional label outlines for a test print, and remembered kind and sheet.
- A copy without a call number gets no spine label, and a number that cannot be drawn scannably on the chosen sheet gets no barcode label. The dialog names these copies before the PDF is made.
- The selection in the media list accepts every copy that is not retired, including copies on loan. Retiring is not offered while the selection holds a copy on loan.
- The user documentation says how to print without scaling and how to set up a keyboard-style scanner for inventory numbers containing "/".

## Capabilities

### New Capabilities

- `label-printing`: spine and barcode labels for selected copies or one copy, sheet presets, partly used sheets, and scanning a printed barcode into the search.

### Modified Capabilities

- `retirement`: copies on loan become selectable; they still cannot be retired.

## Impact

- Renderer: `src/main.tsx` (selection, selection bar, item page), a new label dialog, a new shared label module, `src/i18n.ts`, `src/api.ts`, `src/media-search.ts`, stylesheets.
- Desktop: `electron/main.ts`, `electron/preload.ts`, `electron/library.ts`, `electron/files.ts`, a new label page builder and Code 128 encoder.
- Tests: a headless label rules test, a new Electron UI script, `tests/acquisitions-ui.mjs` (a copy on loan was not selectable), `tests/media-search.mjs`, `tests/screenshots-ui.mjs`.
- `DESKTOP.md`.
- No new dependency, no database or library format change, no network request.

## Dependency

Implemented after `add-shelving-details`, which adds the call number ("Signatur") to copies. `edit-several-media` later relies on the selection of any non-retired copy introduced here.

## Out of Scope

Borrower cards, RFID, roll and label printers, a label designer or custom sheet sizes, printing directly from the application, scanner handling beyond the existing search, and labels in browser mode.
