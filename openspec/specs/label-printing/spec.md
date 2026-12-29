# label-printing Specification

## Purpose

Let staff label copies from the library's own records, as spine labels and as barcode labels on standard A4 label sheets, without another program or an internet connection.

## Requirements

### Requirement: Staff can make labels for copies
The desktop application SHALL let staff make a PDF of labels, in one kind per PDF, for the copies selected in the list of all media or for the copy open from the catalog, and SHALL open it in the computer's PDF viewer. Labels SHALL follow the order of the inventory numbers: numbers of the form number/year first, by year then number, all others after them in natural text order. Making labels SHALL change no record and keep the selection. Browser mode SHALL NOT offer labels.

#### Scenario: Label a selection
- **WHEN** a staff member selects three copies, chooses labels and opens the PDF
- **THEN** a PDF with the three labels in inventory number order opens
- **AND** the three copies stay selected

#### Scenario: Numbers of two years
- **WHEN** labels are made for "2/2026", "10/2025" and "1/2026"
- **THEN** they follow as "10/2025", "1/2026", "2/2026"

#### Scenario: Label one copy from its page
- **WHEN** a staff member opens a copy in the catalog and chooses labels
- **THEN** the PDF holds that copy's label only

#### Scenario: Copy on loan
- **GIVEN** a selected copy that is on loan
- **WHEN** a staff member makes labels
- **THEN** it gets a label like any other

#### Scenario: Retired copy
- **WHEN** a staff member views a retired copy
- **THEN** no label action is offered

#### Scenario: PDF cannot be opened
- **WHEN** the computer cannot open the PDF
- **THEN** the application says so and keeps the selection and the chosen settings

#### Scenario: Browser mode
- **WHEN** a staff member opens the media list or a record in browser mode
- **THEN** no label action is offered

### Requirement: A spine label shows the call number
A spine label SHALL show only the call number, one part per line where spaces separate the parts, in type as large as fits. Parts that do not all fit on their own lines SHALL share lines, and none SHALL be left out. Common letters, CJK characters and emoji SHALL be shown whole; a rare, much wider character MAY be cut off. A copy without a call number SHALL get no spine label and SHALL take no place on the sheet.

#### Scenario: Call number in parts
- **WHEN** a spine label is made for the call number "Kri Lin"
- **THEN** "Kri" and "Lin" stand on two lines

#### Scenario: Very long call number
- **WHEN** a spine label is made for a call number of 50 wide characters, such as CJK characters, on the smallest sheet
- **THEN** every character is on the label

#### Scenario: Copy without a call number
- **GIVEN** two selected copies, one without a call number
- **WHEN** a staff member chooses spine labels
- **THEN** the dialog names the copy without a call number before the PDF is made
- **AND** the PDF holds one label

#### Scenario: No selected copy has a call number
- **WHEN** a staff member chooses spine labels for copies that all lack a call number
- **THEN** no PDF can be opened

### Requirement: A barcode label identifies the copy
A barcode label SHALL show a Code 128 barcode of the inventory number, the inventory number as text, and the title, shortened with an ellipsis if it does not fit on one line. A copy whose number holds characters other than printable ASCII, or is too long for a scannable barcode on the chosen sheet, SHALL get no barcode label, and the dialog SHALL name it with the reason.

#### Scenario: Barcode label
- **WHEN** a barcode label is made for the copy "123/2026" titled "Kalle Blomquist"
- **THEN** it shows a barcode that reads "123/2026", the text "123/2026" and the title

#### Scenario: Long title
- **WHEN** the title is wider than the label
- **THEN** it is shown on one line, ending in an ellipsis

#### Scenario: Number too long for the sheet
- **GIVEN** a selected copy whose number does not fit the chosen sheet but fits another one
- **WHEN** a staff member chooses barcode labels
- **THEN** the dialog names it and says to choose a wider label

#### Scenario: Number too long for every sheet
- **WHEN** a staff member chooses barcode labels for a copy whose number has 19 characters
- **THEN** the dialog names it and says that it fits none of the sheets

### Requirement: Labels fit a chosen label sheet
The application SHALL offer these A4 sheets, named with maker's number and label size: HERMA 4270 (38.1 × 21.2 mm, 65), HERMA 4272 (48.3 × 25.4 mm, 44), HERMA 4677 (63.5 × 38.1 mm, 21) and HERMA 4464 (70 × 37 mm, 24). Each label SHALL be placed where the maker's die template puts it. No label content SHALL cross into a neighbouring label.

#### Scenario: Positions on the page
- **WHEN** a PDF for any of the four sheets is printed at 100 % on A4
- **THEN** each label's content lies inside that sheet's label area

#### Scenario: More labels than one sheet holds
- **WHEN** 70 labels are made for a sheet of 65
- **THEN** the PDF has two pages, the second starting at the first position

### Requirement: A partly used sheet can be continued
The application SHALL let staff choose the position of the first free label, counted row by row from the top left, starting at 1 each time. Positions before it SHALL stay empty on the first page only. The dialog SHALL show the row and column of the chosen position and the number of labels and sheets.

#### Scenario: Start in the second row
- **GIVEN** a sheet with five columns
- **WHEN** a staff member chooses position 7
- **THEN** the dialog shows row 2, column 2, and the first label is printed there

#### Scenario: Position outside the sheet
- **WHEN** the entered position is below 1 or above the number of labels on the sheet
- **THEN** no PDF can be opened

### Requirement: Alignment can be checked before using a label sheet
The dialog SHALL tell staff to print at 100 % without fitting to the page and to test on plain paper first, and SHALL offer to print the outlines of all label positions. Outlines SHALL be off each time the dialog opens.

#### Scenario: Test print
- **WHEN** a staff member turns on outlines and opens the PDF
- **THEN** every position of each sheet is outlined, including unused ones

### Requirement: Label choices are remembered
The application SHALL remember on this computer the last used kind of label and, for each kind, the last used sheet. Without an earlier choice, spine labels SHALL start on HERMA 4270 and barcode labels on HERMA 4677.

#### Scenario: Restart after printing
- **GIVEN** a staff member made barcode labels on HERMA 4272
- **WHEN** they restart the application and choose labels
- **THEN** barcode labels on HERMA 4272 are preselected

### Requirement: A scanned barcode finds the copy
The barcode SHALL hold the inventory number exactly as stored, surrounding spaces included. When a scanner types that number unchanged into the empty catalog search, the search SHALL list that copy first, if the view and filters show it.

#### Scenario: Scan a number with a slash
- **GIVEN** a scanner that types what it reads unchanged, such as a hardware scanner set to the computer's keyboard layout
- **WHEN** it reads the label of "1/2026" while "11/2026" also exists
- **THEN** the copy "1/2026" is listed first

#### Scenario: Numbers differing only in spaces or case
- **GIVEN** the copies "A1", "a1" and " A1"
- **WHEN** the label of " A1" is scanned
- **THEN** the copy " A1" is listed first
