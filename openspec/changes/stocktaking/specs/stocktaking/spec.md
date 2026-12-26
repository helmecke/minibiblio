# Spec Delta

## Purpose

Let library staff check the collection against the records over days or weeks beside normal opening hours, and learn which copies are missing.

## ADDED Requirements

### Requirement: Staff can start one stocktake
The desktop application SHALL let staff start a stocktake of the whole collection, of one location or of one category, offering the locations and categories in use. Only one stocktake SHALL run at a time. Browser mode SHALL offer no stocktake.

#### Scenario: Start for one location
- **GIVEN** copies in two locations
- **WHEN** a staff member starts a stocktake for one of them
- **THEN** only copies of that location are expected

#### Scenario: A stocktake is already running
- **WHEN** a staff member opens Stocktake while one is running
- **THEN** that stocktake is shown and no second one can be started

#### Scenario: Close the application
- **GIVEN** a running stocktake with seen copies
- **WHEN** the application is closed and reopened
- **THEN** the stocktake is still running with the same scope, start date and seen copies

#### Scenario: Browser mode
- **WHEN** a staff member opens Stocktake in browser mode
- **THEN** it says that this needs the desktop application

### Requirement: The expected copies are fixed at the start
A stocktake SHALL expect the copies that are in the chosen part when it starts and are neither retired nor marked as lost. A copy added later SHALL NOT be expected. A copy retired or deleted while it runs SHALL no longer be expected. A copy moved or recategorised while it runs SHALL stay expected and be listed with its current details.

#### Scenario: Add a copy during the stocktake
- **WHEN** a copy is added after the start
- **THEN** the number of expected copies does not change and the copy is not listed as missing

#### Scenario: Retire a copy during the stocktake
- **WHEN** an expected copy is retired
- **THEN** it is no longer counted or listed as missing

#### Scenario: Rename a location during the stocktake
- **GIVEN** a running stocktake of one location
- **WHEN** the location of its copies is changed to another name
- **THEN** the same copies are still expected and listed with the new location

#### Scenario: Copy already marked as lost
- **GIVEN** a copy marked as lost before the start
- **WHEN** a stocktake of the whole collection starts
- **THEN** that copy is not expected

### Requirement: Staff record copies by inventory number
The running stocktake SHALL offer one field, focused when the stocktake opens, that takes an inventory number followed by Enter. After each entry the field SHALL be empty and focused, and further entries SHALL be accepted without waiting or clicking.

#### Scenario: Scan several copies
- **WHEN** a scanner types three inventory numbers, each followed by Enter, one right after another
- **THEN** all three are recorded and listed with their outcome, the latest first

#### Scenario: Different letter case
- **GIVEN** a copy whose inventory number contains letters and no other copy differs from it only in case
- **WHEN** a staff member types the number in another case, with surrounding spaces
- **THEN** that copy is recorded

#### Scenario: Unknown number
- **WHEN** a staff member enters a number that no copy has
- **THEN** it is reported as unknown together with the number, and nothing is recorded

### Requirement: Each entry has a clear outcome
For a known copy the application SHALL at once show its title, inventory number and one outcome in text and colour, the first that applies of: retired; marked as lost; on loan according to the records; not part of this stocktake; already seen; seen. It SHALL record the copy as found on the shelf. Recording SHALL NOT change the copy, a loan or a retirement.

#### Scenario: Seen and already seen
- **WHEN** a staff member enters an expected copy twice
- **THEN** the first entry says seen, the second says already seen, and the progress counts it once

#### Scenario: Copy on loan according to the records
- **GIVEN** a copy with an open loan
- **WHEN** a staff member enters it
- **THEN** the outcome says it is on loan according to the records, it counts as seen, and the loan is unchanged

#### Scenario: Copy marked as lost
- **WHEN** a staff member enters a copy marked as lost
- **THEN** the outcome says so and the copy is still marked as lost

#### Scenario: Retired copy
- **WHEN** a staff member enters a retired copy
- **THEN** the outcome says it is retired and it stays retired

#### Scenario: Outside the chosen part
- **GIVEN** a stocktake of one location
- **WHEN** a staff member enters a copy that is not expected
- **THEN** the outcome says it is not part of this stocktake and shows its location and category

