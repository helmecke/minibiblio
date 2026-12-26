# acquisitions Specification

## Purpose

Record where library copies come from, keep the media budget, and report a calendar year to people outside the library.

## Requirements

### Requirement: Acquisitions is a desktop management tool in both languages
The desktop application SHALL provide the module "Acquisitions" (German "Erwerbung") under Management, with every visible text, including errors, warnings and confirmations, in the selected language. Browser mode SHALL NOT offer its functions.

#### Scenario: Use the module in German
- **GIVEN** German is selected
- **WHEN** a staff member opens "Erwerbung" from Management
- **THEN** its texts are shown in German

#### Scenario: Browser mode
- **WHEN** a staff member opens Acquisitions in browser mode
- **THEN** the application states that it is available in the desktop application only

### Requirement: A purchase is recorded as a whole invoice
The application SHALL record a supplier, an invoice date, one or more items each with the price paid including VAT, and shipping in one save, and SHALL show the total as the sum of the item prices and shipping. An invoice SHALL be saved completely or not at all.

#### Scenario: Record an invoice
- **WHEN** a staff member saves an invoice with two items priced 12.99 and 7.50 and shipping of 3.95
- **THEN** the invoice is stored with a total of 24.44 euro

#### Scenario: Invalid invoice
- **WHEN** a staff member saves an invoice without a supplier, date or item, or with a negative or malformed amount
- **THEN** the invoice is rejected and no invoice, copy or catalog number is created

### Requirement: Invoice items are new or existing copies
An item added to an invoice SHALL be either a copy created while entering it, which receives the next catalog ID, or an existing copy that is not retired and has no recorded origin. Copies already on an invoice SHALL stay valid when it is saved again, retired or not.

#### Scenario: Create a copy with the invoice
- **WHEN** a staff member saves an invoice containing a new item
- **THEN** the copy appears in the catalog as available with the next catalog ID

#### Scenario: Pick an existing copy
- **GIVEN** an existing copy with no recorded origin
- **WHEN** a staff member saves it on an invoice
- **THEN** no new copy is created and the copy's origin is that invoice

#### Scenario: Copy already has an origin
- **GIVEN** a copy that is on an invoice or recorded as donated
- **WHEN** a staff member tries to add it to another invoice
- **THEN** the invoice is rejected

#### Scenario: Add a retired copy
- **WHEN** a staff member tries to add a retired copy to an invoice
- **THEN** the invoice is rejected

#### Scenario: Correct an invoice holding a retired copy
- **GIVEN** an invoice in an open year with a copy that has since been retired
- **WHEN** a staff member corrects the shipping and saves the invoice
- **THEN** the correction is saved and the copy stays on the invoice and retired

### Requirement: Donated media are recorded on the copy
The application SHALL record donated media that enter the collection with a donation date and an optional donor name, for new copies or existing copies that are not retired and have no recorded origin. A donated copy SHALL have no price and SHALL NOT change the budget.

#### Scenario: Record donated media
- **WHEN** a staff member records one new and one existing copy as donated, with a date and no donor name
- **THEN** both copies show the donation as their origin
- **AND** the balance is unchanged

#### Scenario: Copy cannot be donated
- **WHEN** a staff member tries to record a retired copy, or a copy that already has an origin, as donated
- **THEN** it is rejected

### Requirement: The catalog record shows the origin of a copy
Each catalog record SHALL show its origin: purchased with supplier, invoice date and price; donated with date and donor name if recorded; or "not recorded". Existing and CSV-imported media SHALL be "not recorded" until staff add an origin.

#### Scenario: Purchased copy
- **GIVEN** a copy on an invoice
- **WHEN** a staff member opens its catalog record
- **THEN** the supplier, invoice date and price paid are shown

#### Scenario: Imported copy
- **GIVEN** a copy imported from CSV
- **WHEN** a staff member opens its catalog record
- **THEN** its origin is shown as not recorded

### Requirement: The budget is one running balance in euro
The application SHALL keep one balance exact to the cent: the opening balance plus fixed funding, money donations and supplier refunds, minus invoices including shipping. It SHALL show each of these four incoming and outgoing kinds with its own total, the opening balance separately, and SHALL count nothing else.

#### Scenario: Exact balance
- **GIVEN** an opening balance of 100.00, funding of 0.10 and 0.20, and an invoice of 100.29 including shipping
- **WHEN** a staff member views the budget
- **THEN** the balance is 0.01 euro

#### Scenario: Retired media that were sold
- **WHEN** a staff member retires a copy with the reason "sold"
- **THEN** the balance is unchanged

### Requirement: Money entries are recorded individually
The application SHALL let staff record fixed funding, supplier refunds and money donations with a date, a positive amount and an optional note, and for money donations an optional donor name.

#### Scenario: Record a money donation
- **WHEN** a staff member records a money donation of 50.00 with a donor name
- **THEN** the balance rises by 50.00 and the donation total includes it

