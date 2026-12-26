# Spec Delta

## Purpose

Lets a library take its catalog out as a spreadsheet file and bring the catalog details of such a file back.

## ADDED Requirements

### Requirement: Staff can export the catalog as a CSV file
The desktop application SHALL let staff save the whole catalog as one CSV file, one row per copy, at a path they choose. It SHALL offer whether to include retired copies, not included unless chosen, and suggest a file name with the current date. Browser mode SHALL offer no export.

#### Scenario: Export the collection
- **GIVEN** a library with copies in the collection and retired copies
- **WHEN** a staff member exports without choosing retired copies and picks a path
- **THEN** the file holds one row for each copy in the collection and none for a retired copy
- **AND** the application confirms that the file was saved

#### Scenario: Include retired copies
- **WHEN** a staff member chooses to include retired copies and exports
- **THEN** retired copies have their own rows with status "retired", retirement date and reason

#### Scenario: Cancel
- **WHEN** a staff member closes the save dialog without choosing a path
- **THEN** no file is written and no success is reported

#### Scenario: The list is filtered or has a selection
- **WHEN** a staff member has searched, filtered or selected media and then exports
- **THEN** the file holds the whole catalog

### Requirement: The export contains catalog details only
Each row SHALL hold inventory number, title, author, publisher, year, ISBN, category, media type, language, location, call number, recommended age, series, volume, description and status. The file SHALL NOT contain borrowers or other people, loan history, donors, suppliers, prices, retirement notes or cover contents.

#### Scenario: A copy with loan, donor and cover
- **GIVEN** a copy on loan that was donated and has a cover
- **WHEN** it is exported
- **THEN** its row shows the status "on loan" and its catalog details
- **AND** the file contains neither the borrower's nor the donor's name, nor any picture

#### Scenario: Header and value language
- **WHEN** a staff member exports with the application in German or English
- **THEN** column headers, media types, statuses and retirement reasons are written in that language

### Requirement: The file opens in German Excel
The file SHALL be UTF-8 with a byte order mark, separated by semicolons, so that German Excel opens it with one column per field and correct umlauts. Inventory numbers, ISBNs and other text values that begin with a digit SHALL appear as written, not as dates or numbers.

#### Scenario: Open the export
- **GIVEN** a copy titled "Über Bäume; ein Jahr" with inventory number "1/26", an ISBN of 13 digits and a description of two lines
- **WHEN** the exported file is opened in German Excel
- **THEN** each value is in its own column, the umlauts are correct
- **AND** the inventory number and ISBN are shown in full as written

### Requirement: Exported text is never run as a formula
A text value that a spreadsheet would treat as a formula SHALL be written so that the spreadsheet shows it as text, and importing the unchanged file SHALL give the original value.

#### Scenario: A title that looks like a formula
- **GIVEN** a copy titled "=1+1"
- **WHEN** it is exported, the file is opened in a spreadsheet, and the unchanged file is imported into an empty library
- **THEN** the spreadsheet shows "=1+1" as text and the imported title is "=1+1"

#### Scenario: A value that begins with an apostrophe
- **GIVEN** a copy titled "'=Zitat"
- **WHEN** it is exported and imported into an empty library
- **THEN** the imported title is "'=Zitat"

### Requirement: An export never overwrites the library
The application SHALL refuse to save the export over the library file, and SHALL report a destination it cannot write.

#### Scenario: Choose the library file
- **WHEN** a staff member chooses the library file as destination
- **THEN** the export is refused and the library is unchanged

#### Scenario: Destination is not writable
- **WHEN** the chosen file cannot be written, for example because another program holds it open
- **THEN** the application says that the destination cannot be written

### Requirement: CSV import reads all catalog detail columns
CSV import SHALL read, besides the columns it already reads, year, language, location, description, media type, call number, recommended age, series and volume, under their German and English export headers. Headers accepted before SHALL keep working. A file without a column SHALL be imported as before for that detail.

#### Scenario: Import an export into an empty library
- **GIVEN** an export made in German or English
- **WHEN** it is imported into an empty library
- **THEN** every copy has the same inventory number and the same details, apart from spaces at the start or end of a value

#### Scenario: A file without the new columns
- **WHEN** a file with only title and inventory number is imported
- **THEN** new copies are books in the chosen default language, with the other details empty

#### Scenario: A value that cannot be read
- **WHEN** a row has a year, media type or recommended age that is not valid
- **THEN** the preview shows a warning for that row and the value
- **AND** the row is imported without that value

#### Scenario: A value that is too long
- **WHEN** a row has a text value longer than the catalog allows
- **THEN** the row is reported as an error and not imported

### Requirement: Empty cells never clear a value on update
When CSV import updates an existing copy, an empty cell, a missing column or a value that cannot be read SHALL keep the stored value, for every detail.

#### Scenario: Update with empty cells
- **GIVEN** a DVD with year, location and series
- **WHEN** a row for its inventory number with empty cells for these and for media type is imported in update mode
- **THEN** it is still a DVD with the same year, location and series

### Requirement: An import does not restore state
CSV import SHALL ignore the status, retirement date and retirement reason columns and SHALL create no loans or covers. The export screen SHALL say so before staff export.

#### Scenario: Import copies that were lent or retired
- **GIVEN** an export with a copy on loan, a retired copy and a copy with a cover
- **WHEN** it is imported into an empty library
- **THEN** all three are available copies in the collection, without loans, retirement or cover

#### Scenario: Read the notice
- **WHEN** a staff member opens the CSV files screen
- **THEN** it says that an import does not restore status, retirement, loans or covers
