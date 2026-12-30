# minibiblio desktop development preview

This is the **Windows-first development preview, not a production release**.
The legacy Next.js + FastAPI source and runtime tooling are retired from this
checkout; Git history preserves them as history, not current setup instructions.
Retirement does not authorize changing an existing installation or its data.
Do not enter real patron or catalog data
during testing. A fresh normal preview starts with an empty library; isolated
test profiles seed fictional books, patrons and loans. A selective legacy export/import path, catalog and patron
management, CSV preview, reports and settings are available for evaluation.
The selective exporter and its sensitive-data precautions are documented in
`legacy-export/README.md`. That independent Python tool reads an authorized
offline PostgreSQL copy without the retired API or migration runner. Desktop
development and normal operation need no Python, PostgreSQL, Docker, or web API.

The Electron main process owns SQLite (`node:sqlite` bundled with Electron).
The renderer is sandboxed and uses a narrow typed preload interface; production
assets use a local custom protocol rather than an HTTP listener. One Electron
instance holds the profile lock, writes use SQLite transactions, active loans
have a unique index, and foreign keys are enforced. The schema uses
`PRAGMA user_version`; before schema upgrades it creates versioned local
backups and refuses to overwrite one. Settings offer a selected-path SQLite
backup and a restore that checks schema version, integrity, foreign keys and the
contents of the four shelving details, and refuses a damaged file or one that is
no database as an invalid backup. Only then does it make a safety copy before a
transactional replacement. Restore currently
accepts this preview's own database schema only. Before an import it creates a uniquely
named local backup, then replaces catalog, patrons, loans and settings in one
transaction. The selected export is previewed and validated in the main
process before confirmation. This is not a complete recovery strategy.

MiniBiblio uses `%APPDATA%\MiniBiblio\MiniBiblio.sqlite` for the current
Windows account. This is separate from the old Preview profile at
`%APPDATA%\minibiblio-circulation-preview\fictional-library.sqlite`.
A fresh normal profile is empty. Preview data is not automatically moved;
restore a verified SQLite backup through Settings when appropriate.
Tests create uniquely named `minibiblio-test-*` folders under the OS temp
directory; the app accepts `MINIBIBLIO_TEST_DIR` only within such a folder.
Those test folders are left in place for inspection. Never point tests at a
real library or backup.

## Interface

The application starts in the catalog with the search field focused. Ctrl+F
returns there from any screen and asks first if an open form holds changed
input. The tools under Management open directly from the sidebar. Language and
light or dark theme are kept per Windows account in the application profile;
backups and legacy imports do not carry them. A new profile starts in German
with the light theme. Both typefaces ship with the application, with their
licences in `licenses/` inside it.

## Lending and returning

Loans, between Catalog and Patrons in the sidebar, lists every open loan by due
date, overdue ones first, with Extend and Return in each row. Catalog has views
for all media and retired media only.

A return takes effect at once, without a confirmation. A notice then offers
Undo until it is dismissed or another return replaces it, and the item page
keeps offering "Undo return". Undo restores the same loan with its due date and
notes. It is refused once the medium has been lent again, retired or marked
otherwise, the loan has changed, or the borrower's status differs. Returns can
be undone only while the application stays open and not after a restore or
legacy import. A return note is typed on the item page before returning.

Selecting a name in Patrons opens that person's page with their details, current
loans and past loans. From there staff lend several media at once, with one loan
period and note: if one of them cannot be lent, none are, and the page names it.
The borrower of a single medium is chosen by typing a name or membership number;
nobody is preselected.

Browser mode has Loans and returns, but no person page and no lending of several
media. `node tests/loans-ui.mjs` checks all of this in the desktop application.

## Catalog as CSV

"CSV files" under Management holds export and import.

**Export** writes the whole catalog, one row per copy in the order of the
inventory numbers, whatever the media list is searching or filtering. Retired
copies are included only if "Include retired copies" is ticked; they then carry
their retirement date and reason. The suggested name is
`minibiblio-catalog-YYYY-MM-DD.csv`, in German `minibiblio-katalog-…`. The file
is UTF-8 with a byte order mark, separated by semicolons with every cell quoted,
for German Excel. Its columns are inventory number, title, author, publisher,
year, ISBN, category, media type, language, location, call number, recommended
age, series, volume, description and status, in the language of the application.
No borrower, donor, supplier, price, loan, cover or note record is read for it;
text typed into a catalog field is exported as it is. The library file and its
journal files are refused as destination, and a file that cannot be written is
reported. An export replaces an earlier file only once it is complete; the same
holds for saved invoice files and the yearly PDF. The new file takes the
permissions of its folder, not those set on the replaced file alone, as backups
always have. If the application is killed while saving, a `.minibiblio-*.tmp`
file can stay in that folder; delete it. An export larger
than 16 MB is saved, with a warning that it cannot be imported again.

