# Design

## Context

The renderer shares a workspace shell across catalog, loans, management, and migration. Browser mode uses an in-memory library; desktop mode uses the Electron bridge and persistent SQLite data. The implementation is already present in the current checkout; this document records its design retrospectively. See `proposal.md` for motivation and the workspace presentation spec for observable requirements.

## Goals / Non-Goals

**Goals:**

- Keep the shell's navigation and context outside the main scrolling region.
- Apply common workspace sizing without changing circulation or persistence APIs.
- Make result counts reflect the same filtered collection as the displayed list.

**Non-Goals:**

- Implement pagination or alter the desktop database.
- Remove functional detail headings, actions, or migration safety information.

## Decisions

### Use a viewport-sized flex shell

The app shell uses the dynamic viewport height; the workspace is a flex column whose main area can shrink and scroll. Header and footer do not shrink, while the sidebar has its own overflow handling. This avoids fixed-position offsets and lets the browser allocate the remaining area. An alternative using fixed-position elements would require coordinating sidebar width and top and bottom offsets across responsive layouts.

### Put list context beside list controls

The catalog and loans views share a content header containing the existing title and search control, the filtered result count, and the fictional-inventory label in browser mode. Removing the separate table footer avoids duplicating list context. A separate introductory heading was rejected because it consumes space without adding a distinct action.

### Keep sample data in the browser fixture

The 50 additional fictional records are generated deterministically in the browser API, with distinct identifiers and varied metadata. They remain in memory and do not enter the desktop database or isolated desktop fixtures. Seeding the persistent library was rejected because these records are intended only for browser testing.

### Keep styling scoped to the shell and list panel

Shared main-area rules remove outer spacing and the width cap. Catalog and loan panels have square corners, while other functional panels retain their existing styling. Management content removes its redundant introductory heading and width cap without changing its own navigation.

## Risks / Trade-offs

- **Short or narrow windows** → The sidebar can scroll independently, and existing responsive layout rules remain in place. Verify that controls and main content remain reachable at small viewport sizes and browser zoom levels.
- **Nested scrolling and keyboard navigation** → Verify keyboard access, focus visibility, dialogs, and scroll behavior across catalog, details, management, and migration screens.
- **Larger fictional catalog** → Existing tests that assume six browser records may need adjustment; search and loan behavior must still be checked with the expanded list.
- **Browser and desktop differ** → Verify persistent-data and management flows in Electron rather than treating browser fixtures as desktop acceptance.

## Migration Plan

No data migration or new dependency is required. Ship the renderer and browser fixture changes together; rollback consists of reverting those changes and the corresponding design guidance, without touching existing library databases.
