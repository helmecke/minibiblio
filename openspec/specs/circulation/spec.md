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
- **WHEN** the staff member next opens Loans or generates the patron report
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
The application SHALL mark overdue loans with the label "Overdue" in the selected language, in a colour that differs from other loan states, wherever it shows a loan's state: in Loans, on the person page, in the media list, in the status on an item page, in the history of a catalog item, and in the patron report. The patron report SHALL show every loan status in the selected language.

#### Scenario: View media on loan
- **GIVEN** one open loan that is overdue and one that is not
- **WHEN** a staff member opens Loans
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
Browser mode SHALL apply the same overdue rule to its loans in Loans, the media list, the status on an item page, and item history, and the same extension rule. It SHALL NOT make the desktop-only patron report available.

#### Scenario: View an overdue loan in browser mode
- **GIVEN** browser mode holds an open loan past its due date
- **WHEN** a staff member views Loans, the media list, and that item's page and history
- **THEN** the loan is marked as overdue in each place

#### Scenario: Extend an overdue loan in browser mode
- **GIVEN** browser mode holds an overdue loan, however late
- **WHEN** a staff member extends it
- **THEN** its due date is today plus the extension period
- **AND** it is no longer marked as overdue

### Requirement: Loans lists the open loans
Loans SHALL list every open loan, ordered by local due date with the earliest first so that overdue loans come first, and by title within one date. Each row SHALL show the medium, the borrower, and the due date, and SHALL offer Extend and Return.

#### Scenario: Open Loans
- **GIVEN** an overdue loan, a loan due next week, a loan due today, and a returned loan
- **WHEN** a staff member opens Loans
- **THEN** the overdue loan is first, then the one due today, then the one due next week, and the returned loan is absent
- **AND** each row shows borrower, due date, Extend, and Return

#### Scenario: Extend from the list
- **WHEN** a staff member extends a loan in its row
- **THEN** the loan is extended under the usual extension rules and the list shows the new due date at its new place

#### Scenario: Find a loan
- **WHEN** a staff member types words from a title, author, or borrower name, or an inventory number or ISBN, into the Loans search
- **THEN** only matching loans remain, still ordered by due date and title, also when one of them matches the number or ISBN exactly

#### Scenario: Same date, different times
- **GIVEN** two loans due on the same local date, stored with different times or time zone offsets
- **WHEN** a staff member opens Loans
- **THEN** they are ordered by title

#### Scenario: Nothing is on loan
- **WHEN** a staff member opens Loans with no open loan
- **THEN** the list says that there are no open loans

#### Scenario: Loans in browser mode
- **WHEN** a staff member opens Loans in browser mode
- **THEN** its open test loans are listed with Extend and Return

### Requirement: A return takes effect at once
The application SHALL record a return as soon as a staff member chooses Return, in Loans, on the person page, or on the item page, without a confirmation dialog. It SHALL then say which medium was returned and offer Undo.

#### Scenario: Return from a row
- **WHEN** a staff member chooses Return once on an open loan
- **THEN** the medium is available, the loan is in its history as returned, and Undo is offered without any further step

#### Scenario: Double click
- **GIVEN** several open loans
- **WHEN** a staff member double-clicks Return on one of them
- **THEN** only that loan is returned

#### Scenario: Return by keyboard
- **WHEN** a staff member activates Return with the keyboard
- **THEN** focus moves to Undo, which is visible however far the list is scrolled

#### Scenario: Held key
- **WHEN** a staff member holds Enter on Return
- **THEN** that loan is returned and stays returned, and no other loan changes

#### Scenario: Quick second press
- **WHEN** a staff member presses Enter or Space again within half a second after focus reached Undo
- **THEN** nothing is undone

#### Scenario: Deliberate Undo by keyboard
- **WHEN** a staff member presses Enter on the focused Undo after that half second
- **THEN** the return is undone

### Requirement: A return note is entered on the item page
The item page of a borrowed medium SHALL offer an optional return note next to Return. Returning from that page SHALL save the note with the loan, after any notes it already has.

#### Scenario: Return with a note
- **GIVEN** a loan with a note from checkout
- **WHEN** a staff member types a return note on the item page and chooses Return
- **THEN** the returned loan keeps the checkout note followed by the return note

#### Scenario: Return without a note
- **WHEN** a staff member returns a medium with the note field empty
- **THEN** the loan's notes are unchanged

