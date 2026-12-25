# Design

## Context

Observed on `main` (behaviour, not file layout, since the code is being restructured):

- Loans have a stored status (`active`, `returned`, `overdue`, `lost`). Checkout writes `active`, return writes `returned`; nothing writes `overdue`. Legacy import preserves it.
- "Open loan" already means `active` or `overdue` for checkout, return, extension, catalog editing, import validation, and the one-open-loan-per-copy database index.
- Due dates are stored as timestamps: checkout time plus a number of 24-hour days. Legacy import requires timestamps with an explicit offset. Extension adds days to the previous due date.
- Item history and patron report show the first ten characters of the stored timestamp, which is the UTC date.
- Item history already labels a stored `overdue`. The loans list only shows the item's status. The patron report shows the raw status code and counts only `active` as active.
- Browser mode has its own in-memory loans with no status, and its initial loans have no due date.

See `specs/circulation/spec.md` for the required behaviour.

## Goals / Non-Goals

**Goals:** one overdue rule shared by desktop and browser mode, testable without waiting or depending on the machine's time zone.

**Non-Goals:** schema or data migration, a background timer or live refresh at midnight, changes to due date or extension calculation, localizing other dates.

## Decisions

### Derive on read, keep storage as it is

The read paths that feed the loans list, item history and patron report report an open loan as `overdue` or `active` from its due date. Stored values are untouched, so backup, restore, import and every open-loan check keep working.

Alternative: update stored statuses at startup or on a timer. Rejected: it can be stale, needs writes to read correctly, and rewrites imported data.

Alternative: normalize stored `overdue` to `active` in a migration. Rejected: no behaviour depends on it once reads derive the state.

### One pure function with an injected "now"

The rule takes the loan and the current time and compares local calendar dates (year, month, day), not instants and not substrings of the ISO text. Both desktop and browser mode use it. A matching helper formats the displayed due date.

Alternative: compare the due instant with now. Rejected: a copy would become overdue during its due date, at the clock time of checkout.

Alternative: derive in the UI components. Rejected: the report and the lists would each need the rule, and the loan status would mean different things on each side of the bridge.

### Loans list takes the state from the open loan

The loans list shows the overdue label when the item's open loan is overdue. Catalog list and item status badge stay unchanged; the item's own status remains `borrowed`, since overdue is a property of the loan.

### Verification

Cover the rule and the desktop read paths in a headless check that CI already runs, building test dates from local date parts. Browser mode needs one initial loan that is past due and one that is not; give the latter a due date relative to the current time so it does not expire.

## Risks / Trade-offs

- [An open screen does not change at midnight] → Accepted; opening the loans list or generating a report reloads.
- [Adding 24-hour days across a daylight saving change can move a near-midnight checkout's due date by one local day] → Accepted; the displayed date and the overdue rule use the same value, so they never disagree.
- [Checkout and return dates are still shown as UTC dates] → Accepted as out of scope; they do not affect overdue.
- [Changing the computer's time zone or clock changes the result] → Expected for a local desktop application; nothing is persisted.
- [Parallel restructuring moves the read paths] → Rebase on the then-current `main` before applying and re-locate them by behaviour.

## Migration Plan

No data migration. Reverting the change restores the previous display with the same stored data.
