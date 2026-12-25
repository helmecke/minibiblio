# Spec Delta

## ADDED Requirements

### Requirement: Open loans become overdue after their due date
An open loan is one that has not been returned or recorded as lost. The application SHALL treat an open loan as overdue when the current local calendar date is later than the local calendar date of its due date, using the time zone of the computer. A loan without a due date, a returned loan, and a lost loan SHALL NOT be treated as overdue.

#### Scenario: Loan on its due date
- **GIVEN** an open loan whose due date is today
- **WHEN** a staff member views the loan at any time of day, including after the clock time at which the copy was checked out
- **THEN** the loan is not shown as overdue

#### Scenario: Day after the due date
- **GIVEN** an open loan whose due date was yesterday
- **WHEN** a staff member views the loan at or after local midnight today
- **THEN** the loan is shown as overdue

#### Scenario: Returned or lost loan past its due date
- **GIVEN** a returned or lost loan whose due date has passed
- **WHEN** a staff member views it
- **THEN** it is shown as returned or lost respectively, not as overdue

#### Scenario: Open loan without a due date
- **GIVEN** an open loan that has no due date
- **WHEN** a staff member views it
- **THEN** it is not shown as overdue

### Requirement: Due dates are shown as local calendar dates
Wherever the application shows a loan's due date, it SHALL show the same local calendar date that it uses to decide whether the loan is overdue.

#### Scenario: Due time falls on another date in UTC
- **GIVEN** a due date whose local calendar date differs from its UTC calendar date
- **WHEN** a staff member views it in the item history or patron report
- **THEN** the local calendar date is shown

### Requirement: Overdue state is current when loan data is shown
The application SHALL determine whether a loan is overdue at the time the loan data is loaded or a report is generated, and SHALL NOT require any staff action or background process to have recorded it beforehand.

#### Scenario: Due date passes while the application is closed
- **GIVEN** a loan that was not overdue when the application was closed
- **WHEN** the application is reopened after the due date
- **THEN** the loan is shown as overdue

#### Scenario: Date changes while the application is open
- **GIVEN** the application stays open past midnight at the end of a loan's due date
- **WHEN** the staff member next opens the loans list or generates the patron report
- **THEN** the loan is shown as overdue

### Requirement: Stored overdue status does not decide the displayed state
The application SHALL treat a loan stored with the status "overdue" as an open loan and SHALL decide whether to show it as overdue from its due date only. Determining the overdue state SHALL NOT change stored loan data.

#### Scenario: Imported active loan past its due date
- **GIVEN** a loan imported from the legacy system as "active" with a due date in the past
- **WHEN** a staff member views it
- **THEN** it is shown as overdue

#### Scenario: Imported overdue loan that is not yet due
- **GIVEN** a loan imported as "overdue" whose due date is today or later
- **WHEN** a staff member views it
- **THEN** it is shown as an open loan that is not overdue

#### Scenario: Circulate an imported overdue loan
- **GIVEN** an open loan imported as "overdue"
- **WHEN** a staff member extends it or records its return
- **THEN** the action succeeds under the same rules as for any other open loan
- **AND** the copy is not available for checkout until the return is recorded

### Requirement: Staff can see which loans are overdue
The application SHALL mark overdue loans with the label "Overdue" in the selected language in the loans list, in the history of a catalog item, and in the patron report. The patron report SHALL show every loan status in the selected language.

#### Scenario: View the loans list
- **GIVEN** one open loan that is overdue and one that is not
- **WHEN** a staff member opens the loans list
- **THEN** the overdue loan has the status "Overdue"
- **AND** the other loan keeps its on-loan status

#### Scenario: View item history and patron report
- **GIVEN** a borrower with an overdue loan
- **WHEN** a staff member opens the borrowed item or generates the borrower's report
- **THEN** that loan is marked "Overdue" in both places

#### Scenario: German interface
- **GIVEN** German is selected
- **WHEN** a staff member views an overdue loan
- **THEN** it is marked "Überfällig"

### Requirement: Overdue loans count as active in the patron report
The patron report's number of active loans SHALL include every open loan of the borrower, whether or not it is overdue.

#### Scenario: Borrower with an overdue and a current loan
- **GIVEN** a borrower with one overdue loan, one current loan, and one returned loan
- **WHEN** a staff member generates the borrower's report
- **THEN** the number of active loans is two

### Requirement: Extension re-evaluates the overdue state
After a loan is extended, the application SHALL decide whether it is overdue from the new due date. The extension SHALL continue to add the configured extension period to the previous due date.

#### Scenario: New due date is today or later
- **GIVEN** an overdue loan
- **WHEN** an extension moves its due date to today or later
- **THEN** the loan is no longer shown as overdue

#### Scenario: New due date is still in the past
- **GIVEN** a loan overdue by more than the extension period
- **WHEN** a staff member extends it once
- **THEN** the due date advances by the extension period
- **AND** the loan is still shown as overdue

### Requirement: Browser mode shows overdue loans
Browser mode SHALL apply the same overdue rule to its loans in the loans list and item history. It SHALL NOT make the desktop-only patron report available.

#### Scenario: View an overdue loan in browser mode
- **GIVEN** browser mode holds an open loan past its due date
- **WHEN** a staff member views the loans list and that item's history
- **THEN** the loan is marked as overdue in both places

#### Scenario: Extend in browser mode
- **GIVEN** browser mode holds a loan overdue by less than the extension period
- **WHEN** a staff member extends it
- **THEN** it is no longer marked as overdue