Text with a digit before its first letter or beginning with `=`, `+`, `-` or `@`,
a month name followed by a number ("November 1918") and the words WAHR, FALSCH,
TRUE and FALSE are written with a tab in front. This is meant to make a
spreadsheet show them as text instead of computing them or turning them into
dates, numbers or truth values. Checked by hand on 2026-12-28 (Excel version not
recorded): German Excel shows the values of a check file unchanged when it is
opened by double-click. Not checked: editing or saving in Excel, other versions of
Excel and other spreadsheet programs. Other programs see that tab. The last,
empty column `MiniBiblio-CSV 1` names the format.

**Import** takes exactly what was previewed, even if the file has changed since.
It reads these columns under their German and English names, and the
earlier names `inventarnr`, `catalog_id`, `inventory_number` and `genres`. A file
with the format column is read exactly: an unedited export brings back every
value, also spaces at its start or end. The column does not prove that a file is
unedited, and saving it again in a spreadsheet may drop the tabs or rewrite
values. Any other file is trimmed, and the ISBN "keine" means none.

- A year, media type or age that cannot be read gives a warning, and the row is
  imported without it. Text longer than the catalog allows is an error for that
  row only.
- "Update" for duplicates lists the details the file can overwrite. Empty or
  blank cells, missing columns and unreadable values change nothing.
- Rows with a retirement date are skipped; their number is shown before the
  import. "Import retired copies as available" includes them, anew for every
  file: new copies are available, and a copy that is retired stays retired.
- Status, retirement, loans and covers do not come back. Use backup and restore
  to keep a whole library.

`npm run test:rules` checks the format and the round trip,
`node tests/parity-ui.mjs` the screen. No automated test opens Excel.

## Media not borrowed for a while

For the yearly review of the collection, "Not borrowed for" in the list of all
media shows the copies that were neither added nor lent within 1, 2, 3 (the
preset) or 5 years, with the date of the last loan and the date added, longest
unused first. A loan counts by the day it began. Retired copies and copies on
loan are never listed. Staff select and retire from the list as usual; nothing
is retired automatically. Browser mode has no such filter.

The limits follow from what the application can know:

- "Added" is when the catalog record was created, not a purchase or donation
  date. Loans from before MiniBiblio are unknown unless a legacy import brought
  them.
- A library that filled its catalog by CSV import gets an empty list until the
  chosen period has passed since the import.
- A legacy import keeps the creation date of the old system, which is when the
  record was entered there.
- Deleting a record and entering the copy again starts the period anew.

`node tests/collection-review-ui.mjs` checks this in the desktop application.

## Finding and ordering media

Every copy can have a call number, a recommended minimum age (0 to 99 years), a
series and a volume. All four are optional, entered in the catalog form and shown
on the item page only where filled. The form suggests the call numbers and series
that media in the current collection already have; nothing is generated from a
classification. "Add another copy" takes all four over. New copies on invoices
and donations have no such fields; enter them on the record afterwards. CSV
files carry all four, and an import leaves them as they are where a file gives no
value.

The catalog search also finds a copy by its call number and series, not by age or
volume, and by category, location and publisher. The
copy whose inventory number was entered comes first: the number stored exactly
like that, or else every number that differs only in case or surrounding spaces.
Copies with the entered ISBN follow; in the standard order, matches by title,
author, number, ISBN or borrower then come before those that need one of the
other details. This also holds where media are picked for a person or an
invoice. Loans keeps its order by due date.

"Filters" opens filters for category, location, language, media type and
"Suitable for age"; they combine with each other, with "Only available media" and
with "Not borrowed for". Different capitals and surrounding spaces count as one
value. "Suitable for age" lists media recommended from that age or younger.
**Media without a recommended age are hidden while it is set**, so that no
unclassified title is offered to a child, and the list says how many are hidden
only for that reason. "Clear filters" turns every filter off and keeps the search
and the order.

"Sort by" orders by title, author (by the last word of the name, or as written
if it has a comma), inventory number (number/year by year, then number, before
other forms), call number, year, or series with volume. Media without the value
come last. "Standard" is the order in which media were added or, with "Not
borrowed for", longest unused first. Choosing Catalog in the sidebar resets
filters and order; going back from a record keeps them. Browser mode has neither.
`node tests/catalog-list-ui.mjs` checks this in the desktop application,
`npm run test:catalog-list` its rules and `npm run test:media-search` the search.

