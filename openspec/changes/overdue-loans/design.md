# Design

## Context

Observed before this change, with `fix/review-findings` merged:

- Loans have a stored status (`active`, `returned`, `overdue`, `lost`). Checkout writes `active`, return writes `returned`; nothing writes `overdue`. Legacy import preserves it.
- "Open loan" already means `active` or `overdue` for checkout, return, extension, catalog editing, import validation, and the one-open-loan-per-copy database index.
- Due dates are stored as timestamps: checkout time plus a number of 24-hour days. Legacy import requires timestamps with an explicit offset. Extension adds days to the previous due date.
- Item history and patron report show the first ten characters of the stored timestamp, which is the UTC date.
- Item history already labels a stored `overdue`. The view of media on loan, part of the shared media workspace, only shows the item's status, and switching to it does not reload. The patron report already shows localized status labels and counts every open loan as active.
- Browser mode has its own in-memory loans with no status, and its initial loans have no due date.

See `specs/circulation/spec.md` for the required behaviour.

## Goals / Non-Goals

**Goals:** one overdue rule and one extension rule shared by desktop and browser mode, testable without waiting or depending on the machine's time zone.

**Non-Goals:** schema or data migration, a background timer or live refresh at midnight, changes to the historical database migration that derived due dates for early loans, localizing other dates.

## Decisions

### Derive on read, keep storage as it is

The read paths that feed the view of media on loan, item history and patron report report an open loan as `overdue` or `active` from its due date. Stored values are untouched, so backup, restore, import and every open-loan check keep working.

Alternative: update stored statuses at startup or on a timer. Rejected: it can be stale, needs writes to read correctly, and rewrites imported data.

Alternative: normalize stored `overdue` to `active` in a migration. Rejected: no behaviour depends on it once reads derive the state.

### One pure function with an injected "now"

The rule takes the loan and the current time and compares local calendar dates (year, month, day), not instants and not substrings of the ISO text. Both desktop and browser mode use it. A matching helper formats the displayed due date.

Alternative: compare the due instant with now. Rejected: a copy would become overdue during its due date, at the clock time of checkout.

Alternative: derive in the UI components. Rejected: the report and the lists would each need the rule, and the loan status would mean different things on each side of the bridge.

### Extension uses the same rule and "now"

A second pure function takes the due date, the extension period and "now". It asks the overdue rule whether the loan is overdue at that moment. If so, the new due date is the local date of "now" plus the period in calendar days, stored at local noon so a daylight saving change cannot move it to another date. Otherwise it adds the period to the existing due date. Desktop and browser mode both use it with their own extension period. It decides at the time of the action, not from what the screen last showed, and ignores the stored status.

Alternative: always add to the existing due date. Rejected by the maintainer: a very late loan would still be overdue after being extended.

Alternative: always count from today. Rejected: extending early would shorten the loan.

### Loan periods are local calendar days

Checkout and extension share one function that moves a due date by calendar days and keeps its local time of day, so the due date is the start date plus the period. Due dates are still stored as timestamps.

Alternative: add multiples of 24 hours, as before. Rejected: across a daylight saving change, a time within an hour of local midnight lands on the neighbouring date.

### Switching to the view of media on loan reloads

Loan data is loaded when the media workspace is opened and after actions. Selecting the view of media on loan loads it again, so a date change while the application is open is picked up.

### The view of media on loan takes the state from the open loan

It shows the overdue label when the item's open loan is overdue. The view of all media and the item status badge stay unchanged; the item's own status remains `borrowed`, since overdue is a property of the loan.

### Verification

Cover both rules, the desktop read paths and desktop extension in a headless check that CI already runs, building test dates from local date parts. Browser mode needs one initial loan that is past due and one that is not; give the latter a due date relative to the current time so it does not expire.

## Risks / Trade-offs

- [Extending an overdue loan forgives the late days, and the record no longer shows it was late] → Accepted; there are no fees or lateness history.
- [An open screen does not change at midnight] → Accepted; opening the media workspace or generating a report reloads.
- [Due dates stored before this change were calculated as multiples of 24 hours] → Left as stored; they are shown and judged by the date they fall on.
- [Checkout and return dates are still shown as UTC dates] → Accepted as out of scope; they do not affect overdue.
- [Changing the computer's time zone or clock changes the result] → Expected for a local desktop application; nothing is persisted.

## Migration Plan

No data migration. Reverting the change restores the previous display with the same stored data.
