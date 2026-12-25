# Design

## Context

Observed in the current code:

- Schema version 3. `migrate` refuses newer versions and takes a `.before-vN.bak` copy per step; only the v3 step can reuse a matching copy left by an interrupted upgrade.
- `Backups.validateSource` accepts only version 3 with exact column lists. `restoreFrom` empties a fixed table list and copies with `SELECT *`.
- `Library` is the only writer of library records, behind IPC handlers that validate input and pass only error codes to the renderer. `replaceLegacy` deletes tables in foreign-key order. `deleteCatalog` checks loans only. `saveCatalog` and `importCsv` (update mode) also write catalog items.
- `catalogStatuses` in `src/domain.ts` is shared by legacy validation and offered in full by `CatalogEditor`.
- The renderer is sandboxed, production assets come from `minibiblio://app/`, and navigation and new windows are denied.
- Browser mode has circulation only; management tools say they are desktop-only.

Behaviour is defined in `specs/`.

## Goals / Non-Goals

**Goals:** the smallest model that meets the specs; every rule enforced in one place in the main process and provable headlessly; no new runtime dependency.

**Non-Goals:** orders, supplier records, an audit log or history of corrections, database triggers, pruning of safety copies, acquisitions in browser mode, changes to the existing yearly statistics report.

## Decisions

### Schema version 4 adds tables only

No existing table or column changes.

| Table | Columns |
|---|---|
| `acq_invoices` | `id` PK, `supplier`, `invoice_date`, `shipping_cents`, `note`, `created_at`, `updated_at` |
| `acq_invoice_items` | `catalog_item_id` PK → catalog item, `invoice_id` → invoice, `price_cents` |
| `acq_donations` | `catalog_item_id` PK → catalog item, `donated_on`, `donor` |
| `acq_money` | `id` PK, `kind` (`opening`, `funding`, `donation`, `refund`), `entry_date`, `amount_cents`, `donor`, `note`, `created_at`, `updated_at`; unique index allows one `opening` |
| `acq_retirements` | `catalog_item_id` PK → catalog item, `retired_on`, `reason`, `note`, `created_at` |
| `acq_files` | `id` PK, `invoice_id` → invoice, `name`, `size`, `content` BLOB, `added_at` |
| `acq_closed_years` | `year` PK, `summary` (JSON text) |

Amounts are `INTEGER` cents with `CHECK` constraints. Dates are local calendar dates `YYYY-MM-DD`, so a record's year is its first four characters and no time zone can move it. Totals and balances are computed, never stored, except in the summary kept for a closed year.

Alternative: a stored invoice total. Rejected: it can disagree with the lines, and the specs define it as their sum.

Alternative: origin columns on the catalog table. Rejected: it changes the table that legacy validation, CSV import and `Records` share, and origin would need clearing in each of them. Copy origin is exclusive across `acq_invoice_items` and `acq_donations`; `Acquisitions` alone owns and enforces that rule.

### Retirement is a row, not a status

A copy is retired exactly while it has a row in `acq_retirements`. The status column is never touched, so undo deletes the row and everything is as before. "Lost" keeps meaning what it means today, `catalogStatuses` and the legacy format stay unchanged, and `CatalogEditor` gains no new choice. To keep undo faithful, status changes to a retired copy are rejected (`ERR_RETIRED`) and its edit form shows the retired label instead of the status choice; checkout refuses it. CSV update never writes status, so it needs no special case.

Alternative: a `retired` status. Rejected: it widens the legacy format, loses the previous status and would have to be excluded from the editor.

"On loan" for retirement means an open loan or the status `borrowed`, which includes legacy copies marked borrowed without a loan; staff change that status first.

### Rules live in the main process

A class `Acquisitions` (`electron/acquisitions.ts`) holds the rules of the new tables, next to `Library`, sharing its database and nestable `records.transaction`. New copies go through one `Library` method that reserves the catalog ID and adds the item, so numbering has one implementation. `Library` itself keeps the two rules on existing operations: deletion protection and refusing checkout or status change of retired copies.

A copy is eligible for a new invoice line or donation if it is not retired and has no origin. `saveInvoice` compares the submitted lines with the stored ones and applies this only to added copies; kept lines may hold retired copies.

One check accepts record dates from `1900-01-01` to today's local date (`ERR_DATE`). Like the year-closing rule it takes the current time as a parameter, so tests can fix it. Date inputs carry the same `min` and `max`.

One function `assertOpen(date)` guards closed years. Every writer calls it for the old and the new date of the record. The writers are: save and delete invoice; add and remove invoice file; add, change and remove donation; save and delete money entry; retire and undo; delete catalog item (through the protection rule). The opening balance is the exception: its date decides which records count, so adding, changing or deleting it can rewrite years it is not dated in. `saveMoney` and `deleteMoney` therefore reject any write to an `opening` entry while any year is closed (`ERR_OPENING_LOCKED`): stored summaries would keep their figures, but the running balance would no longer agree with them. Alternative: allow it when no closed year's figures would differ. Rejected: it means recomputing every closed year to permit a rare correction, and the answer is harder to explain to staff than "reopen first".

