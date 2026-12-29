# retirement Specification

## Purpose

Let staff take copies out of the collection without losing their history, and protect copies that records depend on from deletion.

## Requirements

### Requirement: Retiring is offered in the catalog
The desktop application SHALL let staff retire the copy of an open catalog record, or several copies selected in the list of all media, in one dialog asking for date, reason and optional note, in the selected language. Browser mode SHALL offer no selection, retiring, undoing or retired view.

#### Scenario: Retire from the record
- **WHEN** a staff member chooses to retire on an open catalog record and confirms date and reason
- **THEN** that copy is retired

#### Scenario: Retire a selection
- **WHEN** a staff member selects two copies in the list of all media and chooses to retire them
- **THEN** one dialog lists both by catalog ID and title, and confirming it retires both

#### Scenario: Cancel
- **WHEN** a staff member cancels or presses Escape in the dialog
- **THEN** nothing is retired and the selection is unchanged

#### Scenario: Browser mode
- **WHEN** a staff member opens the media list or a record in browser mode
- **THEN** no selection, retire action or retired view is offered

### Requirement: Selecting copies works by keyboard
The list of all media SHALL let staff select and unselect each copy that is not retired, including a copy on loan, with the keyboard, with a control named after the copy, and SHALL show how many copies are selected with a way to clear the selection. A copy on loan SHALL NOT be retirable: not from its record, and not from a selection that holds it. The application SHALL then say how many selected copies are on loan.

#### Scenario: Select by keyboard
- **WHEN** a staff member moves to a copy's selection control with Tab and presses Space
- **THEN** the copy is selected and the shown number rises

#### Scenario: Copy on loan
- **GIVEN** a copy on loan
- **WHEN** a staff member views it in the list or opens its record
- **THEN** it can be selected in the list but cannot be retired

#### Scenario: Selection with a copy on loan
- **GIVEN** two selected copies of which one is on loan
- **WHEN** a staff member views the selection
- **THEN** retiring is not offered and the application says that one selected copy is on loan

#### Scenario: Unselect the copy on loan
- **GIVEN** two selected copies of which one is on loan
- **WHEN** a staff member unselects the one on loan
- **THEN** retiring is offered for the other

#### Scenario: A selected copy is lent
- **GIVEN** a selected copy that is then checked out
- **WHEN** a staff member returns to the list
- **THEN** it is still selected

### Requirement: The selection survives search and filtering
Changing the search or the availability filter SHALL keep the selection. The application SHALL show how many selected copies are currently not displayed. Opening a record and returning SHALL keep it. Leaving for another media view or workspace SHALL clear it, as SHALL retiring the selection.

#### Scenario: Search between selections
- **GIVEN** one selected copy
- **WHEN** a staff member searches for another copy and selects it
- **THEN** two copies are selected, one of them reported as not displayed, and the dialog lists both

#### Scenario: Open a record and return
- **GIVEN** selected copies
- **WHEN** a staff member opens a record and goes back to the list
- **THEN** the same copies are selected

#### Scenario: Switch view
- **GIVEN** selected copies
- **WHEN** a staff member switches to Loans or the retired view and back to all media
- **THEN** no copy is selected

### Requirement: Staff can retire copies
The application SHALL let staff retire one or several copies, at most 500 at once, with one date, one reason (worn out, outdated, lost, sold, given away, other) and an optional note. Either all selected copies are retired or none. While more than 500 copies are selected, retiring SHALL NOT be offered, and the application SHALL say that at most 500 can be retired at once.

#### Scenario: Retire several copies
- **WHEN** a staff member retires two copies as outdated
- **THEN** both are retired with that date and reason

#### Scenario: One selected copy is on loan
- **GIVEN** two copies of which one is on loan
- **WHEN** a stale or direct request to retire both reaches the library
- **THEN** it is rejected and neither copy is retired

#### Scenario: Lost copy
- **GIVEN** a copy with the status "lost" that is not retired
- **WHEN** a staff member views the catalog
- **THEN** the copy is still part of the current collection

#### Scenario: Exactly 500 copies
- **GIVEN** 500 selected copies, none on loan
- **WHEN** a staff member retires them
- **THEN** all 500 are retired

#### Scenario: More than 500 copies
- **GIVEN** 501 selected copies, some of them not displayed
- **WHEN** a staff member views the selection
- **THEN** retiring is not offered, the application says that at most 500 can be retired at once, and all 501 stay selected

#### Scenario: More than 500 copies, some on loan
- **GIVEN** 501 selected copies of which one is on loan
- **WHEN** a staff member views the selection
- **THEN** retiring is not offered and the application says both that one selected copy is on loan and that at most 500 can be retired at once

### Requirement: Retired copies leave the current collection
A retired copy SHALL appear only in the separate "retired" view of the shared media workspace, with its date and reason, and SHALL NOT appear in or be found from the other media views. Its loan history SHALL remain on the record and in reports.

#### Scenario: Search after retiring
- **GIVEN** a retired copy
- **WHEN** a staff member searches the view of all media for its catalog ID
- **THEN** it is not found, and it is found in the retired view

#### Scenario: History of a retired copy
- **WHEN** a staff member opens a retired copy that was borrowed before
- **THEN** its loan history is shown

### Requirement: A retired copy is never shown as available
Wherever the application shows a copy's status or availability, a retired copy SHALL be labelled as retired instead, and SHALL NOT count as available.

#### Scenario: Retired copy that had the status "available"
- **GIVEN** a retired copy whose status is "available"
- **WHEN** a staff member views it in the retired view, on its record or in its edit form
- **THEN** it is labelled retired, and neither "Available" nor that it is ready for checkout is shown

#### Scenario: Availability filter
- **WHEN** a staff member turns on the availability filter in the retired view
- **THEN** no retired copy is listed

### Requirement: Retired copies cannot circulate
The application SHALL NOT allow a retired copy to be borrowed or its status to be changed. Its other catalog details SHALL remain editable, including by CSV import.

#### Scenario: Check out a retired copy
- **WHEN** a checkout of a retired copy is attempted
- **THEN** it is rejected

#### Scenario: CSV update of a retired copy
- **WHEN** a CSV import in update mode matches a retired copy with a row that has no retirement date, or with one that staff chose to import
- **THEN** its details are updated and it stays retired

### Requirement: A retirement can be undone
The application SHALL let staff undo a retirement dated in an open year from the copy's record in the retired view. The copy SHALL return to the current collection with the status, origin and loan history it had.

#### Scenario: Undo
- **GIVEN** a retired copy that had the status "damaged"
- **WHEN** a staff member undoes the retirement on its record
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
