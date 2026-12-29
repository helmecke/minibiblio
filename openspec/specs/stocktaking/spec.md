# stocktaking Specification

## Purpose

Let library staff check the collection against the records over days or weeks beside normal opening hours, and learn which copies are missing.

## Requirements

### Requirement: Staff can start one stocktake
The desktop application SHALL let staff start a stocktake of the whole collection, of one location or of one category, offering and matching locations and categories as the catalog filters do. Only one stocktake SHALL run at a time. Browser mode SHALL offer no stocktake.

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
A stocktake SHALL expect the copies that are in the chosen part when it starts and are neither retired nor marked as lost. A copy added later SHALL NOT be expected. A copy retired or deleted while it runs SHALL no longer be expected; undoing the retirement SHALL make it expected again. A copy moved or recategorised while it runs SHALL stay expected and be listed with its current details.

#### Scenario: Add a copy during the stocktake
- **WHEN** a copy is added after the start
- **THEN** the number of expected copies does not change and the copy is not listed as missing

#### Scenario: Retire a copy during the stocktake
- **WHEN** an expected copy is retired
- **THEN** it is no longer counted or listed as missing

#### Scenario: Undo a retirement
- **GIVEN** an expected copy retired during the stocktake
- **WHEN** the retirement is undone
- **THEN** it is expected again, and seen if it was seen before

#### Scenario: Rename a location during the stocktake
- **GIVEN** a running stocktake of one location
- **WHEN** the location of its copies is changed to another name
- **THEN** the same copies are still expected and listed with the new location

#### Scenario: Copy already marked as lost
- **GIVEN** a copy marked as lost before the start
- **WHEN** a stocktake of the whole collection starts
- **THEN** that copy is not expected

### Requirement: Staff record copies by inventory number
The running stocktake SHALL offer one field, focused when the stocktake opens, that takes an inventory number followed by Enter. After each entry the field SHALL be empty and focused, and further entries SHALL be accepted without waiting or clicking. While that field is shown, typed input SHALL reach it even after a click or a key press has moved the focus elsewhere in the application.

#### Scenario: Scan several copies
- **WHEN** a scanner types three inventory numbers, each followed by Enter, one right after another
- **THEN** all three are recorded and listed with their outcome, the latest first

#### Scenario: Scan after using something else
- **GIVEN** the focus is on a button or on nothing while the field is shown
- **WHEN** a scanner types an inventory number followed by Enter
- **THEN** that number is entered and no button is pressed

### Requirement: Scanned input activates no control
While a running stocktake is shown, typed input, including Space, Tab, Enter and line feed, SHALL activate no control. Every control SHALL stay usable by keyboard with Alt+Enter, and the screen SHALL say so.

#### Scenario: Scan while another view is shown
- **GIVEN** the focus is on the button that finishes or cancels the stocktake and the field is not shown
- **WHEN** a scanner types two inventory numbers, each followed by Enter
- **THEN** no question is asked and nothing changes

### Requirement: A failed entry stays visible
If an entry cannot be recorded, the application SHALL say so and keep the entry listed; the message SHALL go with the next entry that is recorded.

#### Scenario: A failed entry
- **GIVEN** an entry that could not be recorded
- **WHEN** a later entry is recorded
- **THEN** the error message is gone and the failed entry is still listed

### Requirement: An entry finds the copy by its inventory number
An entry SHALL find the copy whose stored inventory number equals it exactly, otherwise the one copy whose number matches it after trimming and ignoring case. If several match only that way, the application SHALL name them all, choose none and record no copy.

#### Scenario: Different letter case
- **GIVEN** a copy whose number contains letters and no other copy matches it ignoring case and spaces
- **WHEN** a staff member types the number in another case, with surrounding spaces
- **THEN** that copy is recorded

#### Scenario: Exact number wins
- **GIVEN** copies numbered "A1" and "a1"
- **WHEN** a staff member enters "a1"
- **THEN** the copy "a1" is recorded

#### Scenario: Several copies match
- **GIVEN** copies numbered "Ab1" and "aB1"
- **WHEN** a staff member enters "ab1"
- **THEN** both are named as matching, no copy is recorded and the entry is kept in the warnings

#### Scenario: Scan a printed label
- **GIVEN** copies numbered " A1", with a leading space, and "A1"
- **WHEN** a scanner reads the barcode label of " A1" into the field
- **THEN** only the copy " A1" is recorded

#### Scenario: Unknown number
- **WHEN** a staff member enters a number that no copy has
- **THEN** it is reported as unknown together with the number, no copy is recorded and the entry is kept in the warnings

### Requirement: Each entry has a clear outcome
For a found copy the application SHALL at once show its title, inventory number and one outcome in text and colour, the first that applies of: retired; marked as lost; on loan according to the records; not part of this stocktake; already seen; seen. It SHALL record the copy as found on the shelf. Recording SHALL NOT change the copy, a loan or a retirement.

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

### Requirement: Warnings are collected for information
The running stocktake SHALL list each entered copy that is now retired, marked as lost, on loan or not part of it, with those reasons. An entry SHALL leave the list only when none applies any more. The list SHALL offer no action that changes a loan or a copy.

#### Scenario: A forgotten return is recorded elsewhere
- **GIVEN** an expected copy listed as on loan according to the records
- **WHEN** a staff member returns it in Loans and goes back to the stocktake
- **THEN** it is no longer listed and counts as seen