With that rule, no other write dated in an open year reaches a closed year: open years are all later than closed ones, so their records are in no closed balance; both the old and new date are checked; a copy has one origin, so a locked line or donation cannot be taken over; copies on an invoice or counted in a closed year cannot be deleted. What the summary of a closed year shows cannot change at all, because it is read from the stored copy.

`saveCatalog` and `importCsv` write no locked data. Restore and legacy import replace the whole library, including `acq_closed_years`, and are deliberately not blocked.

Alternative: SQLite triggers. Rejected: a second copy of each rule, with one writer in the application.

The renderer repeats no rule. It shows the `locked` flags the overview returns and disables controls; the main process still rejects.

### One row per closed year, holding its summary

Closing inserts `acq_closed_years(year, summary)` in one transaction, where `summary` is the year's summary data as JSON: balances, totals and the four lists with catalog IDs, titles, dates, amounts, and kind and reason codes. It is built from the same structure as an open year's summary, so it has no donor or note fields, and it holds codes rather than labels, so it renders in either language. Titles stay editable; a closed year is exported from the stored data.

The latest closed year is `MAX(year)`; it locks that year and all earlier ones, so no separate marker exists. The closable year is the one after it, or with nothing closed the earliest year of any invoice, money entry, donation or retirement, and must be earlier than the current local year. Reopening is allowed only for the latest row and deletes it, discarding its summary. Rows are therefore always consecutive, and no record can slip in before the first closed year. A year before the first row is locked and has no records; its summary is computed, and cannot change.

Alternative: a single `through_year` plus stored titles for counted copies. Rejected: two structures for one state, and a later change to the calculation could still alter a closed year. Alternative: store the PDF. Rejected: fixes the language and grows every backup.

### Balance and summary come from pure functions

`src/acquisitions.ts` holds amount parsing and formatting and the balance calculation over plain records, testable without a database. Amounts are parsed from text digit by digit (comma or point, at most two decimals, at most 10,000,000.00), never through floating-point multiplication. The renderer sends integer cents.

An invoice or money entry counts if there is no opening balance or its date is on or after the opening date. A year's opening balance is the opening entry's amount if it is dated in that year, otherwise the balance at the end of the previous year; its totals include counted records only, so that opening + incoming − invoices = closing. For a year before the opening date's year the structure says there is no balance and has no totals; its records are still listed.

### PDF with Electron's own printer

The main process builds escaped HTML from a summary structure that has no donor or note fields at all (the queries do not select them), taken from the stored row for a closed year. Every value is escaped, stored ones included. A hidden, sandboxed window with JavaScript disabled and no preload loads it from `minibiblio://app/summary.html`, served from memory with a `default-src 'none'; style-src 'unsafe-inline'` policy, then `webContents.printToPDF` produces an A4 file written where the save dialog says, unless that is the live library file. Printing on paper is done from that PDF.

Alternative: a PDF library. Rejected: a runtime dependency. Alternative: a `data:` URL. Rejected: size limit. Alternative: a temporary HTML file. Rejected: leaves data on disk.

The UI test reads the PDF's text with `pdfjs-dist` (development dependency). Chromium compresses text and encodes it as glyph IDs, so searching the raw bytes would pass falsely. The test asserts expected record text first, then the absence of donor names and notes.

### Files never come from or go to the renderer

The renderer names an invoice or file ID; dialogs, paths and bytes stay in the main process.

- Add: multi-select open dialog; each file is read with the existing bounded reader at 20 × 1024 × 1024 bytes; all are inserted in one transaction or none. The base name is stored.
- Open: only for the extensions `pdf png jpg jpeg gif webp bmp tif tiff`. The blob is written into a new random directory under an application temp folder, under a generated name with that allowed extension, and passed to `shell.openPath`; a non-empty result is an error (`ERR_FILE_OPEN`). The stored name never reaches the file system, so path separators, trailing dots, device names and alternate streams cannot matter. The application temp folder is `minibiblio-files-<hash of the profile path>` under the system temp directory, so each profile, including an isolated test run, clears only its own. It is cleared at start and quit, ignoring files still held by a viewer.
- Save: save dialog with a sanitized suggestion of the stored name. Nothing is launched.

Saving an attachment or a summary must not replace the library: both use the check `Backups` already applies to backup targets (same path, symlink or hard link), made callable for them, and report `ERR_SAVE_TARGET`.

SVG and HTML are not opened because they can run scripts.

### Lists never load file contents

`content` is selected only by open and save, by ID. All other queries name their columns and take `id`, `name`, `size`.

### Backup, restore, upgrade and legacy import

