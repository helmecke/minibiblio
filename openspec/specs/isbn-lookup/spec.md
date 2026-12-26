# isbn-lookup Specification

## Purpose

Let staff complete a medium's details and cover from its ISBN instead of typing them, without losing what they typed and without depending on the internet.

## Requirements

### Requirement: Staff can look up a medium by ISBN
The desktop application SHALL offer a lookup beside the ISBN in the catalog form, for new and existing media. It SHALL run only when staff start it, for that one medium, and SHALL accept ISBNs with 10 or 13 digits, with or without spaces and hyphens.

#### Scenario: Look up a new medium
- **GIVEN** a new medium with only a known ISBN entered
- **WHEN** a staff member starts the lookup
- **THEN** the found title, author, publisher, year and language appear in the form

#### Scenario: Look up an existing medium
- **WHEN** a staff member edits a medium with a known ISBN and starts the lookup
- **THEN** its empty fields are filled in the form

#### Scenario: Invalid ISBN
- **WHEN** a staff member starts the lookup with an ISBN of the wrong length or with a wrong check digit
- **THEN** a message says that the ISBN is not valid and no request is sent

#### Scenario: Enter an ISBN without a lookup
- **WHEN** a staff member types an ISBN and saves without starting the lookup
- **THEN** the medium is saved as typed and no request is sent

### Requirement: The lookup keeps what staff entered
The lookup SHALL fill only empty fields. Where a field holds a different value, it SHALL keep that value and offer the found one beside it, to be taken over with one action. The preset language of a new medium SHALL count as empty until staff change it.

#### Scenario: Different value
- **GIVEN** the author field holds "Rowling" and the lookup finds "J. K. Rowling"
- **WHEN** the lookup finishes
- **THEN** the field still holds "Rowling" and "J. K. Rowling" is offered beside it

#### Scenario: Take over an offered value
- **WHEN** a staff member takes over an offered value
- **THEN** the field holds the found value and the offer disappears

#### Scenario: Same value
- **WHEN** a found value equals the entered one
- **THEN** nothing is offered for that field

#### Scenario: Preset language
- **GIVEN** a new medium whose preset language was not changed
- **WHEN** the lookup finds another language
- **THEN** the language field holds the found language

#### Scenario: Typing during the lookup
- **WHEN** a staff member fills an empty field while the lookup is running
- **THEN** the typed value stays and a different found value is offered

### Requirement: The lookup leaves genre, description and location to staff
The lookup SHALL NOT fill or offer a genre, a description or a location.

#### Scenario: Source supplies subjects and a description
- **WHEN** a source supplies subject groups or a description for the medium
- **THEN** the genre, description and location fields stay as they were and nothing is offered for them

### Requirement: Found details are kept only by saving
Details and covers found by a lookup SHALL become part of the library only when staff save the form. They SHALL count as unsaved input.

#### Scenario: Cancel after a lookup
- **WHEN** a staff member cancels the form after a lookup
- **THEN** the library is unchanged

#### Scenario: Leave by the search shortcut
- **WHEN** a staff member uses the catalog search shortcut after a lookup changed the form
- **THEN** the application asks before discarding the input

### Requirement: The lookup combines two catalogues
The lookup SHALL use the German National Library and Open Library. For each detail it SHALL prefer the German National Library and use Open Library where the former has none. One source failing SHALL NOT prevent using the other.

#### Scenario: Medium known to one source
- **GIVEN** an English edition that only Open Library knows
- **WHEN** a staff member looks it up
- **THEN** its details are taken from Open Library

#### Scenario: One source fails
- **WHEN** one source fails and the other finds the medium
- **THEN** the found details are used
- **AND** a message says that one source could not be reached

#### Scenario: Several titles share the ISBN
- **WHEN** a source lists different titles under the ISBN
- **THEN** one of them is used and a message asks staff to check the details

### Requirement: A lookup without a result does not hold up work
When a lookup finds nothing or fails, the application SHALL say which of the two happened, in the selected language, and SHALL leave the form as it was. Staff SHALL be able to type and save while a lookup runs. A lookup SHALL end after at most 15 seconds.

#### Scenario: Unknown ISBN
- **WHEN** both sources answer and neither knows the ISBN
- **THEN** a message says that nothing was found and the entered values stay

#### Scenario: No internet connection
- **WHEN** a staff member starts a lookup on a computer without an internet connection
- **THEN** a message says that the sources could not be reached and the medium can still be saved

#### Scenario: Slow source
- **WHEN** a source has not answered within 15 seconds
- **THEN** the lookup ends and is treated as if that source had failed

#### Scenario: Late result
- **WHEN** the ISBN was changed or the form was closed before the lookup finished
- **THEN** its result is ignored

### Requirement: Internet requests are limited to lookups and covers
The application SHALL contact only the German National Library, Open Library and the archive that delivers Open Library's covers, and only for a started lookup or to display a cover that is not stored. Requests SHALL contain the ISBN or the address the source gave for it, and no other library data.

#### Scenario: Work without a lookup
- **GIVEN** a library without covers from the German National Library
- **WHEN** staff start the application, lend, return and edit media without a lookup
- **THEN** no internet request is made

#### Scenario: Look up a medium
- **WHEN** a staff member looks up a medium that is on loan
- **THEN** the requests name the ISBN and contain no title, borrower, catalog ID or other library data

#### Scenario: Redirect to another address
- **WHEN** a source redirects a request to an address outside the permitted services
- **THEN** that address is not contacted and the source counts as failed
