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
