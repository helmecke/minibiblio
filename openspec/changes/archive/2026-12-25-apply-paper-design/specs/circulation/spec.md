# Spec Delta

## MODIFIED Requirements

### Requirement: Staff can see which loans are overdue
The application SHALL mark overdue loans with the label "Overdue" in the selected language, in a colour that differs from other loan states, wherever it shows a loan's state: in the media lists, in the status on an item page, in the history of a catalog item, and in the patron report. The patron report SHALL show every loan status in the selected language.

#### Scenario: View media on loan
- **GIVEN** one open loan that is overdue and one that is not
- **WHEN** a staff member opens the view of media on loan
- **THEN** the overdue loan has the status "Overdue"
- **AND** the other loan keeps its on-loan status
- **AND** the two statuses have different colours

#### Scenario: View all media
- **GIVEN** one open loan that is overdue and one that is not
- **WHEN** a staff member opens the view of all media
- **THEN** the overdue medium has the status "Overdue" in the overdue colour
- **AND** the other medium keeps its on-loan status

#### Scenario: Open an overdue medium
- **GIVEN** a medium with an overdue loan
- **WHEN** a staff member opens its item page
- **THEN** the status on the page is "Overdue" in the overdue colour

#### Scenario: View item history and patron report
- **GIVEN** a borrower with an overdue loan
- **WHEN** a staff member opens the borrowed item or generates the borrower's report
- **THEN** that loan is marked "Overdue" in both places
- **AND** the mark has a colour that differs from the other loan states

#### Scenario: German interface
- **GIVEN** German is selected
- **WHEN** a staff member views an overdue loan
- **THEN** it is marked "Überfällig"

### Requirement: Browser mode shows overdue loans
Browser mode SHALL apply the same overdue rule to its loans in the media lists, the status on an item page, and item history, and the same extension rule. It SHALL NOT make the desktop-only patron report available.

#### Scenario: View an overdue loan in browser mode
- **GIVEN** browser mode holds an open loan past its due date
- **WHEN** a staff member views the media lists and that item's page and history
- **THEN** the loan is marked as overdue in each place

#### Scenario: Extend an overdue loan in browser mode
- **GIVEN** browser mode holds an overdue loan, however late
- **WHEN** a staff member extends it
- **THEN** its due date is today plus the extension period
- **AND** it is no longer marked as overdue
