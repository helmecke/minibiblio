# User guide

This guide is for library staff. It explains each task in MiniBiblio and names
the limits to know about. To install MiniBiblio and set up a library, see
[Get started](../README.md#get-started).

**Daily work**

- [Find your way around](#find-your-way-around)
- [Lend and return media](#lend-and-return-media)
- [Add media](#add-media)
- [Look up details and covers by ISBN](#look-up-details-and-covers-by-isbn)
- [Find and sort media](#find-and-sort-media)

**Collection**

- [Edit several media](#edit-several-media)
- [Print labels](#print-labels)
- [Scan barcode labels](#scan-barcode-labels)
- [Take stock](#take-stock)
- [Review media not borrowed for a while](#review-media-not-borrowed-for-a-while)
- [Retire media](#retire-media)
- [Record acquisitions](#record-acquisitions)
- [See reports](#see-reports)

**Data**

- [Export and import the catalog as CSV](#export-and-import-the-catalog-as-csv)
- [Back up and restore the library](#back-up-and-restore-the-library)
- [Import the earlier web application](#import-the-earlier-web-application)
- [Go back to an earlier version](#go-back-to-an-earlier-version)
- [Internet access](#internet-access)

## Find your way around

MiniBiblio starts in Catalog with the search field focused. **Ctrl+F** returns
there from any screen. If an open form holds changed input, MiniBiblio asks
first.

The tools under **Management** open directly from the sidebar. The buttons at the
bottom of the sidebar change the language and the light or dark theme. Both are
kept for your Windows account on this computer. Backups do not carry them.

## Lend and return media

**Loans** lists every open loan by due date, overdue ones first. Each row has
**Renew** and **Return**.

### Lend one medium

1. Open the medium in Catalog and select **Check out item**.
2. Type the person's name or membership number and choose the person. Nobody is
   preselected.
3. Choose the loan period and select **Confirm checkout**.

### Lend several media to one person

1. Select the person's name in **Patrons**. Their page shows their details,
   current loans and past loans.
2. Under **Check out items**, search for each medium and add it.
3. Choose one loan period and an optional note for all of them, and check them
   out.

If one of the media cannot be lent, none are, and the page names it.

### Return a medium and undo a return

A return takes effect at once, without a confirmation. To add a return note, type
it on the item page before you select **Return item**.

A notice offers **Undo** until you dismiss it or another return replaces it. The
item page keeps offering **Undo return**. Undo restores the same loan with its
due date and notes.

Undo is refused in these cases:

- The medium has been lent again, retired or given another status.
- The loan has changed.
- The person's status has changed.

Undo works only while MiniBiblio stays open, and not after a restore or an import
of the earlier web application.

## Add media

Select **Add** in Catalog. The **Category** and **Location** fields suggest the
values that media in the collection already have. You can type any other text. The
**Language** field starts with the language of the interface.

### Shelving details

Every copy can have a call number, a recommended minimum age from 0 to 99, a
series and a volume. All four are optional, and the item page shows only those
that are filled. The form suggests call numbers and series already in use.
MiniBiblio does not generate call numbers.

New copies on invoices and donations have no such fields. Enter the details on
the record afterwards.

### Copies the library already has

When you enter an ISBN, the form names the copies with that ISBN, with their
inventory number, title and status. Retired copies are included. Spaces and
hyphens do not matter, and an ISBN-10 equals its ISBN-13. The notice needs no
internet connection and never prevents saving. It does not appear while you edit
an existing medium. New copies on invoices and donations show it too.

### Add another copy

**Add another copy** opens the add form filled from a record. You find it on the
item page in Catalog and in the ISBN notice of the catalog form.

- The form takes over the bibliographic details, language, category, location,
  shelving details and cover.
- The new copy gets its own inventory number and the status Available. It has no
  loans, origin or retirement.
- Nothing is stored before you save. Saving opens the new copy's page.

The ISBN notice uses the copy added last that is not retired, or else the retired
copy added last. It asks before it replaces anything you entered besides the
ISBN. A form that is already filled from a record does not offer the button, nor
do the forms for invoices and donations.

If the source record is gone when the form opens, the form says so and leads back
to the catalog. Leaving a form while it saves does not stop the save. If the copy
was saved but the list cannot be reloaded, the form says so and cannot save the
copy again.

## Look up details and covers by ISBN

Enter an ISBN and select **Look up details**. The catalog form and the new copies
of invoices and donations offer this. MiniBiblio asks the German National Library
(DNB) and Open Library.

- Empty title, author, publisher, year and language fields are filled.
- Where a field already holds something else, the found value is offered beside
  it.
- Category, description and location are never filled.
- Nothing is stored before you save the form.

Without an internet connection, the lookup says that the catalogues could not be
reached. Everything else keeps working.

### Covers

A cover comes from a lookup or from your own JPEG, PNG or WebP file of up to
20 MB. Choose a file in the catalog form.

- **Covers from Open Library and your own files** are stored in the library as
  JPEG, at most 600 px on the longer side. Hidden information in the file, such
  as a location, is removed. These covers are part of every backup.
- **Covers from the DNB** are used only when Open Library has none. MiniBiblio
  stores just the ISBN and loads the picture from the internet each time it runs.
  If the picture cannot be loaded, the coloured spine is shown, and MiniBiblio
  waits five minutes before it tries again. A lookup that you start does not
  wait.

Covers belong to their publishers. Do not publish or pass them on. The DNB refers
questions about reusing its covers to VLB. The terms and request limits of its
cover address are not established.

Stored covers make the library larger: 1,000 media with covers of 80 KB each take
about 79 MB instead of 0.4 MB, and so does every backup.

## Find and sort media

### Search

The catalog search finds media by title, author, inventory number, ISBN,
borrower, call number, series, category, location and publisher. It does not
search age or volume.

The best matches come first:

1. The copy with exactly the inventory number you entered. If there is none, all
   copies whose number differs only in capitals or surrounding spaces.
2. Copies with the ISBN you entered.
3. In the standard order, matches by title, author, inventory number, ISBN or
   borrower.
4. Matches that need one of the other details.

This also holds where you pick media for a person or an invoice. Loans keeps its
order by due date.

### Filters

**Filters** opens filters for category, location, language, media type and
**Suitable for age**. They combine with each other, with **Only available media**
and with **Not borrowed for**. Different capitals and surrounding spaces count as
one value.

**Suitable for age** lists media recommended from that age or younger. **Media
without a recommended age are hidden while it is set**, so that no unclassified
title is offered to a child. The list says how many are hidden only for that
reason.

**Clear filters** turns every filter off and keeps the search and the order.

### Order

| Sort by | Order |
| --- | --- |
| Standard | as added or, with **Not borrowed for**, longest unused first |
| Title | by title |
| Author | by the last word of the name, or as written if the name has a comma |
| Inventory number | numbers like 12/2026 by year, then number; other forms follow |
| Call number | by call number |
| Year | by year |
| Series and volume | by series, then volume |

Media without the value come last. Selecting **Catalog** in the sidebar resets
filters and order. Going back from a record keeps them.

## Edit several media

You can select every copy under **All media**, including copies on loan. **Select
all shown** adds every copy in the current list to the selection. Copies already
selected stay selected, shown or not.

1. Select the copies, then select **Edit**.
2. For category, location, recommended age, series and media type, choose what to
   do. Each field starts as **Leave unchanged**. **Set to** gives all copies one
   value, and **Clear** removes the value. The media type cannot be cleared, and
   an empty box never clears.
3. Select **Continue**. The review says how many copies change, how many of them
   are not displayed, and which values are replaced.
4. Confirm the change.

**You cannot undo this change.** Only a backup made before still holds the old
values, and restoring it also drops everything entered since.

Nothing else about a copy changes, except that the spine colour follows the
category. All copies are changed or none. If a selected copy was changed in one
of the chosen fields, deleted or retired since the review, nothing is saved and
the review shows the present values. If those cannot be loaded, use **Back** and
**Continue** to try again.

Selecting and editing have no limit.

## Print labels

**Labels** makes a PDF of labels for the selected copies. You find it above the
list of all media, and on the page of a single copy.

1. Choose the kind of label:
   - **Spine label:** the call number, one part per line, as large as fits. Long
     call numbers are broken across lines. Only a rare, unusually wide character
     may be cut off.
   - **Barcode label:** the inventory number as a Code 128 barcode and as text,
     with the title. A title longer than one line ends in "…".
2. Choose the label sheet.
3. For a partly used sheet, enter the position of the first free label. Count row
   by row from the top left. The dialog shows the row and column.
4. Select **Open PDF**, then print from the PDF viewer. The file is temporary, so
   save a copy if you want to keep it.

**Print at 100 % ("actual size"), never "fit to page".** Before you use a label
sheet, turn on **Print label outlines**, print on plain paper, and hold the page
against the sheet in front of a window. MiniBiblio cannot correct a printer that
feeds the paper off-centre.

| Sheet | Label | Per sheet | Longest barcode number |
| --- | --- | --- | --- |
| HERMA 4270 | 38.1 × 21.2 mm | 65 | 8 characters |
| HERMA 4272 | 48.3 × 25.4 mm | 44 | 11 characters |
| HERMA 4677 | 63.5 × 38.1 mm | 21 | 17 characters |
| HERMA 4464 | 70 × 37 mm | 24 | 18 characters |

All sheets are A4. A sheet of another maker with the same label size can have
other margins. Many printers leave about 4 mm at the edges blank, which the labels
of HERMA 4464 reach.

The dialog names every copy that gets no label:

- **Spine label:** copies without a call number.
- **Barcode label:** copies whose number is too long for the sheet or for every
  sheet (19 or 20 characters), or holds characters such as umlauts that the
  barcode cannot carry. Spaces around a number count towards its length.

Labels are ordered by inventory number. Copies on loan get labels, retired copies
none. There is no limit on the number of labels, and printing changes nothing in
the library. MiniBiblio remembers the kind and the sheet, but not the position or
the outlines.

## Scan barcode labels

A phone or a hardware scanner can type the number of a barcode label into
MiniBiblio. MiniBiblio itself does not scan and opens no connection for it: the
scanner types the number where the cursor is.

- **Phone:** a scanner app sends each code to a companion program on the computer,
  which types it. Phone and computer must be in the same Wi-Fi. The app must read
  Code 128, not only the ISBN barcodes of books.
- **Hardware scanner:** it must work as a keyboard. Set it to the keyboard layout
  of the computer, usually German, with the configuration barcode in its manual.

To find a copy, press **Ctrl+F** and scan its label. The search lists that copy
first, if the view and filters show it. Pressing Ctrl+F before each scan replaces
the previous number.

**Check once before you label the collection:**

1. Scan a label into a text editor. Use a number with "/", such as "1/2026".
2. Compare it with the printed number. If "-" appears instead of "/", the scanner
   uses a US keyboard layout, and the search finds nothing.
3. If you use small labels, check that your scanner reads them at all. A wider
   label gives wider bars.

## Take stock

**Stocktake** checks which copies are really on the shelves. Only one stocktake
can run at a time. It survives a restart, and lending, returning and editing go on
as usual meanwhile.

### Start

Choose the whole collection, one location or one category, then select **Start
stocktake**. MiniBiblio now expects every copy of that part that is neither
retired nor lost.

Copies that are added or moved there later are not expected. Renaming the location
or category does not change a running stocktake.

### Prepare a scanner

You can type inventory numbers or scan [barcode labels](#scan-barcode-labels). A
scanner **must send Enter** after each code. Set this in the scanner or in the
companion program.

1. Scan one label into a text editor. The number must match the printed one, and
   the cursor must end up on the next line.
2. Keep the computer awake with its display on, and MiniBiblio in front.
3. Try one scan in MiniBiblio. If the number stays in the field, no Enter was
   sent.

### Record copies

Keep the **Scan** view open. Every entry gets one outcome:

- seen or already seen
- unknown number, or a number that matches several copies
- a copy that the records show as retired, lost, on loan or not part of this
  stocktake

A copy also counts as seen when it was lent or returned since the start, because
somebody had it in hand. Every other expected copy is **On loan** if the records
say so, and **Not yet seen** otherwise. Retired copies leave the counts.

You need not watch the screen: problems stay under **Warnings** until they are
resolved. MiniBiblio plays no sounds. It never returns a loan or changes a status
because of a scan. Do that in Loans or in the form of the medium. The warning for
a copy that is not part of the stocktake stays until the stocktake ends.

**Unknown and ambiguous numbers** record no copy. Each stays under **Warnings**
once, exactly as typed, until the stocktake ends or you select **Remove**. Entries
over 200 characters are shortened. The warning says what the number means now. If
it matches one copy meanwhile, scan that copy again, because it does not count as
seen by itself. **Remove** asks nothing and changes no copy.

**Codes scanned elsewhere are not recorded**, so scan them again:

- while a question is open
- in another view or another program
- after Ctrl+F, which sends the codes to the catalog search

An entry that could not be recorded stays in the list as **Not recorded** until
you leave the Stocktake screen.

### Use the keyboard

While a stocktake runs, Enter and Space press no button and tick no box, so that a
scanned code cannot do so either. To use a button or a box, reach it with Tab and
press **Alt+Enter**. Change a sorting list with the arrow keys as usual.

Cancelling and finishing ask first. Enter and Escape decline. To confirm, click
the other button, or reach it with Tab and press Alt+Enter. A scanner cannot
confirm.

If you press Ctrl+F while copies are ticked in **Finish**, MiniBiblio asks whether
to discard your input. There, Escape keeps the input, and Alt+Enter presses the
focused button.

### Finish

1. Select **Finish**. It lists the copies not yet seen, none of them chosen, and
   says how many unknown or ambiguous entries are still open.
2. Choose the copies to mark as lost. The others stay as they are.
3. Select **Finish stocktake** and confirm the number of copies. All chosen copies
   are marked or none.

A finished stocktake keeps its counts and the list of missing copies, also when
those copies are later edited or deleted. The list names no borrowers. Unknown
entries are not kept.

**Cancel stocktake** discards everything entered.

## Review media not borrowed for a while

For the yearly review of the collection, turn on **Not borrowed for** in the list
of all media and choose 1, 2, 3 or 5 years. The list shows the copies that were
neither added nor lent in that time, longest unused first, with the date of the
last loan and the date added. Select copies there to [retire](#retire-media) them.
Nothing is retired automatically.

A loan counts by the day it began. Retired copies and copies on loan are never
listed.

The list can only know what is recorded in MiniBiblio:

- "Added" is the day the record was created, not the day the medium was bought or
  donated.
- After a CSV import into an empty library, the list stays empty until the chosen
  period has passed.
- An import of the earlier web application keeps the creation dates and loans
  recorded there.
- Deleting a record and entering the copy again starts the period anew.

## Retire media

Retiring takes copies out of the collection and keeps their loan history. Select
the copies under **All media** and select **Retire**, or use **Retire** on the page
of one copy. Retired copies are listed under **Retired** in Catalog.

You can retire at most 500 copies at once, and none that are on loan. If the
selection breaks one of these rules, **Retire** is disabled and the bar says why.

**Delete** is only for records entered by mistake. MiniBiblio refuses to delete a
medium or person with loan history, and a medium that is on an invoice or counted in
a closed year.

## Record acquisitions

**Acquisitions** has four sections:

- **Budget:** money entries, with one dated opening balance.
- **Invoices:** invoices with their copies and files.
- **Donated media:** donated copies.
- **Year closing:** closing a year, and the yearly summary as PDF.

### Close a year

Closing a finished year locks its records and those of all earlier years, and
keeps the year's summary. Only the latest closed year can be reopened. The summary
names no donor and contains no notes or attached files.

### Attached files

Files attached to invoices are stored inside the library. They make the library
and every backup larger by their size. When you open a file, MiniBiblio shows a
temporary copy.

## See reports

Choose a report in **Reports** and select **Show**:

- **Loan history:** all loans of one person, with the dates and the status.
- **Yearly statistics:** the loans of a year in total and by month, and the most
  borrowed items.

## Export and import the catalog as CSV

**CSV files** holds both. A CSV file carries catalog data only. To keep a whole
library, [create a backup](#back-up-and-restore-the-library).

### Export

Select **Export catalog**. The file holds the whole catalog, one row per copy in
the order of the inventory numbers, whatever the media list is showing. Retired
copies are left out unless you tick **Include retired copies**. They then carry
their retirement date and reason.

The columns are inventory number, title, author, publisher, year, ISBN, category,
media type, language, location, call number, recommended age, series, volume,
description and status, in the language of the interface. The file holds no
borrowers, donors, suppliers, prices, loans, covers or notes. Text that somebody
typed into a catalog field is exported as it is.

The file is made for German Excel: UTF-8 with a byte order mark, semicolons, and
every cell quoted. Values that a spreadsheet might turn into a date, a number, a
formula or a truth value start with a tab, so that they stay text. German Excel
showed the values of a check file unchanged on 2026-12-28. Editing and saving in
Excel, other versions and other spreadsheet programs have not been checked.

An export replaces an earlier file only once it is complete. If MiniBiblio is
closed by force while saving, a `.minibiblio-*.tmp` file can stay in the folder.
Delete it. A file larger than 16 MB is saved with a warning that it cannot be
imported again.

### Import

1. Choose the file and select **Preview**.
2. Check the rows and their warnings.
3. For duplicate inventory numbers, choose **Skip** or **Update**.
4. Select **Import**. MiniBiblio imports exactly what the preview showed, even if
   the file has changed since.

What the import does with your data:

- **Column names** can be the German or English ones of the export. The earlier
  names `inventarnr`, `catalog_id`, `inventory_number` and `genres` work too.
- **Unreadable values:** a year, media type or age that cannot be read gives a
  warning, and the row is imported without it. Text that is too long is an error
  for that row only.
- **Update** lists the details that the file can overwrite. Empty cells, missing
  columns and unreadable values change nothing.
- **Several copies of one title** are fine if their inventory numbers differ. The
  import does not report an ISBN that the library already has.
- **Retired copies** in the file are skipped, and the preview shows their number.
  **Import retired copies as available** includes them. A copy that is already
  retired in the library stays retired.
- **Status, retirement, loans and covers** do not come back.
- **An unedited export** brings back every value exactly. Saving it again in a
  spreadsheet may change values. In other files, spaces around values are removed,
  and the ISBN "keine" means none.

## Back up and restore the library

The library holds everything: media, people, loans, settings, acquisitions with
their files, covers and stocktakes. A backup copies all of it into one file.

**Create backup** in **Settings** saves the backup where you choose. **Restore
backup** replaces the current library with a backup. MiniBiblio first checks the
file and refuses a damaged or unsuitable one. It then makes a safety copy of the
current library.

You can restore backups of library formats 3 to 7. The current version uses
format 7. Older backups lack what their format did not have, and it is empty after
the restore:

| Backup of format | Empty after the restore |
| --- | --- |
| 6 | stocktakes |
| 5 | stocktakes, shelving details |
| 4 | stocktakes, shelving details, covers |
| 3 | stocktakes, shelving details, covers, acquisitions |

MiniBiblio also makes safety copies beside the library before an upgrade and
before an import of the earlier web application. It never deletes them, and each
is as large as the library was. You may remove old ones. Safety copies are not a
complete recovery strategy, so keep backups elsewhere too.

A library of the old Preview application, in
`%APPDATA%\minibiblio-circulation-preview\`, is not moved automatically. Create a
backup in that application and restore it here.

## Import the earlier web application

**Migration** imports the data of the earlier MiniBiblio web application. The
person who runs the old system first creates an export, as described in the
[export instructions](../legacy-export/README.md).

> [!WARNING]
> The import replaces the current library. It removes all acquisitions records,
> invoice files, retirements, closed years, covers and stocktakes, and leaves the
> shelving details empty. Import before you enter any of these.

1. Select **Choose export file** and check the preview.
2. Confirm that you want to replace the library.
3. Select **Confirm import**. MiniBiblio makes a safety copy, then replaces the
   library.
4. Compare the number of media, people and loans with the old system.

## Go back to an earlier version

When a new version changes the format of the library, it copies the library before
the upgrade. An earlier version cannot open the upgraded library or restore its
backups. To go back, you need that copy.

**Everything entered after the upgrade is lost.**

1. Close MiniBiblio.
2. Copy the current `MiniBiblio.sqlite` to another place. It is in
   `%APPDATA%\MiniBiblio`.
3. In the same folder, find the copy for the version you go back to:

   | The earlier version | Newest format it opens | Copy to use |
   | --- | --- | --- |
   | has shelving details, but no stocktake | 6 | `MiniBiblio.sqlite.before-v7.bak` |
   | has covers, but no shelving details | 5 | `MiniBiblio.sqlite.before-v6.bak` |
   | has Acquisitions, but no covers | 4 | `MiniBiblio.sqlite.before-v5.bak` |
   | has no Acquisitions | 3 | `MiniBiblio.sqlite.before-v4.bak` |

   Go by what the version can do, not by its number: versions numbered 0.4.0
   exist for format 4 and for format 5.
4. If there are several copies for that format, some with an extra code before
   `.bak`, take the one with the newest "Date modified". The exception: if you went
   back before and upgraded again without entering anything, the upgrade reused
   the copy you had restored and made no new one.
5. Install the earlier version.
6. Put a copy of the chosen file in place of `MiniBiblio.sqlite`.

## Internet access

MiniBiblio goes online only for a lookup that you start and to show covers of the
DNB. A request carries the ISBN, or the address a service gave for it, and your
computer's internet address, as any web request does. It needs no account or key.

A firewall has to permit HTTPS to:

- `services.dnb.de` (details) and `portal.dnb.de` (covers)
- `openlibrary.org` (details) and `covers.openlibrary.org` (covers)
- `archive.org` and its subdomains, which deliver Open Library's covers
