# Spec Delta

## Purpose

Let staff take copies out of the collection without losing their history, and protect copies that records depend on from deletion.

## ADDED Requirements

### Requirement: Staff can retire copies
The application SHALL let staff retire one or several copies at once with one date, one reason (worn out, outdated, lost, sold, given away, other) and an optional note. Either all selected copies are retired or none.

#### Scenario: Retire several copies
- **WHEN** a staff member retires two copies as outdated
- **THEN** both are retired with that date and reason

#### Scenario: One selected copy is on loan
- **GIVEN** two selected copies of which one is on loan
- **WHEN** a staff member retires them
- **THEN** the action is rejected and neither copy is retired

#### Scenario: Lost copy
- **GIVEN** a copy with the status "lost" that is not retired
- **WHEN** a staff member views the catalog
- **THEN** the copy is still part of the current collection

### Requirement: Retired copies leave the current collection
A retired copy SHALL appear only in the separate "retired" view of the shared media workspace, with its date and reason, and SHALL NOT appear in or be found from the other media views. Its loan history SHALL remain on the record and in reports.

#### Scenario: Search after retiring
- **GIVEN** a retired copy
- **WHEN** a staff member searches the view of all media for its catalog ID
- **THEN** it is not found, and it is found in the retired view

#### Scenario: History of a retired copy
- **WHEN** a staff member opens a retired copy that was borrowed before
- **THEN** its loan history is shown

### Requirement: Retired copies cannot circulate
The application SHALL NOT allow a retired copy to be borrowed or its status to be changed. Its other catalog details SHALL remain editable, including by CSV import.

#### Scenario: Check out a retired copy
- **WHEN** a checkout of a retired copy is attempted
- **THEN** it is rejected

#### Scenario: CSV update of a retired copy
- **WHEN** a CSV import in update mode matches a retired copy
- **THEN** its details are updated and it stays retired

### Requirement: A retirement can be undone
The application SHALL let staff undo a retirement in an open year. The copy SHALL return to the current collection with the status, origin and loan history it had.

#### Scenario: Undo
- **GIVEN** a retired copy that had the status "damaged"
- **WHEN** a staff member undoes the retirement
- **THEN** it appears in the view of all media as damaged

### Requirement: Copies that records depend on cannot be deleted
The application SHALL reject deleting a copy that is on an invoice, or that is recorded as donated or retired in a closed year, in addition to the existing loan-history restriction, and SHALL tell staff that it can be retired instead.

#### Scenario: Delete a purchased copy
- **GIVEN** a copy on an invoice in an open year
- **WHEN** a staff member tries to delete it
- **THEN** the deletion is rejected

#### Scenario: Delete a copy donated in an open year
- **GIVEN** a copy without loan history recorded as donated in an open year
- **WHEN** a staff member confirms its deletion
- **THEN** the copy and its donation record are removed
