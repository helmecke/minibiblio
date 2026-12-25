# Proposal

## Why

Finding a medium currently requires choosing between Catalog and Loans even though both workspaces search the same media records and differ mainly in which records they show. A unified media view would let staff search once and switch between the full catalog and active loans with filters.

## What Changes

- Replace the separate Catalog and Loans list destinations with one shared media view.
- Provide filters for the full catalog and for media on loan; retain applicable checkout, return, and renewal actions.
- Search by individual words, requiring every word to match across searchable fields regardless of order.
- Rank exact inventory-number and ISBN matches above other matches. Ignore spaces and hyphens when comparing ISBNs.
- Add an initially-off “Only available media” filter in the shared view.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `staff-navigation`: Replace separate Catalog and Loans destinations with one shared media view and filters.
- `workspace-presentation`: Define the shared list's search, filter, and result context.
- `circulation`: Preserve loan actions in the shared view.

## Impact

The renderer's catalog and loans list, primary navigation, search and status filtering, and browser/Electron verification will be affected. Existing media and circulation data remain unchanged.
