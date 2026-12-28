# Spec Delta

## MODIFIED Requirements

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