### Requirement: Copies that need attention are collected
The running stocktake SHALL list the entered copies that are retired, marked as lost, on loan, or not part of it, for as long as this applies. For a copy on loan it SHALL offer Return, and for a copy marked as lost a confirmed action that makes it available. Both SHALL follow the usual rules.

#### Scenario: Record a forgotten return
- **GIVEN** an entered copy that is on loan according to the records
- **WHEN** a staff member chooses Return in the list
- **THEN** the loan is returned with the usual Undo and the copy leaves the list

#### Scenario: A lost copy turns up
- **GIVEN** an entered copy marked as lost
- **WHEN** a staff member chooses to make it available and confirms
- **THEN** it is available and leaves the list

#### Scenario: Decline
- **WHEN** a staff member declines that confirmation
- **THEN** the copy stays marked as lost

### Requirement: Lending and returning count as seen
An expected copy SHALL count as seen if it was entered, or lent or returned after the stocktake started. An expected copy on loan that does not count as seen SHALL be listed as on loan, neither seen nor missing. All other expected copies SHALL be listed as not yet seen. An extension SHALL NOT count.

#### Scenario: Returned during the stocktake
- **GIVEN** a copy that was on loan at the start
- **WHEN** it is returned
- **THEN** it counts as seen

#### Scenario: Lent during the stocktake
- **WHEN** an expected copy that was not entered is lent
- **THEN** it counts as seen

#### Scenario: On loan throughout
- **GIVEN** a copy lent before the start and still on loan
- **WHEN** a staff member views the stocktake, also after extending the loan
- **THEN** the copy is listed as on loan with borrower and due date

#### Scenario: Undone return
- **GIVEN** a copy that counts as seen only because of a return
- **WHEN** that return is undone
- **THEN** the copy is listed as on loan again

### Requirement: Staff see progress and what is missing
The running stocktake SHALL show how many of the expected copies are seen, on loan and not yet seen. The not-yet-seen list SHALL show title, author, inventory number, location, call number and status, and be sortable by location and by call number.

#### Scenario: Progress
- **GIVEN** ten expected copies of which four are seen and two are on loan
- **WHEN** a staff member views the stocktake
- **THEN** it shows 4 of 10 seen, 2 on loan and 4 not yet seen

#### Scenario: Check at the shelf
- **WHEN** a staff member sorts the not-yet-seen list by location
- **THEN** copies are ordered by location and within it by call number, those without a value last

### Requirement: Finishing marks nothing without confirmation
To finish, staff SHALL see the counts and the not-yet-seen copies, none of them selected, and be able to select copies to mark as lost. Finishing SHALL ask for confirmation that names the number to be marked. Only the selected copies SHALL be marked as lost, all or none. Copies on loan SHALL NOT be offered, and no copy SHALL be retired.

#### Scenario: Finish and mark
- **GIVEN** three copies not yet seen
- **WHEN** a staff member selects two, chooses to finish and confirms
- **THEN** those two are marked as lost, the third is unchanged and the stocktake is finished

#### Scenario: Finish without marking
- **WHEN** a staff member finishes with nothing selected and confirms
- **THEN** no copy changes

#### Scenario: Decline the confirmation
- **WHEN** a staff member declines the confirmation
- **THEN** the stocktake keeps running and no copy changes

#### Scenario: A selected copy is no longer missing
- **GIVEN** a selected copy that has meanwhile been lent
- **WHEN** finishing is confirmed
- **THEN** nothing is marked, the stocktake keeps running and the list is shown as it is now

### Requirement: Finished stocktakes keep their result
The application SHALL list finished stocktakes with start and end date, scope, and the numbers expected, seen, on loan, missing and marked as lost, and SHALL keep for each the missing copies as they were at the end. The result SHALL NOT change when copies change later, and SHALL NOT contain borrowers.

#### Scenario: Look at an earlier stocktake
- **GIVEN** a finished stocktake
- **WHEN** a missing copy is later edited or deleted and a staff member opens the result
- **THEN** its counts and missing list are as they were at the end

### Requirement: A running stocktake can be cancelled
The application SHALL let staff cancel a running stocktake after confirmation. A cancelled stocktake SHALL leave no result and SHALL NOT change any copy or loan.

#### Scenario: Cancel
- **WHEN** a staff member cancels the stocktake and confirms
- **THEN** no stocktake is running, none is added to the finished ones and a new one can be started
