# circulation Specification

## Purpose

Defines the visible association between a borrowed library copy and its borrower across application restarts.

## Requirements

### Requirement: Checkout remains visible after reopening
The desktop application SHALL show the borrower associated with an available copy after a successful checkout and retain that loan when the same library is reopened.

#### Scenario: Checkout an available copy and reopen the library
- **GIVEN** a borrower and an available copy in the library
- **WHEN** a staff member selects the copy and borrower in the shared media workspace and confirms the checkout
- **THEN** the copy is shown as checked out to that borrower
- **WHEN** the application is closed and reopened on the same library
- **THEN** the same copy is still shown as checked out to the same borrower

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
- **WHEN** the staff member next opens the view of media on loan or generates the patron report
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

### Requirement: Overdue loans count as active in the patron report
The patron report's number of active loans SHALL include every open loan of the borrower, whether or not it is overdue.

#### Scenario: Borrower with an overdue and a current loan
- **GIVEN** a borrower with one overdue loan, one current loan, and one returned loan
- **WHEN** a staff member generates the borrower's report
- **THEN** the number of active loans is two

### Requirement: Extending an overdue loan counts from today
When a loan that is overdue at the time of extension is extended, the new due date SHALL be the current local calendar date plus the extension period in days, and the loan SHALL no longer be overdue. When a loan that is not overdue is extended, including a loan due today, the extension period SHALL be added to its existing due date.

#### Scenario: Extend a late loan
- **GIVEN** a loan that was due three days ago and an extension period of seven days
- **WHEN** a staff member extends it
- **THEN** the new due date is seven days after today
- **AND** the loan is not shown as overdue

#### Scenario: Extend a very late loan
- **GIVEN** a loan overdue by more than the extension period
- **WHEN** a staff member extends it once
- **THEN** the new due date is today plus the extension period
- **AND** the loan is not shown as overdue

#### Scenario: Extend a loan due today
- **GIVEN** a loan whose due date is today
- **WHEN** a staff member extends it
- **THEN** the new due date is the existing due date plus the extension period

#### Scenario: Extend a loan that is not yet due
- **GIVEN** a loan whose due date is in the future
- **WHEN** a staff member extends it
- **THEN** the new due date is the existing due date plus the extension period

### Requirement: Loan periods count local calendar days
The application SHALL count the loan period at checkout and the extension period at extension as calendar days in local time, so that the resulting local date is the starting date plus the period, also across a daylight saving change.

#### Scenario: Check out across a daylight saving change
- **GIVEN** a time zone with daylight saving and a checkout within an hour of local midnight
- **WHEN** a staff member checks out a copy for a period that spans a clock change
- **THEN** the due date is the checkout date plus the number of days in the period

#### Scenario: Extend across a daylight saving change
- **GIVEN** a loan that is not overdue and whose due time is within an hour of local midnight
- **WHEN** a staff member extends it by a period that spans a clock change
- **THEN** the new due date is the previous due date plus the number of days in the period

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
