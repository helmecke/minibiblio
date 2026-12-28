# Spec Delta

## ADDED Requirements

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