## Editing several media

Every copy in the list of all media that is not retired can be selected, also one
on loan. "Select all shown" adds every copy that search and filters leave on the
screen to the selection; copies already selected stay, shown or not.

"Edit" sets the category, location, recommended age, series or media type of all
selected copies to one value per field. Each field starts as "Leave unchanged".
Removing a value takes the choice "Clear", which the media type does not have;
an empty box never clears. Values that media in the collection already have are
suggested for category, location and series, and the spine colour follows the
category. Nothing else of a copy changes: not its status, loan or due date,
inventory number, title, ISBN, volume, origin or cover.

Before anything is saved, a review says how many of the selected copies change,
how many of those are not displayed, and which values are replaced, each with its
number. **It cannot be undone**; only a backup made before still holds the old
values, and restoring it also drops everything else entered since. All copies are
changed or none: if a selected copy was changed in one of the chosen fields, deleted or
retired since the review, nothing is saved and the review shows the present
values. Until then a review stays as it was read, also when the list behind it
is loaded anew. If the present values cannot be loaded after such a refusal, it
cannot be confirmed; "Back" and "Continue" try again.

Retiring takes at most 500 copies at once and none on loan. While the selection
holds more, or a copy on loan, "Retire" is disabled and the bar says why;
selecting and editing have no limit. Browser mode has neither selection nor
editing of several media. `node tests/edit-several-ui.mjs` checks all this in the
desktop application and prints the times for 5,000 copies, and
`npm run test:rules` checks the rule of the library.

## Labels

"Labels" makes a PDF of labels for the selected copies, from the bar of the list
of all media, or for one copy, from its page in Catalog. It opens as
`labels.pdf` in the computer's PDF viewer; print it from there, or save a copy,
since the file is temporary. Making labels changes nothing and keeps the
selection. Copies on loan get labels like any other, retired copies none. There
is no limit on the number of labels. Browser mode offers none.

One PDF holds one kind:

- **Spine label:** the call number and nothing else, one part per line, in type as
  large as fits. A long call number shares and breaks lines, and none of it is left
  out; only a rare, unusually wide character may be cut off at the edge.
- **Barcode label:** the inventory number as a Code 128 barcode and as text, and
  the title, shortened with "…" if it needs more than one line.

The labels follow the inventory numbers: number/year by year, then number, before
all other forms. The sheets are A4 label sheets of HERMA; a sheet of another maker
with the same label size can have other margins.

| Sheet | Label | Per sheet | Longest barcode number |
| --- | --- | --- | --- |
| HERMA 4270 | 38.1 × 21.2 mm | 65 | 8 characters |
| HERMA 4272 | 48.3 × 25.4 mm | 44 | 11 characters |
| HERMA 4677 | 63.5 × 38.1 mm | 21 | 17 characters |
| HERMA 4464 | 70 × 37 mm | 24 | 18 characters |

The dialog names every copy that gets no label before the PDF is made: without a
call number for a spine label; for a barcode label if the number is too long for
the sheet, too long for every sheet (19 or 20 characters), or holds characters
such as umlauts that the barcode cannot carry. Spaces padding a number count
towards its length.

For a partly used sheet, enter the position of the first free label, counted row
by row from the top left; the dialog shows its row and column. MiniBiblio
remembers the kind and, for each kind, the sheet of the last PDF, but not the
position or the outlines.

**Print at 100 % ("actual size"), never "fit to page".** Before using a label
sheet, turn on "Print label outlines", print on plain paper and hold the page
against the sheet in front of a window. MiniBiblio cannot correct a printer that
feeds the paper off-centre. Many printers leave about 4 mm at the edges blank,
which the labels of HERMA 4464 reach.

### Scanning a barcode label

MiniBiblio does not scan and opens no connection for it: a scanner types the
number where the cursor is, and the catalog search then lists that copy first, if
the view and filters show it. Press Ctrl+F before a scan; it goes to the search
and selects what is there, so that the next scan replaces it.

- **Phone:** a scanner app on the phone sends each code to a companion program on
  the computer, which types it. Phone and computer must be in the same Wi-Fi, and
  the app must read Code 128, not only the ISBN barcodes of books.
- **Hardware scanner** that works as a keyboard: set it to the keyboard layout of
  the computer, usually German, with the configuration barcode in its manual.

**Check once before labelling the collection:** scan a label into a text editor
and compare it with the printed number, using a number with "/" such as
"1/2026". A scanner that sends US key positions to a German keyboard layout types
"-" instead of "/", and the search then finds nothing. With small labels, check
too that your phone or scanner reads them at all; a wider label gives wider bars.

