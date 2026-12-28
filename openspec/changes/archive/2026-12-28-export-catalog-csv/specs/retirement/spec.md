# Spec Delta

## MODIFIED Requirements

### Requirement: Retired copies cannot circulate
The application SHALL NOT allow a retired copy to be borrowed or its status to be changed. Its other catalog details SHALL remain editable, including by CSV import.

#### Scenario: Check out a retired copy
- **WHEN** a checkout of a retired copy is attempted
- **THEN** it is rejected

#### Scenario: CSV update of a retired copy
- **WHEN** a CSV import in update mode matches a retired copy with a row that has no retirement date, or with one that staff chose to import
- **THEN** its details are updated and it stays retired
