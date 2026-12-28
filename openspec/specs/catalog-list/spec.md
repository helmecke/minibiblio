# catalog-list Specification

## Purpose

Let library staff narrow and order the media list, so that they can find a fitting medium without knowing its title.

## Requirements

### Requirement: The media list can be filtered
The desktop media list SHALL offer filters for category, location, media type, language and suitable age, in all media and retired media. A medium SHALL be listed only if it satisfies every active filter, the availability filter and the search. Search matches SHALL be found and ranked only among media that pass the view and the filters. Category, location and language SHALL offer the values in use.

#### Scenario: Find a medium for a child
- **GIVEN** available and borrowed crime stories with different recommended ages
- **WHEN** a staff member chooses the category "Krimi", suitable for age 12 and only available media
- **THEN** only available crime stories recommended from 12 or younger are listed
- **AND** the list header shows their number

#### Scenario: Filter by location and media type
- **WHEN** a staff member chooses a location and the media type DVD
- **THEN** only DVDs at that location are listed

#### Scenario: Different spelling of a value
- **GIVEN** copies with the categories "Krimi" and "krimi "
- **WHEN** a staff member chooses the category filter
- **THEN** it offers one entry that lists both

#### Scenario: Browser mode
- **WHEN** a staff member opens the media list in browser mode
- **THEN** only the availability filter is offered

### Requirement: The age filter lists only media with a fitting age
With "suitable for age" set, the list SHALL contain only media whose recommended minimum age is at most that age. Media without a recommended age SHALL be hidden, and the list SHALL say how many are hidden only for that reason.

#### Scenario: Boundary
- **GIVEN** media recommended from 10, 12 and 14
- **WHEN** a staff member sets the age 12
- **THEN** the media recommended from 10 and 12 are listed

#### Scenario: Media without an age
- **GIVEN** two media without a recommended age and one recommended from 6
- **WHEN** a staff member sets the age 12
- **THEN** only the one from 6 is listed and the list says that two without an age are hidden

#### Scenario: Count only what the age alone hides
- **GIVEN** media without an age, of which some do not match the search, the category, availability or "Not borrowed for"
- **WHEN** a staff member sets an age
- **THEN** only those matching everything else are counted as hidden

#### Scenario: No age set
- **WHEN** the age field is empty
- **THEN** media with and without an age are listed

### Requirement: Active filters are visible and cleared together
While any filter of the list is active, the list SHALL show the chosen filters and one action that clears all of them, including availability, and keeps the search and the sort order. Setting or clearing a filter SHALL NOT move or narrow the filter controls or the search in a window at least 1366 pixels wide. After a filter changes, the list's summary SHALL be announced to assistive technology; typing a search SHALL NOT announce it.

#### Scenario: Clear all
- **GIVEN** a category, an age and only available media are chosen together with a search
- **WHEN** a staff member clears the filters
- **THEN** all three filters are off and the list shows all matches of the search

#### Scenario: Nothing matches
- **GIVEN** "Not borrowed for" is off
- **WHEN** search and filters leave no medium
- **THEN** the list says that nothing matches them and offers to clear the filters

#### Scenario: Nothing matches with "Not borrowed for"
- **GIVEN** "Not borrowed for" is on, alone or with other filters
- **WHEN** no medium matches
- **THEN** the list keeps that filter's explanation about newly added media and offers to clear the filters

#### Scenario: Turn off only "Not borrowed for"
- **GIVEN** "Not borrowed for" and a category are chosen and the list is sorted by title
- **WHEN** a staff member turns "Not borrowed for" off
- **THEN** the category stays chosen and the list stays sorted by title

#### Scenario: Return from a record
- **GIVEN** filters and a sort order are chosen
- **WHEN** a staff member opens a medium and goes back
- **THEN** they are unchanged

#### Scenario: Open Catalog again
- **GIVEN** filters and a sort order are chosen
- **WHEN** a staff member selects the Catalog sidebar entry
- **THEN** no filter is active and the list is in its standard order

### Requirement: The media list can be sorted
The desktop media list SHALL offer sorting by title, author, inventory number, call number, year, and series with volume, all ascending. It SHALL start with the standard order: the order in which media were added or, while "Not borrowed for" is on, longest unused first. Exact inventory number and ISBN matches SHALL stay first in every order.

#### Scenario: Standard order
- **WHEN** a staff member opens Catalog
- **THEN** media appear in the order in which they were added

#### Scenario: Series with volumes
- **GIVEN** volumes "10", "2" and "1" of one series
- **WHEN** a staff member sorts by series
- **THEN** they appear as 1, 2, 10

#### Scenario: Author by last name
- **GIVEN** media by "Astrid Lindgren" and "Michael Ende"
- **WHEN** a staff member sorts by author
- **THEN** the medium by Michael Ende comes first

#### Scenario: Missing values
- **WHEN** a staff member sorts by a detail some media do not have
- **THEN** those media come last

#### Scenario: Search while sorted
- **GIVEN** the list is sorted by title
- **WHEN** a staff member enters an exact inventory number that also occurs in other titles
- **THEN** the medium with that number is first and the other matches follow by title

#### Scenario: Replace longest unused first
- **GIVEN** the "Not borrowed for" filter is on
- **WHEN** a staff member sorts by title
- **THEN** the filtered media are ordered by title
- **AND** they stay ordered by title when the filter is turned off

#### Scenario: See what the order follows
- **WHEN** a staff member sorts by call number or series
- **THEN** each row shows the call number, or the series and volume, it has

### Requirement: Inventory numbers sort by year and number
Sorted by inventory number, numbers of the form number/year (digits, a slash and a year of one, two or four digits) SHALL come first, ordered by year and then number, and all other numbers SHALL follow in natural text order, in which digits count as numbers.

#### Scenario: Numbering restarts each year
- **GIVEN** the inventory numbers "100/25", "10/26" and "9/26"
- **WHEN** a staff member sorts by inventory number
- **THEN** they appear as "100/25", "9/26", "10/26"

#### Scenario: Numbers of another form
- **GIVEN** the inventory numbers "MB-10", "MB-9" and "3/26"
- **WHEN** a staff member sorts by inventory number
- **THEN** they appear as "3/26", "MB-9", "MB-10"

### Requirement: Filtering and sorting keep the selection
Changing a filter or the sort order SHALL keep the selected copies, and the application SHALL count those not displayed.

#### Scenario: Collect from two categories
- **GIVEN** one selected copy
- **WHEN** a staff member filters for another category and selects a second copy
- **THEN** two copies are selected, one of them reported as not displayed

### Requirement: Direct matches come before matches in additional details
Ordinary catalog search in the standard order, and the short pickers, SHALL list matches by title, author, inventory number, ISBN or borrower before matches that need call number, series, category, location or publisher, after exact matches. A chosen sort order, "Not borrowed for" and Loans SHALL keep their own order.

#### Scenario: Catalog search and pickers
- **GIVEN** a medium titled "Der Roman der Rose", added after many media of the category "Roman"
- **WHEN** a staff member searches for "Roman" in Catalog in the standard order, or while lending from a person page or picking a copy for an invoice
- **THEN** "Der Roman der Rose" comes before the media that match by category only

#### Scenario: Longest unused first
- **GIVEN** "Not borrowed for" is on and the sort is Standard
- **WHEN** a search matches an older unused copy by its location and a newer one by its title
- **THEN** the older unused copy comes first

#### Scenario: Loans
- **GIVEN** a loan matching by category that is due before a loan matching by title
- **WHEN** a staff member searches Loans for that word
- **THEN** the loan due earlier comes first