`node tests/labels-ui.mjs` checks the dialog and the generated PDF in the
desktop application and prints the time for 501 labels; `npm run test:labels`
checks the rules. Printing, the fit on a label sheet and scanning are checked by
hand.

## Stocktake

"Stocktake" under Management checks which copies are really on the shelves. Only
one stocktake can run at a time. It survives a restart, and lending, returning
and editing go on as usual while it runs.

**Start.** Choose the whole collection, one location or one category. The copies
of that part which are neither retired nor lost at this moment are expected.
Copies added later, and copies moved into that location or category later, are
not; renaming the location or category does not empty a running stocktake.

**What counts as seen.** An expected copy is seen when its inventory number was
entered, or when it was lent or returned since the start, because somebody had
it in hand then. Every other expected copy is "On loan" if the records say so,
and "Not yet seen" otherwise. Retired copies leave the counts.

**Scanning.** Keep the MiniBiblio window in front and the "Scan" view open. Every
entry gets one outcome: seen, already seen, unknown number, a number that
matches several copies, or a copy that the records show as retired, lost, on
loan or not part of this stocktake. MiniBiblio plays no sounds. The problems of
copies that were entered stay under "Warnings" until they are resolved, so
nobody has to watch the screen; a copy outside the stocktake stays listed until
it ends. The stocktake only hints: it never returns a loan or changes a status;
do that in Loans or in the item's edit form.

**Unknown and ambiguous numbers** record no copy but stay under "Warnings", once
per text and exactly as typed, until the stocktake ends or somebody presses
"Remove". Each says what it means now: still unknown, matching several copies, or
matching one, because it was catalogued or a number was corrected meanwhile. Then
scan that copy again; it does not count as seen by itself. "Remove" asks nothing
and changes no copy. Entries over
200 characters are kept shortened, ending in "…". "Finish" says how many are
still open; the finished stocktake does not keep them.

Typed input reaches the scan field after a click elsewhere in the window too.
It does not while a question is open, in another view, or in another program;
a code scanned then is not recorded, so scan it again. Ctrl+F goes to the
catalog search, so codes scanned afterwards are searched for and not recorded.
If an entry could not be recorded, it stays in the list as "Not recorded" until
the stocktake screen is left, even after later entries succeed.

**Keyboard.** While a stocktake runs, Enter and Space press no button and tick
no box anywhere in the window, so that no scanned code can, not even with a Tab
in it. To operate a control by keyboard, reach it with Tab and press
**Alt+Enter**. The screen says so. A sorting list is changed with the arrow keys
as usual. The one exception is the button that declines one of the stocktake's
own two questions, cancelling and finishing: plain Enter presses it too. It does
not on the "discard input?" question that Ctrl+F asks while copies are ticked in
"Finish": there Escape keeps the input, and Alt+Enter presses the focused button.

**Questions.** Cancelling and finishing ask first, in buttons that name the step.
The declining button has the focus; Enter and Escape decline, and Space does
nothing, as a code can contain one. A scanner cannot confirm: click the other
button, or Tab to it and press Alt+Enter.

**With a phone or scanner**, as a precaution, keep the computer awake with its
display on and MiniBiblio in front while you scan, and try one scan first. In a
test, Chromium once treated the window as hidden, and key presses then did not
arrive.