#### Scenario: A copy that was lost before the start
- **GIVEN** an entered copy that was marked as lost before the start
- **WHEN** a staff member makes it available in its edit form
- **THEN** it stays listed, only as not part of this stocktake

### Requirement: Entries that found no copy stay until dealt with
The running stocktake SHALL keep each unknown or ambiguous entry, once per text and exactly as typed, and list it in the warnings until the stocktake ends, staff remove it, or an entry records the copy it now means. It SHALL derive what the entry means from the current records and SHALL NOT count a copy as seen without an entry that records it. An entry longer than 200 characters SHALL be kept shortened and marked, not refused.

#### Scenario: Kept beyond the last entries
- **GIVEN** an unknown number entered
- **WHEN** 20 further numbers are entered and the application is closed and reopened
- **THEN** the number is still listed as unknown

#### Scenario: Same entry twice
- **WHEN** the same unknown number is entered twice
- **THEN** it is listed once

#### Scenario: Catalogued meanwhile
- **GIVEN** a kept unknown number
- **WHEN** a copy gets that number
- **THEN** the entry names that copy and asks to scan it again, and the copy is not counted as seen
- **AND** entering the number then records the copy and removes the entry

#### Scenario: Several copies now
- **GIVEN** a kept unknown number
- **WHEN** two copies get numbers that match it only ignoring case
- **THEN** the entry names both

#### Scenario: Very long entry
- **WHEN** an entry of several thousand characters is made
- **THEN** it is listed shortened and marked as such

### Requirement: Staff remove a kept entry
Each kept entry SHALL have a button, named after the entry, that removes it without confirmation, reachable by keyboard and not pressed by a scanned code. After removing, the focus SHALL be in the scan field.

#### Scenario: Remove
- **WHEN** a staff member removes a kept entry by keyboard
- **THEN** it is no longer listed, no copy changes and the scan field has the focus

#### Scenario: Scan while a remove button has the focus
- **WHEN** a scanner types a code, also one beginning with a space, followed by Enter
- **THEN** the code is entered and no entry is removed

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
To finish, staff SHALL see the counts and the not-yet-seen copies, none selected, and be able to select those not already lost to mark as lost. The confirmation SHALL name how many will be marked, and its buttons SHALL name the step. Only these SHALL be marked, all or none. The view SHALL say how many kept entries are still open and SHALL NOT block finishing for them. Copies on loan SHALL NOT be offered, and no copy SHALL be retired.

#### Scenario: Finish and mark
- **GIVEN** three copies not yet seen
- **WHEN** a staff member selects two, chooses to finish and confirms
- **THEN** those two are marked as lost, the third is unchanged and the stocktake is finished

#### Scenario: Finish without marking
- **WHEN** a staff member finishes with nothing selected and confirms
- **THEN** no copy changes

#### Scenario: Finish with open entries
- **GIVEN** two kept entries
- **WHEN** a staff member finishes
- **THEN** the view says that two entries are open, finishing works, and the finished stocktake does not keep them

#### Scenario: Decline the confirmation
- **WHEN** a staff member declines the confirmation
- **THEN** the stocktake keeps running and no copy changes

#### Scenario: Copy marked as lost during the stocktake
- **GIVEN** a copy not yet seen that was marked as lost after the start
- **WHEN** a staff member finishes and selects all
- **THEN** it is listed as missing and already lost, cannot be selected and is not counted as marked by the stocktake

#### Scenario: A selected copy is no longer missing
- **GIVEN** a selected copy that has meanwhile been lent
- **WHEN** finishing is confirmed
- **THEN** nothing is marked, the stocktake keeps running and the list is shown as it is now

### Requirement: No typed input confirms a finish
No typed or scanned input SHALL confirm the finishing question or be recorded in part while that question is open; declining SHALL be the default of the question.

#### Scenario: Scan while the confirmation is open
- **WHEN** a scanner types codes with spaces, Tab, Enter or line feed
- **THEN** nothing is confirmed, no copy changes and no part of a code is recorded

#### Scenario: A question cuts a code off
- **GIVEN** part of a code typed into the field
- **WHEN** a question opens, is declined and another code is scanned
- **THEN** only the other code is entered

### Requirement: Finished stocktakes keep their result
The application SHALL list finished stocktakes with start and end date, scope, and the numbers expected, seen, on loan, missing and marked as lost, where marked as lost counts only the copies changed by finishing, and SHALL keep for each the missing copies as they were at the end. The result SHALL NOT change when copies change later, and SHALL NOT contain borrowers.

#### Scenario: Look at an earlier stocktake
- **GIVEN** a finished stocktake
- **WHEN** a missing copy is later edited or deleted and a staff member opens the result
- **THEN** its counts and missing list are as they were at the end

### Requirement: Actions apply to the stocktake shown
An entry, removing a kept entry, finishing and cancelling SHALL apply only to the stocktake they were made in, and SHALL be refused without any change if that one is no longer running.

#### Scenario: The stocktake was replaced
- **GIVEN** a screen showing a stocktake that has since ended and been followed by another
- **WHEN** an entry, removal, finish or cancel is sent for the earlier one
- **THEN** it is refused and the running stocktake is unchanged

### Requirement: A running stocktake can be cancelled
The application SHALL let staff cancel a running stocktake after a confirmation that, like that of finishing, no typed or scanned input can give. A cancelled stocktake SHALL leave no result and SHALL NOT change any copy or loan.

#### Scenario: Cancel
- **WHEN** a staff member cancels the stocktake and confirms
- **THEN** no stocktake is running, none is added to the finished ones and a new one can be started