### Requirement: Record dates are between 1900 and today
The application SHALL accept the date of an invoice, money entry including the opening balance, donation or retirement only from 1900-01-01 to the current local date, both included.

#### Scenario: Boundaries
- **WHEN** a staff member saves a record dated 1900-01-01 or today
- **THEN** the date is accepted

#### Scenario: Outside the range
- **WHEN** a staff member saves a record dated 1899-12-31 or tomorrow
- **THEN** it is rejected with a message about the date

### Requirement: There is one dated opening balance
The application SHALL accept one opening balance with a date; it may be negative or zero. Money entries and invoices dated before that date SHALL be kept and marked as not counted in the balance. Those dated on or after it SHALL be counted.

#### Scenario: Second opening balance
- **GIVEN** an opening balance exists
- **WHEN** a staff member tries to add another
- **THEN** it is rejected

#### Scenario: Old invoice for an existing copy
- **GIVEN** an opening balance dated 1 March
- **WHEN** a staff member records an invoice dated in February for an existing copy
- **THEN** the copy shows the invoice as its origin
- **AND** the invoice is marked as not counted and the balance is unchanged

### Requirement: The opening balance is fixed while a year is closed
Because its date decides which records count in every year, the application SHALL add, change or delete the opening balance only while no year is closed, whatever its date.

#### Scenario: Add an opening balance after closing
- **GIVEN** 2026 is closed and there is no opening balance
- **WHEN** a staff member tries to add an opening balance dated 2027
- **THEN** it is rejected with a message that all closed years must be reopened first
- **AND** the balances and summary of 2026 are unchanged

#### Scenario: Change or delete it after closing
- **GIVEN** a closed year and an opening balance
- **WHEN** a staff member tries to change its date or amount, or delete it
- **THEN** it is rejected

#### Scenario: After reopening
- **WHEN** every closed year has been reopened
- **THEN** the opening balance can be changed again

### Requirement: A negative balance warns without blocking
The application SHALL warn while the balance is negative and SHALL NOT refuse any entry because of the balance.

#### Scenario: Overspend
- **GIVEN** a balance of 10.00
- **WHEN** a staff member saves an invoice of 15.00
- **THEN** the invoice is saved and a warning shows the balance of -5.00

### Requirement: Entries in open years can be corrected
While the affected year is open, the application SHALL let staff edit and delete invoices, money entries other than the opening balance, and donation records. Removing a copy from an invoice, deleting an invoice or removing a donation record SHALL keep the copy and set its origin to "not recorded".

#### Scenario: Delete an invoice
- **GIVEN** an invoice in an open year
- **WHEN** a staff member confirms its deletion
- **THEN** the invoice and its files are removed, its copies remain without a recorded origin, and the balance is recalculated

### Requirement: Invoices can carry files
The application SHALL let staff attach several files of any type, each at most 20 MB, to an invoice, list them by name and size, and remove them. Files SHALL be stored in the library itself.

#### Scenario: Attach files
- **WHEN** a staff member attaches two files to an invoice
- **THEN** both are listed with the invoice after the application is reopened, also if the original files are gone

#### Scenario: File too large
- **WHEN** a staff member selects a file larger than 20 MB
- **THEN** the application reports the limit and attaches none of the selected files

### Requirement: Invoice files are opened safely
The application SHALL open PDF, PNG, JPEG, GIF, WebP, BMP and TIFF files directly. Every file SHALL be savable to a location the staff member chooses. The application SHALL NOT launch any other file type.

#### Scenario: Open a PDF
- **WHEN** a staff member opens an attached PDF
- **THEN** it is shown in the computer's PDF application

#### Scenario: The computer cannot open it
- **WHEN** the computer reports that it cannot open an attached file
- **THEN** the application shows an error

#### Scenario: Other file type
- **GIVEN** an attached program or document of another type
- **WHEN** a staff member views it on the invoice
- **THEN** only saving a copy is offered, and saving does not launch it

#### Scenario: Save over the library
- **WHEN** a staff member chooses the library file itself as the place to save an attached file
- **THEN** saving is refused and the library is unchanged

### Requirement: A yearly summary can be saved as PDF
The application SHALL save for a chosen calendar year a PDF in the selected language with opening and closing balance, a total per kind, and lists of invoices, money entries, donated items and retired items. An invoice belongs to the year of its invoice date; the other records to the year of their own date.

#### Scenario: Summarize a year
- **GIVEN** records dated in two different years
- **WHEN** a staff member saves the summary for one year
- **THEN** it lists only that year's records
- **AND** opening balance plus incoming totals minus the invoice total equals the closing balance

#### Scenario: Year containing the opening balance
- **GIVEN** an opening balance dated in the chosen year
- **WHEN** the summary is saved
- **THEN** that amount is the opening balance, with its date, and invoices and money entries before that date are marked as not counted

