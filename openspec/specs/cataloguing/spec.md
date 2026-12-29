# cataloguing Specification

## Purpose

Let staff add media without duplicating them by accident and without typing again what the library already knows.

## Requirements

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

#### Scenario: Record gone
- **GIVEN** an ISBN notice naming a record that is no longer in the library
- **WHEN** a staff member chooses "Add another copy"
- **THEN** the application says that the record is no longer available and offers the way back to the catalog

### Requirement: The ISBN stays visible
Down to a window width of 701 px, the ISBN field of the catalog form and of new copies SHALL show all thirteen digits of an ISBN; the lookup button MAY move below it.

#### Scenario: Narrow window
- **GIVEN** a window 701 px wide in the German interface
- **WHEN** a staff member enters 13 digits for a new copy on an invoice
- **THEN** all of them are visible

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

### Requirement: A finishing save does not move staff
A save of the catalog form that finishes after staff left the form SHALL store the medium and SHALL NOT change what is shown.

#### Scenario: Left while saving
- **GIVEN** a save of another copy that has not finished
- **WHEN** a staff member opens Loans and the save then finishes
- **THEN** Loans stays on screen and the copy is stored

### Requirement: A saved copy is not offered for saving again
If another copy was saved but the list cannot be reloaded, the application SHALL say both, for as long as staff stay, and SHALL NOT offer to save it again.

#### Scenario: List cannot be reloaded
- **WHEN** another copy is saved and reloading the list fails
- **THEN** a message says that the copy was saved but the list could not be reloaded, and there is no save button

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

### Requirement: A copy can record where it belongs and for whom
The desktop catalog form SHALL let staff enter for each copy an optional call number (at most 50 characters), recommended minimum age (whole years from 0 to 99), series (at most 255 characters) and volume (at most 20 characters), in the selected language. Surrounding spaces SHALL be removed. Other copies SHALL NOT change.

#### Scenario: Enter the details
- **WHEN** a staff member saves a book with call number "Kri Lin", age 12, series "Kalle Blomquist" and volume "2"
- **THEN** the copy keeps all four, also after restarting the application

#### Scenario: Leave them empty
- **WHEN** a staff member saves a medium without any of the four
- **THEN** it is saved

#### Scenario: Age that is not allowed
- **WHEN** a staff member tries to save an age of 100, a negative age or an age with decimals
- **THEN** nothing is saved and the form keeps the input

#### Scenario: Volume that is no number
- **WHEN** a staff member saves the volume "3a"
- **THEN** the copy shows "3a"

#### Scenario: CSV update without these values
- **WHEN** a CSV import in update mode matches a copy with shelving details and supplies no values for them
- **THEN** the details stay as they were

### Requirement: The item page shows the shelving details that are filled
The desktop item page SHALL show the call number, recommended age, series and volume of a copy among its details when filled, and SHALL show nothing, not even a label, for an empty one.

#### Scenario: Some details filled
- **GIVEN** a copy with a call number and no age, series or volume
- **WHEN** a staff member opens it
- **THEN** the call number is shown and there is no entry for age, series or volume

#### Scenario: Age zero
- **GIVEN** a copy with the recommended age 0
- **WHEN** a staff member opens it
- **THEN** the age 0 is shown

### Requirement: The form suggests call numbers and series in use
The catalog form SHALL suggest, while staff type a call number or a series, values already recorded on copies in the current collection, and SHALL accept any other value. It SHALL NOT make up a call number.

#### Scenario: Reuse a series
- **GIVEN** a copy in the series "Die drei ???"
- **WHEN** a staff member types "Die" as the series of another medium
- **THEN** "Die drei ???" is offered and can be chosen

#### Scenario: New call number
- **WHEN** a staff member types a call number no copy has
- **THEN** it is saved as typed

### Requirement: A further copy keeps the shelving details
"Add another copy" SHALL take over the call number, recommended age, series and volume of the copy it starts from, and staff SHALL be able to change them before saving.

#### Scenario: Second copy of a volume
- **GIVEN** a copy with all four details
- **WHEN** a staff member chooses "Add another copy" on it
- **THEN** the form for the new copy holds the same four values

### Requirement: Several media can be edited at once
The desktop application SHALL let staff set the category, location, minimum age, series, or media type of all selected copies to one value per field, in one step. It SHALL change no other detail of them. Browser mode SHALL NOT offer this.

#### Scenario: Unify spellings of a category
- **GIVEN** selected copies with the categories "Krimi", "Krimis", and "krimi"
- **WHEN** a staff member sets the category to "Krimi" and confirms
- **THEN** all of them have the category "Krimi" and the same spine colour
- **AND** their title, inventory number, ISBN, status, origin, cover, and loans are unchanged

#### Scenario: Several fields at once
- **WHEN** a staff member sets location and minimum age for the selected copies and leaves the other fields unchanged
- **THEN** each copy has the new location and minimum age and keeps its own category, series, and media type

#### Scenario: Copy on loan
- **GIVEN** a selected copy that is on loan
- **WHEN** a staff member changes its location together with other copies
- **THEN** its location changes and it stays on loan to the same borrower with the same due date

#### Scenario: Retired copy
- **GIVEN** a retired copy
- **WHEN** a staff member views the retired media
- **THEN** it cannot be selected or edited together with others

