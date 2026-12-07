# Proposal

## Why

Staff currently switch between the catalog and a separate management area to work on the same records, while migration has its own top-level destination. A task-oriented workspace should make everyday library work direct and reserve Management for administrative tools.

## What Changes

- Provide one persistent navigation with Catalog, Loans, Patrons, and Management. Each everyday workspace includes the existing relevant record and circulation actions, without a separate management mode.
- Make catalog editing available from the open record and provide person management directly in Patrons.
- Show Reports, CSV import, Settings, and Migration in a full-width Management overview. Open each tool in the workspace with Management selected and a breadcrumb back to the overview.
- Preserve existing validation, confirmations, safety notices, desktop and browser capability boundaries, and supported circulation workflows. Do not add business operations or change roles.

## Capabilities

### New Capabilities

- `staff-navigation`: Staff workspace navigation, direct access to existing record and loan workflows, and administrative tool navigation.

### Modified Capabilities

None.

## Impact

The renderer's main navigation, catalog and loan details, management views, migration entry, translations, styles, and UI tests are affected. Existing Electron bridge, persistence, browser fixture capabilities, and migration and backup safety behavior remain in place.
