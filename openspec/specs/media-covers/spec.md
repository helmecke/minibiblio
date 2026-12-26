# media-covers Specification

## Purpose

Show media by their cover, from a source that permits it or from the library's own pictures, and define which covers are kept in the library.

## Requirements

### Requirement: A lookup also finds the cover
A lookup SHALL look for a cover by ISBN, first at Open Library and, only if that has none, at the German National Library. It SHALL show the found cover in the form before saving. If the medium already has a cover, that one SHALL stay and the found one SHALL be offered.

#### Scenario: Cover at Open Library
- **WHEN** a staff member looks up a medium without a cover and Open Library has one
- **THEN** the form shows that cover, and after saving the medium has it

#### Scenario: Cover only at the German National Library
- **WHEN** Open Library has no cover and the German National Library has one
- **THEN** the form shows the cover of the German National Library

#### Scenario: Medium already has a cover
- **GIVEN** a medium with an own picture as its cover
- **WHEN** a lookup finds a cover
- **THEN** the own picture stays and the found cover is offered

#### Scenario: Details without a cover
- **WHEN** a lookup finds details but no cover
- **THEN** the details are used and the medium stays without a cover

### Requirement: Open Library covers and own pictures are stored
A saved cover from Open Library or from a picture file SHALL be stored in the library and shown without an internet connection.

#### Scenario: View a stored cover offline
- **GIVEN** a medium saved with an Open Library cover
- **WHEN** a staff member opens it on a computer without an internet connection
- **THEN** its cover is shown

### Requirement: German National Library covers are never stored
For a cover from the German National Library the application SHALL keep only the reference to it and SHALL load the picture from the internet for display. It SHALL NOT write the picture to the library, a backup or any other file.

#### Scenario: Display and close
- **GIVEN** a medium with a cover from the German National Library
- **WHEN** a staff member views it, makes a backup and closes the application
- **THEN** neither the library, the backup nor the application's data folder contains the picture

#### Scenario: Cover cannot be loaded
- **WHEN** the picture cannot be loaded, for example without an internet connection
- **THEN** the medium shows its coloured spine and no error or broken picture

#### Scenario: Scroll the media list
- **GIVEN** a long media list with many covers from the German National Library
- **WHEN** a staff member opens the list
- **THEN** only the pictures of rows that come into view are requested

### Requirement: Staff can choose an own picture
The catalog form SHALL let staff choose a JPEG, PNG or WebP file of up to 20 MB as the cover, for every type of medium and without an ISBN. The picture SHALL be shown upright and stored in a size suited to display, without the additional information the file contains, such as a location.

#### Scenario: Cover for a game
- **WHEN** a staff member chooses a picture file for a game without an ISBN and saves
- **THEN** the game shows that picture as its cover

#### Scenario: Photo from a phone
- **GIVEN** a photo taken in portrait format that contains the place where it was taken
- **WHEN** a staff member saves it as a cover
- **THEN** it is shown upright and the stored picture does not contain the place

#### Scenario: Unsuitable file
- **WHEN** a staff member chooses a file that is too large or is not a readable picture of these formats
- **THEN** a message says so and the previous cover stays

### Requirement: Staff can remove a cover
The catalog form SHALL let staff remove a medium's cover. The removal SHALL take effect on saving.

#### Scenario: Remove a wrong cover
- **WHEN** a staff member removes the cover of a medium and saves
- **THEN** the medium shows its coloured spine again

#### Scenario: Cancel the removal
- **WHEN** a staff member removes the cover and cancels the form
- **THEN** the medium still has its cover

### Requirement: Each medium has its own cover
A cover SHALL belong to one medium. Changing it SHALL NOT change other copies with the same ISBN, and deleting the medium SHALL delete its cover.

#### Scenario: Two copies of one book
- **GIVEN** two copies with the same ISBN, both without a cover
- **WHEN** a staff member saves a cover for one of them
- **THEN** the other stays without a cover

#### Scenario: Delete a medium
- **WHEN** a staff member deletes a medium with a cover
- **THEN** the medium and its cover are removed from the library
