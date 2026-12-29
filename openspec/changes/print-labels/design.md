# Design

## Context

See `proposal.md` for motivation and dependency. Current state:

- `electron/main.ts` has `printPdf(html)`: a hidden, sandboxed window without JavaScript loads `minibiblio://app/summary.html` from memory (CSP `default-src 'none'; style-src 'unsafe-inline'`) and calls `printToPDF` with A4 and `preferCSSPageSize`. `electron/summary-html.ts` builds the page and escapes every value.
- Invoice files are opened by `writeForOpening` (`electron/files.ts`), which writes a copy into a per-profile temporary folder, then `shell.openPath`. The folder is cleared at start and quit. `ERR_FILE_OPEN` reports a failure.
- `src/main.tsx` holds the selection. Since `edit-several-media` every copy that is not retired can be selected, also with "Select all shown", without a limit; only retiring is limited to 500 and refused while a chosen copy is on loan. The selection bar (`.selection-actions`: Select all shown, Edit, Retire, Clear selection) exists for the view of all media when `window.library` is present. Edit, Add another copy, Retire and Delete on the item page are offered only when `screen === "catalog"`.
- Inventory numbers are free text of up to 20 characters (`electron/records.ts`). The default format is `{number}/{year}`; a format such as `{number:5d}` pads with spaces (`src/domain.ts`).
- `src/media-search.ts` trims and lowercases the query, and puts inventory number and ISBN matches in one first tier, ignoring case. Inventory numbers are unique only byte for byte (`catalog_id TEXT NOT NULL UNIQUE`, `electron/migrations.ts`), so "A1", "a1" and " A1" can all exist. A book without `catalogId` (browser mode) is matched by its record id. `openLoans` in `src/loans.ts` sorts the search result again, by due date and title.
- `printPdf` hands its page to the hidden window through one variable, `summaryPage`, across `await`s.
- Copies have an optional call number of at most 50 characters (`call_number` in the records, `callNumber` in `Book`).

## Goals / Non-Goals

**Goals:** labels that line up and scan, from the existing PDF path, with one shared rule for which copy gets a label.

**Non-Goals:** scanning, a server or network access in the application, sheets of other makers until a library asks and their measurements are verified, custom sheet measurements, printer offset calibration, several copies of one label, both kinds in one PDF, a print preview in the application.

## Decisions

### One pure label module for dialog and main process

`src/labels.ts` holds the sheet presets, the module arithmetic, the spine line breaking, and `planLabels(copies, kind, sheet)`, which returns the printable labels in inventory number order (`compareInventoryNumbers` from `src/cataloguing.ts`, from `speed-up-cataloguing`: number/year by year then number, ahead of all other numbers in natural text order) and the skipped copies with a reason. The dialog uses it for counts and named copies; the main process runs it again on the stored records. The dialog counts from the records it was opened with; it is modal in the only window, so staff cannot change them meanwhile. The rules are testable without Electron.

The IPC operation `labels:open` takes `{ itemIds, kind, sheet, start, outlines }`; all label text comes from the database. `itemIds` must be a non-empty array of distinct ids, each checked like other ids. The handler refuses an unknown or retired copy (`ERR_NOT_FOUND`, `ERR_RETIRED`), an unknown kind or sheet, a start outside the sheet, and a plan without labels (`ERR_INPUT`). It does not apply the `MAX_COPIES` cap of the `list` helper: selecting, editing and labels have no limit, only retiring does. "Select all shown" makes selections of the whole collection easy, and labelling a whole collection once is a real use, so there is still no limit: the dialog states labels and sheets before the PDF is made, its lists of skipped copies scroll, and the button is disabled while the PDF is made.

### The PDF is opened, not saved through a dialog

The goal is paper. `writeForOpening` and `shell.openPath` put the PDF into the viewer in one step, and the viewer can save a copy. Alternative: a save dialog like the yearly summary. Rejected: two more steps and a file to clean up. `writeForOpening` gets an optional base name so the viewer shows `labels.pdf`, not `attachment.pdf`. The dialog shows its own message for `ERR_FILE_OPEN`, because the existing one tells staff to save a copy instead. A failed write of the copy is reported as `ERR_FILE_OPEN` too, for labels and invoice files alike: staff chose no place, so none can be chosen anew.

### Page layout

`electron/label-html.ts` builds one 210 × 297 mm block per page with `@page { size: A4; margin: 0 }` and the `escape` of `summary-html.ts`. Each page is one SVG in millimetre units, in which every label is a nested SVG that clips at its edges; HTML boxes would be snapped to screen pixels of 0.26 mm. Only the barcode label’s title is an HTML box, for its ellipsis, within the inset. Chromium rounds paper to 1/300 inch, so the A4 page measures 209.89 × 297.01 mm; positions from the top left are exact. `printPdf` gets an option to pass zero margins to `printToPDF`; the summary keeps its call. Fonts are those of Windows: Consolas Bold for call numbers, Segoe UI for the barcode label.