- Upgrade: share the v3 step's safety-copy check with the v4 step. The v4 step reuses `.before-v4.bak` if it matches the library; if it exists and does not match, for example after a rollback and further use, or after a partly written copy, it writes `.before-v4-<random id>.bak` and continues. No safety copy is overwritten or deleted. The v3 step still aborts on a mismatch. A `schema-v4-before-commit` test checkpoint precedes the version change.
- `validateSource` accepts version 3 (current column lists) or 4 (plus the `acq_` lists).
- `restoreFrom` empties all version 4 tables and fills those the source version has, with `acq_` rows ordered around their foreign keys. A version 3 source leaves them empty.
- `replaceLegacy` deletes the `acq_` tables first. The existing safety copy and confirmation stay; the confirmation text names the additional loss.
- Safety copies are whole-database copies, so each now contains all files. `VACUUM INTO` runs before anything changes, so a full disk aborts the operation with the library intact. Copies are still never deleted automatically; `DESKTOP.md` will say they grow and may be removed by the operator.

### IPC surface

One `acquisitions` object on the preload API, channels `acquisitions:*`, each validating argument shape, types, integer ranges and list lengths:

| Operation | Purpose |
|---|---|
| `overview()` | balance, totals, all records with `locked` and `counted` flags, file metadata, closable and reopenable year |
| `saveInvoice`, `deleteInvoice` | create or replace an invoice with its lines; a line names a copy or describes a new one |
| `addDonations`, `updateDonation`, `removeDonation` | donated media |
| `saveMoney`, `deleteMoney` | money entries including the opening balance |
| `retire`, `undoRetirement` | retirement |
| `closeYear`, `reopenYear` | closing |
| `addFiles`, `openFile`, `saveFile`, `deleteFile` | invoice files |
| `exportSummary(year, language)` | PDF |

`listBooks` additionally returns each copy's origin and retirement (with its `locked` flag), which drive the catalog record, the three media views, selection and the copy picker. The catalog calls `retire` and `undoRetirement` from the same `acquisitions` object and then reloads the list. `overview()` needs no retirement list; only the main process reads retirements for summaries and closing. A single overview call is enough at a small library's volume.

New error codes: `ERR_YEAR_CLOSED`, `ERR_YEAR_ORDER`, `ERR_ORIGIN`, `ERR_OPENING`, `ERR_OPENING_LOCKED`, `ERR_RETIRED`, `ERR_RETIRE_ON_LOAN`, `ERR_ACQUIRED`, `ERR_FILE_SIZE`, `ERR_FILE_TYPE`, `ERR_FILE_OPEN`, `ERR_SAVE_TARGET`, `ERR_FILE_READ`, `ERR_FILE_WRITE`, `ERR_DATE`, each with a German and English message and no row values.

### Screens

Acquisitions is one tool with sections for budget, invoices, donated media and year closing, including the summary export. Invoice and donation forms share one copy picker built on the existing media search. A new copy in a form takes title, author, type, ISBN and language; further details are edited on the catalog record. Files are attached on the saved invoice, which opens after saving. While a year is closed the opening balance controls are disabled with the reason.

Retiring belongs to the catalog, where staff see the copies. In the desktop application the list of all media gains a column of native checkboxes, labelled with title and catalog ID and disabled for copies on loan, and a bar with the number selected, the number of those not displayed, "Retire" and "Clear selection". The open record gets "Retire" next to "Edit" and "Delete". Both open one dialog, built like the checkout dialog (focus kept inside, Escape cancels, focus returns), which lists the copies and asks for date (today by default), reason and note. The status badge and availability text of a retired copy say it is retired, in place of its status; it never matches the availability filter. `CatalogEditor` reads copies through `listCatalog`, which has no retirement, so its caller passes a retired flag from the `listBooks` data. The record of a retired copy shows date, reason and note and offers "Undo retirement", disabled in a closed year.

The selection is a set of copy IDs in the renderer. Search and availability filter do not change it, so staff can look up one catalog ID after another; the hidden count and the dialog's list prevent retiring a copy unnoticed. Opening a record and returning keeps it. It is cleared on switching the media view or workspace and after retiring the selection, and drops copies that have since been lent, retired or deleted. Alternative: unselect what a search hides. Rejected: it makes collecting copies by search impossible. A "select all" control is not provided.

## Risks / Trade-offs

- [Large attachments make the library, every backup and every safety copy big and slow] → Per-file limit; documented; no automatic deletion of safety copies.
- [Opened files leave copies in the temp folder while a viewer holds them] → Cleared at the next start and quit.
- [A PDF or image viewer can have its own vulnerabilities] → Only common formats open directly; files are the ones staff attached.
- [A stored summary must stay readable by later versions, and a change of layout there applies to old years' PDFs] → The stored data is plain fields and codes; later versions only add to it and keep reading older rows. Content does not change.
- [Supplier names, titles and reasons are free text or catalog data and appear in the summary] → Only donor fields and notes are excluded, as specified.
- [A legacy library with a very old invoice makes staff close many years in turn] → Accepted; rare.
- [Repeated rollbacks accumulate version 3 safety copies] → They are small, without files, and may be removed by the operator.

## Migration Plan

Version 4 is applied at first start after the update, after `.before-v4.bak`. Rollback means installing the earlier version and putting that copy in place of the library; upgrading again then writes a further safety copy. Data entered since is lost, and version 4 backups cannot be restored by the earlier version.
