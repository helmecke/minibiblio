# Spec Delta

## Purpose

Let library staff narrow and order the media list, so that they can find a fitting medium without knowing its title.

## ADDED Requirements

### Requirement: The media list can be filtered
The desktop media list SHALL offer filters for category, location, media type, language and suitable age, in all media and retired media. A medium SHALL be listed only if it satisfies every active filter, the availability filter and the search. Category, location and language SHALL offer the values in use.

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

#### Scenario: No age set
- **WHEN** the age field is empty
- **THEN** media with and without an age are listed

### Requirement: Active filters are visible and cleared together
While any filter of the list is active, the list SHALL show the chosen filters and one action that clears all of them, including availability, and keeps the search and the sort order.

#### Scenario: Clear all
- **GIVEN** a category, an age and only available media are chosen together with a search
- **WHEN** a staff member clears the filters
- **THEN** all three filters are off and the list shows all matches of the search

#### Scenario: Nothing matches
- **WHEN** search and filters leave no medium
- **THEN** the list says that nothing matches them and offers to clear the filters

#### Scenario: Return from a record
- **GIVEN** filters and a sort order are chosen
- **WHEN** a staff member opens a medium and goes back
- **THEN** they are unchanged

#### Scenario: Open Catalog again
- **GIVEN** filters and a sort order are chosen
- **WHEN** a staff member selects the Catalog sidebar entry
- **THEN** no filter is active and the list is in its standard order

### Requirement: The media list can be sorted
The desktop media list SHALL offer sorting by title, author, inventory number, call number, year, and series with volume, all ascending. It SHALL start with the standard order: the order in which media were added, or the order of an active filter that has its own.

#### Scenario: Standard order
- **WHEN** a staff member opens Catalog
- **THEN** media appear in the order in which they were added

#### Scenario: Inventory numbers count as numbers
- **GIVEN** the inventory numbers "9/26", "10/26" and "100/26"
- **WHEN** a staff member sorts by inventory number
- **THEN** they appear in that order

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

#### Scenario: Replace the order of another filter
- **GIVEN** the "Not borrowed for" filter is on
- **WHEN** a staff member sorts by title
- **THEN** the filtered media are ordered by title

#### Scenario: See what the order follows
- **WHEN** a staff member sorts by call number or series
- **THEN** each row shows the call number, or the series and volume, it has

### Requirement: Filtering and sorting keep the selection
Changing a filter or the sort order SHALL keep the selected copies, and the application SHALL count those not displayed.

#### Scenario: Collect from two categories
- **GIVEN** one selected copy
- **WHEN** a staff member filters for another category and selects a second copy
- **THEN** two copies are selected, one of them reported as not displayed

### Requirement: Direct matches come before matches in additional details
Without a chosen sort order, search results SHALL list media matching by title, author, inventory number, ISBN or borrower before media that match only with the help of call number, series, category, location or publisher. This SHALL apply wherever media are searched, after exact inventory number and ISBN matches.

#### Scenario: A word that is also a category
- **GIVEN** a medium titled "Der Roman der Rose" and many media of the category "Roman"
- **WHEN** a staff member searches for "Roman" while lending from a person page
- **THEN** "Der Roman der Rose" comes before the media that match by category only