`printPdf` runs one job at a time: each call is chained onto the previous one, whether that succeeded or not. So labels and the yearly summary cannot serve each other's page. Alternative: a page per job under its own address. Rejected: more code for two buttons that one person presses.

Closing the main window ends the application, so the hidden print window cannot keep it running. Nothing is printed or written for a closed window, and the shutdown runs once. There is no timeout for a print that hangs.

### Sheet presets

Taken from the die templates (Stanzvorlagen) HERMA publishes at `https://www.herma.de/fileadmin/Buero-Zuhause/downloads/Stanzvorlagen/<number>_SV.pdf`, read on 2026-12-26. All in millimetres, A4 portrait.

| Sheet | Columns × rows | Label | Left | Top | Column gap | Row gap | Inset side / top |
|---|---|---|---|---|---|---|---|
| 4270 | 5 × 13 | 38.1 × 21.2 | 9.75 | 10.7 | 0 | 0 | 2 / 1.5 |
| 4272 | 4 × 11 | 48.26 × 25.4 | 8.48 | 8.8 | 0 | 0 | 2 / 1.5 |
| 4677 (die also 8632) | 3 × 7 | 63.5 × 38.1 | 7.21 | 15.15 | 2.54 | 0 | 3 / 2 |
| 4464 | 3 × 8 | 70 × 37.125 | 0 | 0 | 0 | 0 | 5 / 4 |

"Inset" is the free space kept inside each label for text. It is larger on 4464 because the sheet has no border and most printers leave about 4 mm unprinted. Sheets of other makers with the same label size can have other margins (Avery L7651 has a column gap that HERMA 4270 lacks), so each preset is named by HERMA's number. These four cover a small, a middle and two large formats. Alternative: entering margins by hand. Rejected: that is a label designer.

### Spine lines

The call number is split at whitespace, one part per line, centred, in Consolas, whose fixed advance (0.55 em) lets the size be computed without measuring in a browser. Characters outside Latin, Greek, Cyrillic and common punctuation come from a fallback font and are counted as 1.4 em. The size is the largest from 14 pt down to 7 pt at which all lines fit the inset area. If they do not fit at 7 pt, parts are joined onto lines greedily, and a part longer than a line is broken; if that still does not fit, lines are filled character by character. On 4270 a line holds at least 24 Consolas or 9 fallback characters at 7 pt and the label at least 6 lines, so 50 characters always fit. Without a call number there is no spine label: the application makes no classification up (as `add-shelving-details` states), and a blank or substitute label would waste sheet space.

### Code 128 in the application

`electron/code128.ts` encodes code set B (printable ASCII 32–126): start, one symbol per character, checksum, stop, returned as bar widths and drawn as SVG rectangles. It is a table of 107 patterns and a few lines, so no runtime dependency. Code set C would halve long digit runs, but default numbers are short; it can be added without a visible change. An inventory number with other characters (an umlaut from a custom format) is skipped and named.

A symbol of n characters is 11n + 35 modules, plus quiet zones of 10 modules each side: 11n + 55. The module width is (label width − 2 × bar inset) / (11n + 55), at most 0.5 mm; below 0.25 mm the copy does not fit. The quiet zones keep the bars clear of the edge, so the bar inset is only 1 mm, and 3 mm on 4464, whose outer labels reach the paper edge. The limits are 8 characters on 4270, 11 on 4272, 17 on 4677, and 18 on 4464. The dialog says to choose a wider label only if one of the sheets fits the number; 19 and 20 characters fit none. Title (one line, `text-overflow: ellipsis`) stands above, the number below, both within the inset; the bars take the remaining height, at most 15 mm.

### Scanning and the "/"

Two ways of scanning type a number at the cursor. A phone: a third-party scanner app sends each code over Wi-Fi to a companion program on the computer, which types it; both must be in the same network, and the app must read Code 128. A hardware scanner in keyboard mode sends key positions, by default those of a US keyboard. On a German Windows layout the US "/" arrives as "-", so "123/2026" becomes "123-2026" and finds nothing. The barcode keeps the exact inventory number; a hardware scanner is set to the German keyboard layout with the configuration barcode in its manual. A search with an ISBN was tried with a phone; a number with "/" was not. `DESKTOP.md` says how to check either way: scan a label into a text editor and compare it with the printed number. It names no particular app or scanner. The check with real hardware is manual, and MiniBiblio itself scans nothing and opens no connection.

Alternatives: encode a layout-proof substitute instead of "/" (no longer the inventory number, and "-" and "y" move too); let the search treat "-" as "/" (covers only this one character, and blurs exact matching). No Enter handling is added: Ctrl+F selects the search text, and the next scan replaces it.

### Finding a copy by its inventory number

A new pure module `src/inventory-match.ts`, usable by renderer and main process:

```ts
matchInventoryNumber<T extends { id: string; catalogId?: string }>(entry: string, copies: T[]):
  { kind: "none" } | { kind: "one"; copy: T } | { kind: "several"; copies: T[] }
```

