# collection-review Specification

## Purpose

Let library staff find the copies that have not been lent for a long time, so that the yearly review of the collection starts from a list.

## Requirements

### Requirement: Catalog offers a filter for copies not borrowed
The desktop application SHALL offer in the list of all media a filter "Not borrowed for" with periods of 1, 2, 3 and 5 years. It SHALL be off at first, with 3 years preselected. Browser mode and the retired view SHALL NOT offer it.

#### Scenario: Turn the filter on
- **WHEN** a staff member turns the filter on without choosing a period
- **THEN** the list shows the copies not borrowed for 3 years

#### Scenario: Change the period
- **GIVEN** a copy last lent two and a half years ago
- **WHEN** a staff member changes the period from 3 years to 2 years
- **THEN** the copy appears in the list

#### Scenario: Turn the filter off
- **GIVEN** no other filter or sort is active
- **WHEN** a staff member turns the filter off
- **THEN** the list shows all media in its usual order without the two date columns

#### Scenario: Browser mode and retired view
- **WHEN** a staff member opens the media list in browser mode or opens the retired view
- **THEN** no such filter is offered

### Requirement: Only copies unused for the whole period are listed
With the filter on, a copy is eligible only if it is not retired or on loan, was added before the period began and has no loan that began within it. The list SHALL show the eligible copies that also match the search and the other filters. A copy counts as added when its catalog record was created. Loans are counted by the day they began. A copy whose added date or any loan date cannot be read SHALL NOT be listed.

#### Scenario: Unreadable date
- **GIVEN** an old copy with a loan whose date cannot be read
- **WHEN** a staff member filters for 3 years
- **THEN** it is not listed

#### Scenario: Never lent and old enough
- **GIVEN** a copy added four years ago that was never lent
- **WHEN** a staff member filters for 3 years
- **THEN** it is listed

#### Scenario: Lent within the period
- **GIVEN** an old copy lent one year ago and returned
- **WHEN** a staff member filters for 3 years
- **THEN** it is not listed

#### Scenario: Recently added or imported
- **GIVEN** a copy created last month, by hand or by CSV import, that was never lent
- **WHEN** a staff member filters for 1 year
- **THEN** it is not listed

#### Scenario: Copy imported from a legacy export
- **GIVEN** a legacy export with a copy created five years ago and last lent four years ago
- **WHEN** a staff member imports it and filters for 3 years
- **THEN** the copy is listed with both dates from the export

#### Scenario: On loan or retired
- **GIVEN** an old copy on loan since four years ago and an old retired copy
- **WHEN** a staff member filters for 3 years
- **THEN** neither is listed

#### Scenario: Damaged or lost copy
- **GIVEN** old copies with the status damaged and lost that are not retired and were never lent
- **WHEN** a staff member filters for 3 years
- **THEN** both are listed with their status

### Requirement: The period is counted in local calendar days
The period SHALL begin on the local calendar date the chosen number of years before today. If today is 29 February and that year has none, it SHALL begin on 1 March. A copy added or lent on that date or later SHALL NOT be listed.

#### Scenario: On the first day of the period
- **GIVEN** today is 26 December 2026
- **WHEN** a staff member filters for 3 years
- **THEN** a copy last lent on 26 December 2023 is not listed
- **AND** a copy added and last lent on 25 December 2023 is listed

#### Scenario: Leap day
- **GIVEN** today is 29 February 2028
- **WHEN** a staff member filters for 1 year
- **THEN** a copy last lent on 28 February 2027 is listed and one last lent on 1 March 2027 is not
- **AND** the list names 1 March 2027 as the start of the period

### Requirement: The filtered list shows why a copy is listed
With the filter on, each row SHALL show the date of the last loan or "Never lent" and the date the copy was added. The list SHALL name the date the period began and say that only loans recorded in the application count.

#### Scenario: Dates in the rows
- **GIVEN** one listed copy lent twice and one never lent
- **WHEN** a staff member looks at the list
- **THEN** the first shows the date its later loan began and the second shows "Never lent", both with the date added

#### Scenario: Nothing to show
- **WHEN** the filter is on and no copy matches
- **THEN** the list says that nothing matches and that newly added or imported media appear only after the period has passed

### Requirement: Longest unused copies come first
With the filter on and no other sort order chosen, the list SHALL be ordered by the date a copy was last lent, or added if never lent, oldest first, and then by title. With a search, exact inventory number and ISBN matches SHALL still come first.

#### Scenario: Order
- **GIVEN** a copy added six years ago and never lent, one last lent five years ago and one added eight years ago and last lent four years ago
- **WHEN** a staff member filters for 3 years without choosing a sort order
- **THEN** they are listed in that order

### Requirement: The filter works with search and availability
The filter SHALL combine with the catalog search and the availability filter, so that a copy is shown only if it satisfies all of them.

#### Scenario: Search within the filtered list
- **GIVEN** the filter is on
- **WHEN** a staff member searches for an author
- **THEN** only that author's copies that are unused for the period are listed

#### Scenario: Only available
- **GIVEN** the filter is on and lists an available and a damaged copy
- **WHEN** a staff member turns on "Only available media"
- **THEN** only the available copy remains

#### Scenario: Return from a record
- **GIVEN** the filter is on with a period of 5 years
- **WHEN** a staff member opens a listed copy and goes back
- **THEN** the filter is still on with 5 years and the list is at the same position

#### Scenario: Open Catalog again
- **GIVEN** the filter is on
- **WHEN** a staff member selects the Catalog sidebar entry
- **THEN** the filter is off

### Requirement: Staff retire from the filtered list themselves
Listed copies SHALL be selectable and retirable with the same selection and retire dialog as in the unfiltered list. Turning the filter on or off or changing the period SHALL keep the selection. The application SHALL NOT retire or change any copy because of this filter.

#### Scenario: Retire listed copies
- **GIVEN** the filter is on
- **WHEN** a staff member selects two listed copies and confirms the retire dialog
- **THEN** both are retired and leave the list

#### Scenario: Selection is not displayed
- **GIVEN** a selected copy that was lent last month
- **WHEN** a staff member turns the filter on
- **THEN** the copy stays selected and is counted as not displayed

#### Scenario: Only looking
- **WHEN** a staff member turns the filter on and leaves Catalog without retiring
- **THEN** every copy is unchanged