#### Scenario: Note field in browser mode
- **WHEN** a staff member opens a borrowed medium in browser mode
- **THEN** the return note field is shown, and the test data does not keep what is typed there

### Requirement: Returns can be undone
Every return made since the application was opened SHALL stay undoable, unless a later change rules it out. Undo SHALL reopen the returned loan with its checkout date, due date, and notes as they were before the return, and SHALL leave no record of the return.

#### Scenario: Undo a return
- **GIVEN** an overdue loan with a checkout note, just returned with a return note
- **WHEN** a staff member chooses Undo
- **THEN** the same loan is open and overdue again with the same due date and only the checkout note
- **AND** item history and patron report show no return

#### Scenario: Undo after moving on
- **GIVEN** a staff member returned a medium and then opened another screen
- **WHEN** they choose Undo there
- **THEN** the loan is open again and the screen shows it

#### Scenario: Undo an earlier return
- **GIVEN** a staff member returned medium A and then medium B
- **WHEN** they open A's item page and choose "Undo return"
- **THEN** A's loan is open again
- **AND** B stays returned

#### Scenario: Undo in browser mode
- **GIVEN** a loan was just returned in browser mode
- **WHEN** a staff member chooses Undo
- **THEN** the loan is open again with its due date

#### Scenario: Application was closed
- **GIVEN** a medium was returned and the application was then closed
- **WHEN** a staff member reopens it and opens the medium
- **THEN** no Undo is offered

#### Scenario: Library restored or imported
- **GIVEN** a return can still be undone
- **WHEN** a staff member restores a backup or imports a legacy export
- **THEN** neither the return notice nor any item page offers to undo that return

#### Scenario: Restore cancelled
- **GIVEN** a return can still be undone
- **WHEN** a staff member starts a restore and cancels it
- **THEN** Undo is still offered

### Requirement: Undo is offered after a return and on the item page
A notice SHALL offer Undo for the latest return, also across screens, until staff dismiss it or another return replaces it. The item page of a returned medium SHALL offer "Undo return" for as long as that return can be undone, whether or not the notice is shown.

#### Scenario: Dismiss the notice
- **WHEN** a staff member dismisses the return notice
- **THEN** the medium stays returned
- **AND** its item page still offers "Undo return"

#### Scenario: Newer return
- **WHEN** a staff member returns one medium and then another
- **THEN** the notice offers Undo for the second
- **AND** the first medium's item page offers "Undo return"

#### Scenario: Undone from the item page
- **WHEN** a staff member undoes on the item page the return that the notice names
- **THEN** the notice no longer offers it

### Requirement: Undo is refused after a change
The application SHALL refuse Undo and change nothing when the medium has been lent again since the return, is now retired or not available, the loan has been changed, or the borrower's status differs from the one at the return. An Undo that is chosen and refused SHALL name the medium in a message, and an item page SHALL NOT offer Undo while it would be refused.

#### Scenario: Lent again
- **GIVEN** a returned medium that has since been lent, whether or not that loan is still open
- **WHEN** a staff member chooses Undo for the earlier return
- **THEN** the message says the return of that medium can no longer be undone, and both loans stay as they are

#### Scenario: Retired or marked damaged
- **GIVEN** a returned medium that is now retired or marked as damaged
- **WHEN** a staff member chooses Undo in the return notice
- **THEN** Undo is refused with the message and the medium stays as it is

#### Scenario: Change taken back
- **GIVEN** a returned medium that was marked damaged and then available again, or retired and the retirement undone
- **WHEN** a staff member chooses Undo
- **THEN** the loan is reopened

#### Scenario: Borrower deactivated
- **GIVEN** a borrower who was active at the return and is now inactive
- **WHEN** a staff member chooses Undo
- **THEN** Undo is refused and no loan is reopened

#### Scenario: Borrower reactivated
- **GIVEN** a borrower who was set to inactive after the return and then to active again
- **WHEN** a staff member chooses Undo
- **THEN** the loan is reopened

#### Scenario: Description corrected
- **GIVEN** a returned medium whose title was corrected afterwards
- **WHEN** a staff member chooses Undo
- **THEN** the loan is reopened and the corrected title stays

### Requirement: A person page shows current and past loans
The desktop person page SHALL show the person's current loans, earliest due date first, with due date, Extend, and Return, and their past loans, newest first, with loan date, due date, and return date or lost state. The title of a current or past loan SHALL open the medium.

