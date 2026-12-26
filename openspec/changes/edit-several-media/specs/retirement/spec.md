# Spec Delta

## MODIFIED Requirements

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
