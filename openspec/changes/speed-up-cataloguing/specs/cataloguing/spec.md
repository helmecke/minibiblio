# Spec Delta

## Purpose

Let staff add media without duplicating them by accident and without typing again what the library already knows.

## ADDED Requirements

### Requirement: Adding a medium names copies with the same ISBN
While a medium is added, the desktop application SHALL name every copy in the catalog with the entered ISBN, with title, inventory number, and current status, in the selected language. Spaces and hyphens SHALL NOT matter, and an ISBN-10 SHALL equal its ISBN-13. The notice SHALL appear without a lookup, a save, or an internet connection, and SHALL never prevent saving.

#### Scenario: ISBN already in the catalog
- **GIVEN** a book with the ISBN "978-3-551-55167-2" in the catalog, on loan
- **WHEN** a staff member enters "9783551551672" in the add form
- **THEN** its title, inventory number, and the status "on loan" are shown

#### Scenario: ISBN-10 and ISBN-13
- **GIVEN** a copy stored with the ISBN "3551551677"
- **WHEN** a staff member enters "978-3-551-55167-2" for a new medium
- **THEN** that copy is named

#### Scenario: Retired copy
- **GIVEN** two copies with one ISBN, one of them retired
- **WHEN** a staff member enters the ISBN for a new medium
- **THEN** both are named and the retired one is shown as retired

#### Scenario: Save all the same
- **GIVEN** the notice is shown
- **WHEN** a staff member saves the medium
- **THEN** it is saved as a new copy with its own inventory number, without a further question

#### Scenario: Unknown or incomplete ISBN
- **WHEN** the entered ISBN matches no copy or is not complete
- **THEN** no notice is shown

#### Scenario: Edit an existing medium
- **WHEN** a staff member edits a medium whose ISBN another copy shares
- **THEN** no notice is shown

### Requirement: New copies on invoices and donations name copies with the same ISBN
The same notice SHALL appear for each new copy on an invoice or donation form. It SHALL NOT change the form or prevent saving it.

#### Scenario: Buy a title the library has
- **GIVEN** a copy with a certain ISBN in the catalog
- **WHEN** a staff member enters that ISBN for a new copy on an invoice
- **THEN** the existing copy is named with title, inventory number, and status, without "Add another copy", and the invoice can be saved

#### Scenario: Donated title the library has
- **GIVEN** a copy with a certain ISBN in the catalog
- **WHEN** a staff member enters that ISBN for a new copy on a donation
- **THEN** the existing copy is named without "Add another copy", and the donation can be saved

### Requirement: Staff can add another copy of a medium
The desktop application SHALL offer "Add another copy" on the item page in Catalog, also of a retired copy, and in the ISBN notice of an add form not yet filled from a record. It SHALL open the add form filled from the record, naming the inventory number it was filled from. Nothing SHALL be stored until staff save. From the notice it SHALL take the named copy last added to this library that is not retired, or else the retired one last added.

#### Scenario: From the item page
- **WHEN** a staff member chooses "Add another copy" on a record and saves
- **THEN** the library has a second record with its own new inventory number and the first is unchanged

#### Scenario: From the notice
- **GIVEN** an add form in which only the ISBN of a known medium is entered
- **WHEN** a staff member chooses "Add another copy" in the notice
- **THEN** the form holds the details of the existing record

#### Scenario: Cancel
- **WHEN** a staff member cancels the form of another copy
- **THEN** no record is added

#### Scenario: Browser mode
- **WHEN** a staff member opens a record in browser mode
- **THEN** "Add another copy" is not offered

### Requirement: The notice offers no copy where a form would be lost
Invoice and donation lines, and an add form already filled from a record, SHALL show the notice without "Add another copy".

#### Scenario: Form already filled from a record
- **GIVEN** the form of another copy, whose ISBN notice names copies
- **WHEN** a staff member looks at the notice
- **THEN** it offers no "Add another copy"

