# Spec Delta

## MODIFIED Requirements

### Requirement: Exact inventory number and ISBN matches rank first
The shared media search SHALL rank first the medium whose inventory number equals the entry exactly, or else the one whose number matches ignoring case and surrounding spaces. If several match only that way, all SHALL rank first and none before another. ISBN matches, ignoring spaces and hyphens, SHALL follow inventory number matches and precede other media.

#### Scenario: Exact inventory number match
- **GIVEN** multiple media match a query and one medium's inventory number exactly matches the complete query
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media

#### Scenario: ISBN match ignores separators
- **GIVEN** a medium's ISBN matches the complete query after spaces and hyphens are removed from both
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media

#### Scenario: Exact number beats a case variant
- **GIVEN** media numbered "a1" and "A1"
- **WHEN** a staff member enters "A1"
- **THEN** "A1" appears first

#### Scenario: Ambiguous entry
- **GIVEN** media numbered "Ab1" and "aB1"
- **WHEN** a staff member enters "ab1"
- **THEN** both appear before other matching media, in the list's order

#### Scenario: Inventory number before ISBN
- **GIVEN** one medium's inventory number and another medium's ISBN both match the query
- **WHEN** the results are displayed
- **THEN** the medium with the inventory number appears first
