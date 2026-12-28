# catalog-export Specification

## Purpose

Lets a library take its catalog out as a spreadsheet file and bring the catalog details of such a file back.

## Requirements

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
Besides an empty column naming the file format and its version, the file SHALL hold only these: inventory number, title, author, publisher, year, ISBN, category, media type, language, location, call number, recommended age, series, volume, description, status and, for retired copies, retirement date and reason. No value SHALL come from borrower, donor, supplier, price, loan, cover or note records. Text in a catalog field is exported as typed.

#### Scenario: A copy with loan, donor and cover
- **GIVEN** a copy on loan that was donated and has a cover
- **WHEN** it is exported
- **THEN** its row shows the status "on loan" and its catalog details
- **AND** the file contains neither the borrower's nor the donor's name, nor any picture

#### Scenario: A name typed into a description
- **GIVEN** a copy whose description names a person
- **WHEN** it is exported
- **THEN** the description is in the file as typed

#### Scenario: Header and value language
- **WHEN** a staff member exports with the application in German or English
- **THEN** column headers, media types, statuses and retirement reasons are written in that language

### Requirement: The file opens in German Excel
The file SHALL be UTF-8 with a byte order mark, separated by semicolons, so that German Excel opens it with one column per field and correct umlauts. Text values with a digit before their first letter, such as inventory numbers and ISBNs, values beginning with a German or English month name followed by a number, and the words WAHR, FALSCH, TRUE and FALSE SHALL appear as written, not as dates, numbers or truth values.

#### Scenario: Open the export
- **GIVEN** a copy titled "Über Bäume; ein Jahr" with inventory number "1/26", an ISBN of 13 digits and a description of two lines
- **WHEN** the exported file is opened in German Excel
- **THEN** each value is in its own column and the umlauts are correct
- **AND** the inventory number and ISBN are shown in full as written

#### Scenario: Titles that look like dates, numbers or truth values
- **GIVEN** titles such as "November 1918", "August 1914", "(1984)", "€ 5" and "Wahr"
- **WHEN** the exported file is opened in German Excel
- **THEN** each is shown as written

### Requirement: Excel shows the original export's text without running it
When German Excel opens the file as exported, every text value that Excel would treat as a formula SHALL be shown as text. This promise SHALL NOT extend to other programs or to a file edited or saved again.

#### Scenario: Text that looks like a formula
- **GIVEN** titles that begin with "=", "+", "-", "@" or their full-width forms, some after spaces, tabs or line breaks, some containing quotes and semicolons
- **WHEN** the exported file is opened in German Excel
- **THEN** each is shown as text in its own cell and none is evaluated

### Requirement: An unedited export imports exactly
The file SHALL name its format and version. A file that does SHALL be read by that format's rules, which give every value of an unedited export exactly as stored, including spaces at its start or end. The name of the format is no proof that a file is unedited. Any other file SHALL be read as before: values are trimmed and the ISBN "keine" means none.

#### Scenario: Inventory numbers that differ only in spaces
- **GIVEN** an export of copies numbered "  1/26" and "1/26"
- **WHEN** it is imported into an empty library
- **THEN** there are two copies with exactly these numbers

#### Scenario: Update from an unedited export
- **GIVEN** a library with copies "  1/26" and "1/26"
- **WHEN** its unedited export is imported in update mode
- **THEN** each row updates the copy with exactly its number

#### Scenario: Values that look like protection or a marker
- **GIVEN** copies with the ISBN "keine" and titles "=1+1", "'=Zitat" and one beginning with a tab
- **WHEN** they are exported and the unedited file is imported into an empty library
- **THEN** ISBN and titles are exactly as before

#### Scenario: Protected values come back
- **GIVEN** titles such as "November 1918", "(1984)" and "WAHR", some already beginning with a tab, and ordinary titles
- **WHEN** they are exported and the unedited file is imported
- **THEN** every title is exactly as before
- **AND** only the values that need it were written with a tab

#### Scenario: Whitespace-only text creates and updates differently
- **GIVEN** an export of a copy whose description is only spaces
- **WHEN** it is imported into an empty library
- **THEN** the new copy's description is those spaces
- **AND** importing it in update mode over a copy with a description leaves that description unchanged

#### Scenario: Same column names without the format
- **WHEN** a file with the export's column names, all quoted, but without the format column has spaces around values and the ISBN "keine"
- **THEN** the values are imported without the spaces and without an ISBN

#### Scenario: A blank required value
- **WHEN** a row of an export was edited to hold only spaces as title or inventory number
- **THEN** that row is reported as an error and the other rows are imported