**The scanner must send Enter** after each code; set it in the companion program
or the scanner (see [Scanning a barcode label](#scanning-a-barcode-label), also
for the keyboard layout). Check once before starting: scan one label into a text
editor. The number must match the printed one, and the cursor must end up on the
next line. In MiniBiblio, a number that stays in the field means that no Enter
was sent.

**Finish.** "Finish" lists the copies not yet seen, none of them chosen. Only
the chosen ones are marked as lost, after a question that names their number,
all of them or none. "Cancel stocktake" discards everything entered. A finished
stocktake keeps its counts and the list of the copies missing at its end
(inventory number, title, author, location and call number, no borrowers), also
when those copies are later edited or deleted.

Stocktakes are part of the library and its backups. A backup whose stocktake
data is damaged is refused before anything is replaced. `npm run test:stocktake`
checks the rules, and `node tests/stocktake-ui.mjs` the screen in the desktop
application after a build. A real phone or hardware scanner is checked by hand.

With 5,000 expected copies, after 30 finished stocktakes of 3,000 missing copies
each, on the development computer, from the key or click
until the screen is painted (`node tests/stocktake-speed.mjs` after a build
measures again and fails above 200 ms for a scan or 1 s for a view):

| Step | Time |
| --- | --- |
| Outcome of a scan with 500 kept entries, slowest of 30 | under 0.15 s |
| Removing one of the 500 kept entries | under 0.15 s |
| Start a stocktake; open Stocktake while one runs | under 0.3 s |
| "Not yet seen" or the finishing view with 4,470 copies | under 0.8 s |
| "On loan" with 300 copies, the result with 1,940 missing copies | under 0.5 s |

## Adding media

The catalog form and the new copies of invoices and donations name the copies
the library already has with an entered ISBN, with inventory number, title and
status, retired ones included. Spaces and hyphens do not matter, and an ISBN-10
equals its ISBN-13. The notice informs only: it needs no lookup or internet
connection and never prevents saving. Editing an existing medium shows none.

"Add another copy", on the item page in Catalog and in that notice in the
catalog form, opens the add form filled from a record: the bibliographic
details, category, location, call number, recommended age, series, volume and
cover. The new copy gets its own inventory
number and no loans, origin or retirement; its status is preset to available.
Nothing is stored before saving, and saving opens the new copy's page. The
notice takes the copy last added to this library that is not retired, or else
the retired one last added, and asks before it replaces anything entered besides
the ISBN. Invoice and donation forms, and a form already filled from a record,
offer no such button. A cover of the DNB is taken over as its reference only.

The category and location fields of the catalog form suggest the values that
media in the current collection already have, as written; any other text can be
typed. A blank add form starts with the language of the interface, which a
lookup may replace as long as nobody has changed it; another copy starts with the
language of its source.

If the record is gone when its form opens, the form says so and leads back to the
catalog. Leaving the form while it saves does not stop the save, and the view
stays where staff went. If another copy was saved but the list cannot be
reloaded, the form says so and cannot save it again.

Browser mode has no catalog form and so none of this.
`node tests/cataloguing-ui.mjs` checks it in the desktop application, and
`npm run test:cataloguing` its rules.

## Acquisitions

The desktop application records invoices with their files, donated media, money
entries with one dated opening balance, and retired copies. The Acquisitions
tool under Management holds the budget, invoices, donated media, year closing
and the yearly summary as PDF; copies are retired from the catalog. Browser mode
has none of this. Closing a finished year locks its records and those of all
earlier years and keeps the year's summary; only the latest closed year can be
reopened. The summary names no donor and contains no notes or attached files.

Money amounts are stored as integer cents. The rules live in
`electron/acquisitions.ts`, the amount and balance calculation in
`src/acquisitions.ts`. Check them with `npm run test:acquisitions` (headless,
part of `npm test`) and `npm run test:acquisitions-ui` (Electron, isolated
profile, manual).

### Upgrade and rollback

This version uses library format 7 (the schema version), which only adds the
three tables for stocktakes to format 6. Records are not changed. At first start it
copies a format 6 library to `MiniBiblio.sqlite.before-v7.bak` beside it and
then upgrades. If that file already exists and no longer matches the library, a
second copy named `.before-v7-<id>.bak` is written; no copy is overwritten. A
library of an earlier format is upgraded step by step and also gets a copy before
each step, named by the same rules: `.before-v6.bak` holds format 5,
`.before-v5.bak` format 4, and so on.

A build made for an earlier format cannot open a format 7 library or restore a
format 7 backup. The application version alone does not tell the format: builds
numbered 0.4.0 exist for format 4 and for format 5. Go by what the build knows:

| The earlier build | Newest format it opens | Take the copy |
| --- | --- | --- |
| has shelving details, but no stocktake | 6 | `.before-v7` |
| has covers, but no shelving details | 5 | `.before-v6` |
| has Acquisitions, but no covers | 4 | `.before-v5` |
| has no Acquisitions | 3 | `.before-v4` |

To go back:

1. Quit the application.
2. Keep a copy of the current `MiniBiblio.sqlite` elsewhere.
3. Take the copy that the table names. If there are several of that name, with
   and without `<id>`, it is the one with the newest "Date modified": after an
   earlier rollback and a second upgrade it has `<id>` in its name, and the one
   without is the older state. The exception: if you restored the copy without
   `<id>` and upgraded again without entering anything, that upgrade reused it
   and wrote no new copy.
4. Install the earlier build and put a copy of that file in place of
   `MiniBiblio.sqlite`.

Everything entered after that upgrade is lost. This version restores version 3,
4, 5, 6 and 7 backups. Restoring a backup of a version before 7 leaves no
stocktake, running or finished. A backup of version 5 or earlier also leaves
every copy without shelving details, a version 4 backup also leaves every medium
without a cover, and a version 3 backup also leaves the acquisitions records
empty. A legacy import removes all acquisitions records, invoice files,
retirements, closed years, covers and stocktakes, after its safety copy, and
leaves the shelving details empty.

### Attached files

Files attached to invoices are stored inside the library. They make the
library, every backup and every automatic safety copy larger by their size.
Safety copies are never deleted automatically; the operator may remove old ones.
To show an attachment, the app writes a copy into its own
`minibiblio-files-*` folder under the system temp directory and clears that
folder at start and quit.

## ISBN lookup and covers

The catalog form and the new copies of invoices and donations look up one medium
by its ISBN, in the German National Library (DNB) and Open Library. Empty title,
author, publisher, year and language fields are filled; where a field already
holds something else, the found value is offered beside it. Genre, description
and location are never filled. Nothing is stored before the form is saved.
Browser mode has no lookup.

### Internet access

The application goes online only for a lookup that staff start, and to display
covers of the DNB. Requests carry the ISBN, or the address a service gave for
it, and the computer's internet address, as any web request does. No account or
key is needed. All requests leave from the main process through one session
without cache or cookies, which reaches only these hosts over HTTPS, also after
a redirect; a redirect also cannot lead from Open Library to the DNB or back. A
firewall has to permit:

- `services.dnb.de` (details) and `portal.dnb.de` (covers)
- `openlibrary.org` (details) and `covers.openlibrary.org` (covers)
- `archive.org` and its subdomains, which deliver Open Library's covers

Without a connection the lookup says that the catalogues cannot be reached, and
everything else keeps working.

### Covers

A medium's cover comes from a lookup or from a JPEG, PNG or WebP file of up to
20 MB that staff choose in the catalog form. Open Library's covers and own files
are turned upright, reduced to at most 600 px on the longer side and stored in
the library as JPEG, without information the file carried, such as a location.
They are part of every backup and safety copy.

A cover of the DNB is used only when Open Library has none. The library keeps
just the ISBN it belongs to; the picture is loaded from the internet for display
and held in memory until the application closes, never written to a file. At
most 200 are held. For display, at most four are loaded at once, and after a
refusal or a network failure no further one is loaded during five minutes; the
coloured spine is shown instead. Neither applies to a lookup that staff start: it
asks the DNB for a cover also during that pause.

Covers belong to their publishers. They are shown within this application and
included in its backups; do not publish or pass them on. The DNB refers
questions about reusing its covers to VLB, and the terms and request limits of
its cover address are not established.

### Size and speed

Measured on 2026-12-25 on the development computer with 1,000 media, each with
a stored cover of 80 KB on average (400 by 600 px, synthetic, on the heavy side
for a printed cover):

| 1,000 media | Without covers | With covers |
| --- | --- | --- |
| Library file, and each backup | 0.4 MB | 79 MB |
| Start of the application to the media list | 0.89 s | 0.96 s |
| Until the pictures in view are shown | | 1.08 s |
| Reload to the media list | 0.52 s | 0.58 s |

Times are medians of seven runs. Safety copies are never deleted automatically,
so each of them grows by the size of the covers.

### Testing the lookup

The automated tests never contact the real services. In a test profile, and only
there, `MINIBIBLIO_TEST_LOOKUP` names a folder of recorded answers that takes the
place of the network, such as `tests/fixtures/lookup`; its `index.json` maps each
address to a file, a status, a redirect, a delay or a failure. A test profile
without it refuses all outgoing requests. Each request that reaches the
recorded answers is noted in `lookup-requests.log` in the test profile. The
value `network` is reserved: it lets a test profile reach the real services,
through the same restricted session and host filter as a normal profile.

```powershell
npm run test:isbn
npm run build
node tests/isbn-lookup-network.mjs
node tests/isbn-lookup-connections.mjs
node tests/isbn-lookup-ui.mjs
node tests/cover-picture-ui.mjs
node tests/covers-ui.mjs
```

`test:isbn` is headless and part of `npm test` and Windows CI. The others run
Electron and need a current build (the connection test bundles its own): the
network restrictions, the connections over a local server, the catalog form,
the re-encoding of pictures, and the display and storage of covers. New copies
on invoices and donations are covered by `npm run test:acquisitions-ui`.

Checking against the real services is a manual step with a few public ISBNs.
`npm run desktop:isolated` does it in a disposable profile: it sets
`MINIBIBLIO_TEST_LOOKUP=network` unless the variable is already set.

## Windows development

From the repository root in PowerShell, with Node.js 24+ and npm installed:

```powershell
npm ci
npm run build
npm run desktop
```

`npm run desktop` opens the normal profile. For a session with fictional seed
data, run `npm run desktop:isolated`: it creates a new `minibiblio-test-*`
directory under the system temporary directory, prints its path and leaves the
normal profile alone. An ISBN lookup there contacts the real catalog services.

Root `npm test` runs headless checks only (database initialization,
legacy-import validation, signing mode, review regressions, library and
acquisition rules, the ISBN lookup, the cataloguing rules, the media search and
list rules, the label and stocktake rules, theme colours and contrast); it does
not replace the
Electron, browser, packaging, or clean-VM acceptance checks below.

For browser UI work (synthetic in-memory data, reset on reload):

```powershell
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. In a second terminal:

```powershell
npm run test:browser
npm run test:desktop
npm run test:initialization
npm run test:acquisitions-ui
npm run test:branding
node tests/profile-isolation.mjs
node tests/parity-ui.mjs
node tests/legacy-validation.mjs
node tests/validation-ui.mjs
node tests/keyboard-ui.mjs
node tests/stocktake-ui.mjs
node tests/backup-restore-ui.mjs
node tests/crash-recovery.mjs
node tests/workspace-ui.mjs
node tests/loans-ui.mjs
node tests/collection-review-ui.mjs
node tests/screenshots-ui.mjs
node tests/isbn-lookup-ui.mjs
node tests/covers-ui.mjs
node tests/cataloguing-ui.mjs
node tests/catalog-list-ui.mjs
node tests/edit-several-ui.mjs
node tests/staff-catalog.mjs
npm run test:media-search
npm run test:catalog-list
```

`workspace-ui` checks theme, layout, navigation, the search shortcut, unsaved
input and remembered preferences. `screenshots-ui` captures every screen and
dialog in both themes at 1366 by 688 into `evidence/screenshots/` for review by
eye; it asserts nothing about their looks.

The browser test uses Microsoft Edge at the standard Windows path; set
`$env:BROWSER_PATH` to an alternate Chromium executable if needed. It opens
`http://127.0.0.1:5173/`; if another checkout holds that port, start this one's
server with `npm run dev -- --port 5199` and set
`$env:BROWSER_TEST_URL = "http://127.0.0.1:5199/"`. The desktop
test builds and launches Electron through Playwright's experimental Electron
support, verifies the real preload and SQLite, tests two restarts, invalid
operations, a second instance and a version-0 backup. It writes
`evidence/desktop-checkout.png` and prints its disposable DB directory.
The parity test covers the Windows desktop UI and bridge with fictional data.
For the local Playwright test-runner pilot on Windows, use Node.js 24+ and run
from the repository root:

```powershell
npm ci
npm run test:behavior
```

The command builds the app and runs only
`tests/behavior/checkout.spec.mjs`, whose test **checkout remains visible
after reopening** traces to **Checkout an available copy and reopen the
library** in
`openspec/specs/circulation/spec.md`.
It launches real Electron with a newly seeded fictional `minibiblio-test-*`
profile, prints its path, and leaves it under the OS temp directory for
inspection. It closes and reopens that same profile; never substitute a normal
library profile or real data. This one local development scenario is not part
of `npm test` or hosted CI and does not establish release readiness, installed
app behavior, broad parity, or recovery acceptance.

`tests/migrated.mjs` accepts `M3_EXPORT_FILE` and optional `M3_BACKUP_FILE`
pointing **only to disposable fictional test artifacts**; it exercises the
import wizard (the native file picker is simulated), invalid preview and a
forced transaction failure, verifies raw records and settings, then checks out
and returns a migrated item across desktop restarts.

For example, after preparing a disposable fictional export and SQL dump:

```powershell
$env:M3_EXPORT_FILE = 'C:\path\to\fictional-export.json'
$env:M3_BACKUP_FILE = 'C:\path\to\fictional-backup.sql'
npm run test:migrated
```

The export/import supports only the legacy merged schema revision documented
in `legacy-export/README.md`. Unknown custom setting keys are deliberately
excluded because the historical legacy generic settings endpoint could store
arbitrary secrets. CSV duplicate handling supports skip and update; the historical legacy UI's
create-duplicate mode conflicts with the database's unique catalog IDs and is
not offered. Known validation categories are localized; unexpected errors show
a generic localized message rather than raw backend details. The bounded
workflow and accessibility comparison is in `PARITY_REVIEW.md`.

For an **unsigned build**, for local tests and releases (see below):
`package:win` is an explicit alias for `package:win:unsigned`; it overrides
`signAndEditExecutable` and `forceCodeSigning` to false. It does not inspect
signing variables and never claims the resulting installer is signed.

```powershell
npm run package:win
npm run test:installer-safety
```

Static installer checks do not prove installation, shortcuts, upgrades or
signing. Run installer acceptance only on a disposable Windows VM; do not
replace or uninstall an existing Preview. MiniBiblio has a distinct installer
identity and uses a separate data profile. Artifacts are in `release/`,
ignored by Git.

### Publishing a release

1. Under Actions, run the **Release** workflow from `main` and choose patch,
   minor or major. It opens a pull request from `release/v<version>`.
2. On that pull request, press **Approve workflows to run** to start CI. GitHub
   holds it because a workflow opened the pull request.
3. Merge the pull request. The workflow builds the installer from the merge
   commit, then creates the tag `v<version>` and a release with
   `MiniBiblio-Setup-<version>.exe` and its `.sha256` file.

The workflow needs the repository setting "Allow GitHub Actions to create and
approve pull requests". If the build or publishing fails, use "Re-run failed
jobs". To abandon a version pull request, close it and delete its branch;
otherwise the next run for that version fails.

A release does not show that installer acceptance was done.

### Unsigned installer on the library PC

The installer is unsigned. Take its hash from the release's `.sha256` file, or
note it before copying a local build, and compare it on the library PC before
starting it (use the file's actual name):

```powershell
Get-FileHash '.\MiniBiblio Setup 0.5.0.exe' -Algorithm SHA256
```

Windows may show a SmartScreen warning because the publisher is unknown. Continue
only if the hash matches.

### Authorized signed Windows release build

The release command is separate and fails closed before building unless the
authorized operator injects `WIN_CSC_LINK` through the approved protected
environment (for example, CI secrets or a signing worker). If the certificate
requires a password, electron-builder also reads `WIN_CSC_KEY_PASSWORD`.
These values must not be committed, printed, or put in command history. The
preflight checks only that `WIN_CSC_LINK` is present; it does not open the
certificate or read the password. electron-builder v26 then uses its documented
Windows certificate environment variables, with `win.forceCodeSigning=true`
and `win.signAndEditExecutable=true`, so a missing or invalid signature fails
the package build.

```powershell
npm run test:signing-mode
npm run package:win:signed
```

`test:signing-mode` runs the signed command in a sanitized environment with no
signing variables. It verifies the command stops at preflight, before build or
electron-builder. It does not access a certificate, signing store, password,
or real credential. `package:win` remains the reproducible unsigned build
command.

For clean Windows 11 x64 offline verification, first stage the already-built
signed installer and its certificate-chain trust on a clean test VM. Disconnect
network access before launching the app. On that VM, verify the installer and
packaged executable signatures and expected publisher:

```powershell
$expectedPublisher = 'CN=<authorized publisher subject>'
$paths = @(
  '.\release\MiniBiblio Setup 0.5.0.exe',
  '.\release\win-unpacked\MiniBiblio.exe'
)
foreach ($path in $paths) {
  $signature = Get-AuthenticodeSignature $path
  if ($signature.Status -ne 'Valid') { throw "Invalid signature: $path ($($signature.Status))" }
  if ($signature.SignerCertificate.Subject -ne $expectedPublisher) { throw "Unexpected publisher: $path" }
}
Get-FileHash $paths -Algorithm SHA256
```

Install that signed package as a standard user, then also run
`Get-AuthenticodeSignature` on the installed app and its `Uninstall MiniBiblio.exe`.
Verify the expected publisher and `Valid` status.
Then run the backup/restore, v4→v5 upgrade and rollback checks against disposable
data with egress still disabled. Preserve signature status, publisher and SHA-256
output with the test record. This repository has no trusted signer configured,
so no signed artifact or signature claim is included here.

## Outstanding release and acceptance work

- The operator reports a successful migration rehearsal with an authorized copy
  of the legacy database. At cutover, compare the counts and records of the
  final export with a staff member again. The exporter supports only merged
  Alembic revision `a55cdc127c38`.
- At cutover, import the legacy export before entering any acquisitions: the
  import removes them (see "Upgrade and rollback").
- Run install, launch, version/schema upgrade, uninstall and offline operation
  with the unsigned installer on a clean Windows 11 x64 VM before using it on the
  library PC.
- Releases are unsigned. Before releasing a signed build, repeat this with it and
  check its signatures, using an authorized signing identity.
- Recheck backup/restore and schema-upgrade behavior on a clean Windows 11 x64
  VM, including ACLs and abrupt power/process interruption. The process-kill
  checkpoints tested locally do not prove hardware power-loss recovery.
- The dependency audit uses npm overrides for `tar` and
  `minimatch` (see `package.json` for current ranges). A previously clean audit
  is not a lasting security guarantee; rerun `npm audit`. Rebuild and test
  the Windows installer after dependency changes. `npm audit --omit=dev` does
  not assess Electron itself because it is a build dependency.