#### Scenario: Browser mode
- **WHEN** a staff member opens the media list in browser mode
- **THEN** editing several media is not offered

### Requirement: Leaving unchanged differs from clearing
Each offered field SHALL start as "leave unchanged". Removing a value SHALL require the separate choice "clear", offered for category, location, minimum age, and series but not for media type. A field chosen to be set SHALL require a valid value; an empty value SHALL NOT clear it.

#### Scenario: Untouched field
- **GIVEN** selected copies with different locations
- **WHEN** a staff member sets only their category
- **THEN** every copy keeps its location

#### Scenario: Clear a field
- **WHEN** a staff member chooses "clear" for the location and confirms
- **THEN** the selected copies have no location

#### Scenario: Set without a value
- **WHEN** a staff member chooses to set the category and leaves the value empty or only spaces
- **THEN** they cannot continue

#### Scenario: Age zero
- **GIVEN** selected copies of which some have the minimum age 0 and some none
- **WHEN** a staff member reviews setting the minimum age to 0
- **THEN** only the copies without an age count as changing

#### Scenario: Nothing to change
- **WHEN** every field is left unchanged, or every selected copy already has the chosen values
- **THEN** nothing can be saved

#### Scenario: Series with volume numbers
- **GIVEN** selected copies with a series and a series volume
- **WHEN** a staff member sets or clears their series
- **THEN** each copy keeps its series volume

### Requirement: The effect is reviewed before saving
Before anything is saved, the application SHALL show how many selected copies will change, how many of those are currently not displayed, and for each chosen field the new value and the values it replaces with their number of copies. It SHALL state that the change cannot be undone. A review SHALL stay as it was read, also when the media are loaded anew meanwhile, and only what it shows SHALL be saved; only a refused change and entering the review again SHALL renew it.

#### Scenario: Hidden selected copies
- **GIVEN** twelve selected copies, of which the search hides five, and all twelve would change
- **WHEN** a staff member reviews the change
- **THEN** the review says that 12 media change and that 5 of them are not displayed

#### Scenario: Some already have the value
- **GIVEN** ten selected copies of which four already have the location "Regal 3"
- **WHEN** a staff member reviews setting the location to "Regal 3"
- **THEN** the review says that 6 of 10 selected media change

#### Scenario: Different values are replaced
- **GIVEN** selected copies with the categories "Krimis" (three), none (two), and "Thriller" (one)
- **WHEN** a staff member reviews setting the category to "Krimi"
- **THEN** the review lists "Krimis" with 3, no value with 2, and "Thriller" with 1 as replaced by "Krimi"

#### Scenario: The list is loaded anew during the review
- **GIVEN** an open review of two copies, of which one has been given another location since the list was loaded
- **WHEN** the list is loaded anew behind it and a staff member confirms
- **THEN** the review still shows what was read until then, no copy is changed, and the present values are shown for a new confirmation

#### Scenario: Go back or cancel
- **WHEN** a staff member goes back from the review, or cancels or presses Escape
- **THEN** nothing is saved and the selection is unchanged
- **AND** going back keeps what was chosen and entered

### Requirement: Editing several media is all or nothing
The application SHALL save the change to all selected copies or to none. It SHALL refuse the whole change if a selected copy no longer exists or has been retired, or if a value of a chosen field differs from what was reviewed, and SHALL say that nothing was changed.

#### Scenario: A copy vanished
- **GIVEN** a review of three copies of which one has since been deleted
- **WHEN** a staff member confirms
- **THEN** no copy is changed and staff are told that nothing was changed

#### Scenario: The review is out of date
- **GIVEN** a review of setting the location for three copies, one of which has since been given another location
- **WHEN** a staff member confirms
- **THEN** no copy is changed, staff are told that nothing was changed, and the review shows the present values

#### Scenario: The present values cannot be loaded
- **GIVEN** a change that was refused because the review was out of date
- **WHEN** the media cannot be loaded anew
- **THEN** that review cannot be confirmed, and no new one is shown until they can be loaded

#### Scenario: A value is not accepted
- **WHEN** a change contains a value that is not accepted for its field
- **THEN** no copy is changed

#### Scenario: After saving
- **WHEN** a change has been saved
- **THEN** the application says how many media were changed, the list shows the new values, and the selection is cleared

### Requirement: All shown media can be selected
The media list SHALL let staff add every currently displayed copy to the selection in one step, keeping copies already selected. Search and filters SHALL determine what is displayed.

#### Scenario: Select a filtered list
- **GIVEN** a list narrowed by search or filters to 14 copies, and one other copy already selected
- **WHEN** a staff member selects all shown
- **THEN** 15 copies are selected, one of them reported as not displayed

#### Scenario: Retired view
- **WHEN** a staff member opens the retired media
- **THEN** selecting all shown is not offered

### Requirement: Editing several media suggests values in use
When setting category, location, or series for several media, the application SHALL suggest the values that copies in the current collection have, each once and as written, and SHALL also accept a new value.

#### Scenario: Pick an existing spelling
- **GIVEN** media with the category "Kinderbuch"
- **WHEN** a staff member types "Kind" as the category for the selection
- **THEN** "Kinderbuch" is suggested and can be chosen by keyboard

#### Scenario: Enter a new value
- **WHEN** a staff member enters a location no medium has yet
- **THEN** it is accepted