It takes the raw entry and reads each copy's number as `catalogId ?? id`. An exact stored number wins; otherwise numbers are compared trimmed and case-insensitively, and `copies` keeps the input order. A blank entry matches nothing. `several` is ambiguous: none is chosen. `stocktaking` calls the same function.

The caller applies view, filters and eligibility first. `searchMedia` passes the untrimmed query and returns the inventory number matches first, then the ISBN matches, then the remaining matches. The remaining matches keep their existing ordering rules: a chosen sort order or "Not borrowed for" orders them its own way, and in ordinary catalog search at Standard and in the short pickers, direct matches still come before matches in additional details (`add-shelving-details`). Loans keep sorting the result by due date and need no change.

The barcode therefore holds the stored number verbatim. Trimming it would drop the only difference between "A1" and " A1", also for a number added after the label was printed. The text under the bars is trimmed. The price: space padding (`{number:5d}`) counts towards the width limit.

### Where labels are offered

"Labels" stands in `.selection-actions` before Retire and is disabled only with an empty selection; copies on loan get labels too. On the item page it stands with Edit and Retire, under the same condition (`screen === "catalog"`, not retired), so media opened from Loans or a person page offer no labels. The fourth button leaves the longest hints of the bar too little room just above the 1200 px breakpoint, so there (1201 to 1320 px) the text keeps room for a third line, as below 900 px; no button or row moves.

### Dialog and remembered choices

`src/LabelDialog.tsx` follows `RetireDialog.tsx`: Base UI dialog, `busy` and `error`, closing keeps the selection, Ctrl+F ignored while open. It closes after the PDF was opened, and not while it is being made, so that a failure is seen; after a failure the focus returns to its button. Kind and sheet per kind are kept in `localStorage`, like `theme`; unknown values are ignored. Start position and outlines are not remembered: a forgotten value would leave gaps or print boxes on labels.

### German and English labels

| Use | German | English |
|---|---|---|
| Button (bar, item page) | Etiketten | Labels |
| Dialog title | Etiketten drucken | Print labels |
| Kind field | Art | Kind |
| Kinds | Rückenschild; Barcode-Etikett | Spine label; Barcode label |
| Sheet field | Etikettenbogen | Label sheet |
| Start field | Erstes freies Etikett | First free label |
| Position hint | Reihe {row}, Spalte {column} | Row {row}, column {column} |
| Count | {count} Etiketten auf {pages} Blatt | {count} labels on {pages} sheets |
| Outlines | Etikettenränder mitdrucken (Testdruck) | Print label outlines (test print) |
| Print hint | Mit 100 % drucken („Tatsächliche Größe“), nicht an die Seite anpassen. Zuerst auf Normalpapier testen und gegen den Bogen halten. | Print at 100 % (“actual size”), not fitted to the page. Test on plain paper first and hold it against the sheet. |
| Skipped | Ohne Signatur, kein Rückenschild: | No call number, no spine label: |
| Skipped | Nummer zu lang für diesen Bogen, breiteres Etikett wählen: | Number too long for this sheet, choose a wider label: |
| Skipped | Nummer zu lang für alle angebotenen Bögen: | Number too long for every sheet: |
| Skipped | Nummer nicht als Barcode darstellbar: | Number cannot be shown as a barcode: |
| Confirm | PDF öffnen | Open PDF |
| Failure | Das PDF konnte nicht geöffnet werden. | The PDF could not be opened. |

Singular forms follow the existing `…One` / `…Many` keys.

## Risks / Trade-offs

- [Printer scaling or feed offset shifts labels] → Print hint, outline test print, insets. There is no offset setting; a printer that stays off by more than the inset cannot use the small sheets.
- [A hardware scanner left on a US layout finds nothing; a phone's companion program may type "/" differently] → Documented setup and text-editor check.
- [Barcodes at 0.25 mm on small labels read poorly on weak printers or with a phone camera] → The floor of 0.25 mm is the smallest X-dimension GS1 allows for GS1-128 in general distribution (https://www.gs1uk.org/knowledge-hub/barcodes/how-big-should-a-gs1-128-barcode-used-in-general-distribution-be); the quiet zones of 10 modules are those of Code 128 (ISO/IEC 15417); a phone needs about 2 image pixels per module (https://developers.google.com/ml-kit/vision/barcode-scanning/android), so a 1920 pixel wide picture may span 240 mm at 0.25 mm. HERMA 4270 near its limit of 8 characters has no reserve. Barcode labels default to 4677, where "123/2026" has 0.43 mm; the check with phone and label is by hand.
- [A rare character much wider than 1.4 em, or missing from Consolas in the ranges counted as 0.55 em, is clipped on a spine label] → Accepted; measuring text would need a script in the print window.
- [A wrong bar pattern in the table] → Tests check all 107 patterns against the structure of the standard; a scan by hand confirms print and reader.
- [The temporary PDF is removed when the application closes] → The viewer can save a copy; labels are made again in seconds.
