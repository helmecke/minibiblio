# Spec Delta

## MODIFIED Requirements

### Requirement: Exact inventory number and ISBN matches rank first
In the catalog and the short pickers, search SHALL apply view, filters and eligibility first. Of what is left it SHALL list first the medium whose inventory number equals the entry exactly, or else all whose number matches ignoring case and surrounding spaces; then ISBN matches, ignoring spaces and hyphens; then the other matches, ordered by the existing rules. Matches of one kind SHALL keep the active order. Loans SHALL keep their own order.

#### Scenario: Exact inventory number match
- **GIVEN** multiple media match a query and one medium's inventory number exactly matches the complete query
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media

#### Scenario: ISBN match ignores separators
- **GIVEN** a medium's ISBN matches the complete query after spaces and hyphens are removed from both
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media that have no matching inventory number

#### Scenario: Exact number beats a case variant
- **GIVEN** media numbered "a1" and "A1"
- **WHEN** a staff member enters "A1"
- **THEN** "A1" appears first

#### Scenario: Ambiguous entry
- **GIVEN** media numbered "Ab1" and "aB1"
- **WHEN** a staff member enters "ab1"
- **THEN** both appear before other matching media, in the active order

#### Scenario: Inventory number before ISBN
- **GIVEN** one medium's inventory number and another medium's ISBN both match the query
- **WHEN** the results are displayed
- **THEN** the medium with the inventory number appears first

#### Scenario: Exact match hidden by a filter
- **GIVEN** media numbered "A1" and "a1", of which a filter shows only "a1"
- **WHEN** a staff member enters "A1"
- **THEN** "a1" appears first and "A1" is not listed

#### Scenario: Longest unused first
- **GIVEN** the catalog is ordered by longest unused
- **WHEN** a staff member enters a query that matches one inventory number, one ISBN and other media
- **THEN** the inventory number match comes first, the ISBN match second, and the others follow longest unused first

#### Scenario: Loans
- **WHEN** a staff member enters an exact inventory number in Loans that also matches an earlier due loan
- **THEN** the loans stay ordered by due date