#### Scenario: View a person's loans
- **GIVEN** a person with a current loan, an overdue loan, a returned loan, and a lost loan
- **WHEN** a staff member opens the person page
- **THEN** the overdue and current loans are listed as current, and the returned and lost loans as past
- **AND** the overdue loan is marked as overdue

#### Scenario: Return from the person page
- **WHEN** a staff member chooses Return on a current loan there
- **THEN** it moves to the past loans and Undo is offered

#### Scenario: Undo on the person page
- **GIVEN** a loan was just returned on the person page
- **WHEN** a staff member chooses Undo
- **THEN** the loan is listed as current again without leaving the page

#### Scenario: Extend from the person page
- **WHEN** a staff member chooses Extend on a current loan there
- **THEN** the loan is extended under the usual extension rules and the page shows the new due date

#### Scenario: Open a past loan of a retired medium
- **GIVEN** a past loan of a medium that has since been retired
- **WHEN** a staff member selects its title
- **THEN** the item page shows the retirement and offers no "Undo retirement"

#### Scenario: No loans
- **WHEN** a staff member opens the page of a person who never borrowed
- **THEN** it says there are no current and no past loans

#### Scenario: Two people with one name
- **GIVEN** two persons with the same name and different loans
- **WHEN** a staff member opens one person's page
- **THEN** only that person's loans are shown

### Requirement: Several media are lent together
The desktop person page SHALL let staff find available media by title, author, inventory number, or ISBN, collect several, and lend them to that person at once, with one of the offered loan periods, starting at the default, and one optional note for all.

#### Scenario: Lend three media
- **GIVEN** an active person and three available media
- **WHEN** a staff member adds all three, chooses a period, and confirms
- **THEN** the person has three loans with the same due date
- **AND** a notice confirms the lending, and the collected list and the note are empty

#### Scenario: Unavailable medium in the search
- **WHEN** a search finds a medium that is on loan, damaged, lost, or reserved
- **THEN** its status is shown and it cannot be added

#### Scenario: Remove before lending
- **WHEN** a staff member removes a collected medium and confirms
- **THEN** only the remaining media are lent

#### Scenario: Person who may not borrow
- **WHEN** a staff member opens the page of an inactive or suspended person
- **THEN** no media can be collected and the page says that only active persons can borrow

### Requirement: Lending several media is all or nothing
If any collected medium cannot be lent, or the person may no longer borrow, the application SHALL lend none of them and SHALL name the reason, together with the medium where one is the cause. Of several such media it SHALL name the first in the order of the collected list. The collected media SHALL stay collected.

#### Scenario: One medium is no longer available
- **GIVEN** three collected media of which one has since been lent to someone else
- **WHEN** a staff member confirms
- **THEN** none of the three is lent to this person
- **AND** the message names that medium and says it is on loan

#### Scenario: Two media are no longer available
- **GIVEN** three collected media of which the second and the third have since been lent to others
- **WHEN** a staff member confirms
- **THEN** none is lent and the message names the second

#### Scenario: Correct and retry
- **GIVEN** a refused lending
- **WHEN** a staff member removes the named medium and confirms again
- **THEN** the others are lent

### Requirement: Borrowers are chosen by typing
When lending from an item page, the application SHALL start with an empty borrower field and SHALL NOT preselect anyone. Typing a name or membership number SHALL suggest matching active persons, and lending SHALL be possible only after one is chosen.

#### Scenario: Open the checkout dialog
- **GIVEN** a borrower was chosen for an earlier loan
- **WHEN** a staff member opens checkout again
- **THEN** the borrower field is empty and the loan cannot be confirmed

#### Scenario: Choose by keyboard
- **WHEN** a staff member types part of a name, moves through the suggestions with the arrow keys, and presses Enter
- **THEN** that person is chosen and the loan can be confirmed without using a pointer

#### Scenario: Change the text after choosing
- **WHEN** a staff member edits the field after choosing a person
- **THEN** the choice is withdrawn until a person is chosen again

#### Scenario: No match or not active
- **WHEN** the typed text matches no active person
- **THEN** the field says so and the loan cannot be confirmed

#### Scenario: Equal names
- **WHEN** two suggested persons have the same name
- **THEN** their membership numbers tell them apart