### Requirement: Filling from the notice asks before dropping input
Before "Add another copy" in the notice replaces a form in which staff entered anything besides the ISBN, or while a chosen cover file is still being read, the application SHALL ask. Declining SHALL keep the form and continue reading the file.

#### Scenario: Input would be replaced
- **GIVEN** an add form with a typed location and the ISBN notice
- **WHEN** a staff member chooses "Add another copy"
- **THEN** the application asks before replacing the input, and declining keeps the form as it was

#### Scenario: Cover file still being read
- **GIVEN** an add form with only the ISBN entered and a just chosen cover file still being read
- **WHEN** a staff member chooses "Add another copy" and declines
- **THEN** the form keeps the ISBN and then shows the chosen picture

### Requirement: Another copy takes over details but no history
The form of another copy SHALL hold the record's title, author, ISBN, publisher, year, language, description, type, category, and location, all editable. The new copy SHALL have its own inventory number, without loans, return notes, origin, or retirement. Its status SHALL default to available, and staff can change it before saving.

#### Scenario: Source on loan and purchased
- **GIVEN** a copy that is on loan and listed on an invoice
- **WHEN** a staff member adds another copy of it
- **THEN** the new copy is available, has no loan history, and has no recorded origin

#### Scenario: Change the default status
- **WHEN** a staff member sets the status of another copy to damaged and saves
- **THEN** the new copy is damaged and the first one keeps its status

#### Scenario: Retired source
- **GIVEN** a retired copy
- **WHEN** a staff member adds another copy of it
- **THEN** the new copy is part of the current collection and not retired

### Requirement: Another copy takes over the cover
The form of another copy SHALL show the record's cover, which staff can remove or replace before saving. The new copy SHALL get a cover of its own. Of a cover from the German National Library only the reference SHALL be taken over, and its picture SHALL NOT be stored.

#### Scenario: Stored cover
- **GIVEN** a copy with an own picture as its cover
- **WHEN** a staff member adds another copy and later removes the first copy's cover
- **THEN** the new copy still shows the picture

#### Scenario: Cover of the German National Library
- **GIVEN** a copy with a cover from the German National Library
- **WHEN** a staff member adds another copy and makes a backup
- **THEN** the new copy shows that cover from the internet and the backup holds no picture of it

#### Scenario: Remove before saving
- **WHEN** a staff member removes the cover in the form of another copy and saves
- **THEN** the new copy has no cover and the first one keeps its cover

### Requirement: Saving another copy opens the new record
After saving another copy, the application SHALL open the new copy's item page, which shows its inventory number.

#### Scenario: Read off the new number
- **WHEN** a staff member saves another copy
- **THEN** the item page of the new copy is shown with its own inventory number

### Requirement: Category and location suggest values in use
In the catalog form, the category and location fields SHALL offer the values that media in the current collection already have, each once and as written. Staff SHALL be able to type any other value. Different spellings SHALL stay separate.

#### Scenario: Choose a location
- **GIVEN** media with the locations "Regal 1" and "Regal 2"
- **WHEN** a staff member starts typing in the location field
- **THEN** the matching locations are offered and choosing one fills the field

#### Scenario: New value
- **WHEN** a staff member types a category that no medium has and saves
- **THEN** it is saved as typed and offered for the next medium

#### Scenario: Different spellings
- **GIVEN** media with the categories "Krimi" and "krimi"
- **WHEN** a staff member opens the category suggestions
- **THEN** both are offered and no record is changed

#### Scenario: Value only on retired copies
- **GIVEN** a location that only retired copies have
- **WHEN** a staff member opens the location suggestions
- **THEN** it is not offered

### Requirement: A new medium is preset to the interface language
The catalog form SHALL preset the language of a new medium to German in the German interface and to English in the English one. Another copy SHALL keep the language of its record instead.

#### Scenario: German interface
- **WHEN** a staff member opens the add form in the German interface and saves a title only
- **THEN** the medium's language is "German"

#### Scenario: Lookup replaces the preset
- **GIVEN** a new medium in the German interface whose language was not changed
- **WHEN** a lookup finds an English edition
- **THEN** the language field holds "English"
