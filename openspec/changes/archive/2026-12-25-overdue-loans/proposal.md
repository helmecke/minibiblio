# Proposal

## Why

Nothing sets or calculates the loan status "overdue": only loans imported from the legacy system can carry it, and it never changes with time. A loan past its due date looks like any other loan, so staff cannot see which copies are late.

## What Changes

- Overdue is derived from the due date and whether the loan is open, each time loan data is read. It is never saved, so it cannot go stale.
- A loan becomes overdue at local midnight at the end of its due date. On the due date itself it is not overdue.
- A stored "overdue" status on an open loan only means "open": the due date alone decides whether the loan is shown as overdue. Stored data is not rewritten.
- Overdue loans are marked as such in the view of media on loan, in the history of a catalog item, and in the patron report.
- **Changed extension rule:** extending an overdue loan counts from today. The new due date is today's local date plus the extension period, so the loan is no longer overdue. A loan that is not overdue, including one due today, is still extended from its existing due date.
- Loan periods count local calendar days at checkout and extension, so a daylight saving change cannot move a due date by a day.
- Displayed due dates are the local calendar date, matching the overdue rule (today they are the UTC date, which can differ by a day).
- The patron report shows derived loan statuses in the selected language, and its count of active loans includes every open loan, overdue ones included.
- Browser mode applies the same rule in the view of media on loan, in item history and on extension. Reports remain desktop-only.

Out of scope: reminders, notifications, fees, and an overdue filter, sorting or summary.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `circulation`: adds requirements for when a loan is overdue, where staff see it, and how an overdue loan is extended.

## Impact

- Reading and extending loans in the desktop application and in browser mode; view of media on loan, item history, patron report, and German/English labels.
- No database schema change, data migration, new dependency, or change to backup, restore, or legacy import and export formats.
- Builds on the restructuring from `fix/review-findings`, which already localizes report statuses and counts stored overdue loans as active.
