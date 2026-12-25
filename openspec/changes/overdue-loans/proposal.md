# Proposal

## Why

Nothing sets or calculates the loan status "overdue": only loans imported from the legacy system can carry it, and it never changes with time. A loan past its due date looks like any other loan, so staff cannot see which copies are late.

## What Changes

- Overdue is derived from the due date and whether the loan is open, each time loan data is read. It is never saved, so it cannot go stale.
- A loan becomes overdue at local midnight at the end of its due date. On the due date itself it is not overdue.
- A stored "overdue" status on an open loan only means "open": the due date alone decides whether the loan is shown as overdue. Stored data is not rewritten.
- Overdue loans are marked as such in the loans list, in the history of a catalog item, and in the patron report.
- Extending a loan re-evaluates it against the new due date. The mark disappears when the new due date is today or later.
- Displayed due dates are the local calendar date, matching the overdue rule (today they are the UTC date, which can differ by a day).
- The patron report shows loan statuses in the selected language, and its count of active loans includes every open loan, overdue ones included (today imported overdue loans are left out).
- Browser mode applies the same rule in the loans list and item history. Reports remain desktop-only.

Out of scope: reminders, notifications, fees, an overdue filter, sorting or summary, and changes to how an extension calculates the new due date.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `circulation`: adds requirements for when a loan is overdue and where staff see it.

## Impact

- Reading of loan data in the desktop application and in browser mode; loans list, item history, patron report, and German/English labels.
- No database schema change, data migration, new dependency, or change to backup, restore, or legacy import and export formats.
- Code is being restructured in parallel on `fix/review-findings`, so implementation must locate these behaviours in the code as it is then.