### Requirement: Staff are told when an export is too large to import
When the saved file exceeds the size the import accepts, 16 MB, the application SHALL still save it and SHALL say that it cannot be imported again.

#### Scenario: Very large catalog
- **WHEN** a staff member saves an export larger than 16 MB
- **THEN** the file is written
- **AND** the message says that it cannot be imported again

### Requirement: An export never overwrites the library
The application SHALL refuse to save the export over the library file or the journal, write-ahead log and shared-memory files beside it, whether or not they exist at that moment. It SHALL report a destination it cannot write, and a failed export SHALL leave a file already at the destination as it was.

#### Scenario: Choose the library file
- **WHEN** a staff member chooses the library file as destination
- **THEN** the export is refused and the library is unchanged

#### Scenario: Choose a file beside the library
- **WHEN** a staff member chooses the library's journal, write-ahead log or shared-memory file, also by another spelling or a link
- **THEN** the export is refused and nothing is written

#### Scenario: A save fails over an earlier export
- **GIVEN** an earlier export at the chosen path
- **WHEN** the new export cannot be completed
- **THEN** the earlier file is unchanged and no other file is left behind

#### Scenario: Destination is not writable
- **WHEN** the chosen file cannot be written, for example because another program holds it open
- **THEN** the application says that the destination cannot be written

### Requirement: CSV import reads all catalog detail columns
CSV import SHALL read, besides the columns it already reads, year, language, location, description, media type, call number, recommended age, series and volume, under their German and English export headers. Headers accepted before SHALL keep working. A file without a column SHALL be imported as before for that detail.

#### Scenario: Import an export into an empty library
- **GIVEN** an unedited export of at most 16 MB, made in German or English
- **WHEN** it is imported into an empty library
- **THEN** every imported copy has the same inventory number and the same details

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

### Requirement: An update writes only readable values
When CSV import updates an existing copy, an empty or blank cell, a missing column or a value that cannot be read SHALL keep the stored value, for every detail.

#### Scenario: Update with empty cells
- **GIVEN** a DVD with year, location and series
- **WHEN** a row for its inventory number with empty cells for these and for media type is imported in update mode
- **THEN** it is still a DVD with the same year, location and series

#### Scenario: Update with invalid values
- **GIVEN** a copy with year 0 and recommended age 0
- **WHEN** a row for it with an invalid year, age and media type is imported in update mode
- **THEN** year, age and media type are unchanged

### Requirement: An import takes what was previewed
CSV import SHALL import exactly the content the preview was made from, whatever has happened to the file since.

#### Scenario: The file changes after the preview
- **GIVEN** staff have previewed a file
- **WHEN** the file is changed, keeping its size and time, and staff confirm the import
- **THEN** the previewed content is imported

### Requirement: The preview lists what an update can write
Before staff confirm an import in update mode, the preview SHALL name the details this file can overwrite, and say that empty or invalid cells change nothing.

#### Scenario: A file with a location column
- **WHEN** staff preview a file with inventory number, title and location and choose to update duplicates
- **THEN** title and location are listed as details that can be overwritten

### Requirement: Retired rows are skipped unless chosen
CSV import SHALL skip rows that have a retirement date and SHALL show their number before staff confirm. Staff SHALL be able to choose, off by default and again for every file, to import them; new copies from them are available and in the collection, and an existing retired copy stays retired.

#### Scenario: Default
- **GIVEN** an export with two retired copies
- **WHEN** it is imported into an empty library without changing the choice
- **THEN** the preview has shown two retired rows and neither is imported

#### Scenario: Import them
- **WHEN** staff choose to import retired rows
- **THEN** they are imported as available copies without retirement

#### Scenario: Update a retired copy
- **GIVEN** a retired copy
- **WHEN** staff choose to import retired rows and import its row in update mode
- **THEN** its details are updated and it stays retired

#### Scenario: Choose another file
- **GIVEN** staff chose to import retired rows
- **WHEN** they choose another file
- **THEN** the choice is off

### Requirement: An import does not restore state
CSV import SHALL NOT set status, retirement or retirement reason from a file and SHALL create no loans or covers. The export screen SHALL say so before staff export.

#### Scenario: Import copies that were lent or had a cover
- **GIVEN** an export with a copy on loan and a copy with a cover
- **WHEN** it is imported into an empty library
- **THEN** both are available copies without loan or cover

#### Scenario: Read the notice
- **WHEN** a staff member opens the CSV files screen
- **THEN** it says that an import does not restore status, retirement, loans or covers
