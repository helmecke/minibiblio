# Spec Delta

## ADDED Requirements

### Requirement: Overdue loans are visually distinct
Wherever the application marks a loan as overdue, it SHALL distinguish it from other loans by both its "Overdue" label in the selected language and a colour of its own.

#### Scenario: Compare loans in the view of media on loan
- **GIVEN** one open loan that is overdue and one that is not
- **WHEN** a staff member opens the view of media on loan
- **THEN** the two loans have different status labels and different status colours

#### Scenario: See an overdue loan in history and report
- **WHEN** a staff member views an overdue loan in the item history or patron report
- **THEN** its "Overdue" label is coloured differently from the other loan states