#### Scenario: Year before the opening balance
- **WHEN** the summary is saved for a year before the opening balance's year
- **THEN** it states that there is no balance for that year, shows no totals per kind and no opening or closing balance, and lists the records

#### Scenario: Save over the library
- **WHEN** a staff member chooses the library file itself as the place to save the summary
- **THEN** saving is refused and the library is unchanged

### Requirement: The summary lists name the items
The lists SHALL show: per invoice its date, supplier, each item's catalog ID, title and price, shipping and total; per money entry other than the opening balance its date, kind and amount; per donated item date, catalog ID and title; per retired item date, catalog ID, title and reason. Invoices and money entries that are not counted SHALL be marked.

#### Scenario: Items of an invoice
- **GIVEN** an invoice with two items
- **WHEN** the summary of its year is saved
- **THEN** both items appear under it with catalog ID, title and price, together with its date, supplier, shipping and total

### Requirement: The yearly summary never discloses donors
The yearly summary SHALL NOT contain donor names, free-text notes or attached files.

#### Scenario: Donors and notes exist
- **GIVEN** a year with money and media donations that have donor names, and records with notes
- **WHEN** the summary is saved
- **THEN** the PDF text contains the donations and records but none of the donor names or notes

### Requirement: Finished years close in order
The application SHALL let staff close a finished calendar year. Years SHALL close in order, starting with the earliest year that has an acquisitions record. A closed year and all earlier years are locked.

#### Scenario: Close the next year
- **GIVEN** the earliest records are two years before the current year
- **WHEN** a staff member opens year closing
- **THEN** only that earliest year can be closed, and the following year after it

#### Scenario: Current year
- **WHEN** the next year in order is the current year
- **THEN** it cannot be closed

### Requirement: Closed years are locked in every edit path
The application SHALL reject every addition, change or deletion of money entries, invoices and their files, donated-media records and retirements dated in a closed year, including moving a record into or out of one. Reading, opening and saving files, and saving yearly summaries SHALL remain available.

#### Scenario: Change a locked record
- **GIVEN** a closed year
- **WHEN** a staff member tries to add, edit or delete a record of that year, attach or remove its invoice files, or undo a retirement of that year
- **THEN** the change is rejected with a message that the year is closed

#### Scenario: Invoice arrives late
- **GIVEN** a closed year
- **WHEN** a staff member enters an invoice dated in that year
- **THEN** it is rejected until the year is reopened

#### Scenario: Catalog details of a counted copy
- **GIVEN** a copy counted in a closed year
- **WHEN** a staff member edits its title or location
- **THEN** the edit is saved in the catalog

### Requirement: A closed year's summary does not change
The summary of a closed year SHALL keep the content it had when the year was closed, whatever is changed afterwards, including catalog titles, which stay editable. Only the language of its labels follows the selection. Reopening the year SHALL discard the kept content.

#### Scenario: Title changed after closing
- **GIVEN** a closed year whose summary lists a copy
- **WHEN** a staff member changes the copy's title, by editing or by CSV import
- **THEN** the catalog shows the new title and the closed year's summary shows the old one

#### Scenario: Work in an open year
- **GIVEN** a closed year
- **WHEN** staff add, correct, delete or retire in an open year
- **THEN** the closed year's summary is unchanged

#### Scenario: Reopen and close again
- **GIVEN** a title changed after closing
- **WHEN** the year is reopened and closed again
- **THEN** its summary shows the new title

### Requirement: Closed years are reopened latest first
The application SHALL let staff deliberately reopen only the latest closed year, after a confirmation.

#### Scenario: Reopen
- **GIVEN** two closed years
- **WHEN** a staff member confirms reopening the later one
- **THEN** its records can be changed again and the earlier year stays closed

### Requirement: New copies can be completed by ISBN lookup
The invoice and donation forms SHALL offer the ISBN lookup for each new copy, with the same rules as in the catalog form. They SHALL show the found publisher, year and cover, and the created copy SHALL have them.

#### Scenario: Record a purchase with a lookup
- **GIVEN** an invoice with a new copy for which only a known ISBN and the price are entered
- **WHEN** a staff member looks it up and saves the invoice
- **THEN** the new catalog record has the found title, author, publisher, year, language and cover

#### Scenario: Record a donation with a lookup
- **WHEN** a staff member looks up a new copy in the donation form and saves
- **THEN** the new catalog record has the found details and cover, and its origin is the donation

#### Scenario: Several new copies
- **GIVEN** an invoice with two new copies
- **WHEN** a staff member looks up one of them
- **THEN** only that copy is filled and the prices stay as entered

#### Scenario: Invoice is rejected
- **WHEN** an invoice with looked-up copies is rejected on saving
- **THEN** no copy or cover is stored and the found details stay in the form
