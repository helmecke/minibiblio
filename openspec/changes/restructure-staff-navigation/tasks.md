# Tasks

## 1. Workspace shell

- [x] 1.1 Replace the primary navigation with Catalog, Loans, Patrons, and Management, and move nested tool state into the main shell; verify active navigation and keyboard access in German and English.
- [x] 1.2 Remove the persistent inner sidebar and duplicate header while retaining full-width content and persistent shell scrolling; verify navigation and layout at narrow and tall content sizes.

## 2. Everyday workspaces

- [x] 2.1 Integrate existing desktop catalog find, add, edit, and delete actions into Catalog, including editing the selected record and refreshing its details; extend Electron UI tests to check valid saves, confirmations, and linked-loan deletion restrictions.
- [x] 2.2 Place existing desktop person search, add, edit, and delete actions directly in Patrons and refresh shared patron data; extend Electron UI tests for record changes, validation, and linked-loan deletion restrictions.
- [x] 2.3 Preserve checkout, return, renewal, loan periods, notes, history, and availability checks in applicable Catalog and Loans contexts; extend Electron circulation tests to exercise both contexts and checkout persistence after restart.
- [x] 2.4 Retain browser fictional-data labeling and in-memory circulation without exposing desktop-only record management; update browser tests to cover navigation, checkout, return, renewal, and unavailable desktop functionality.

## 3. Administrative tools

- [x] 3.1 Build the full-width Management overview with Reports, CSV import, Settings, and Migration, and provide breadcrumb return with Management selected; verify each tool opens and returns without a second persistent sidebar.
- [x] 3.2 Move existing reports, CSV import, and settings including backup/restore into their tools without changing their behavior; update Electron UI tests for reports, CSV preview/import, settings, and restore confirmation.
- [x] 3.3 Move legacy migration into Management separately from CSV, retaining notices, preview, confirmation, errors, and data refresh; update migration and validation tests using fictional data.

## 4. Integration verification

- [ ] 4.1 Run `npm run build` and the relevant browser and Electron UI suites, including `npm run test:desktop`, `tests/parity-ui.mjs`, `tests/keyboard-ui.mjs`, `tests/validation-ui.mjs`, `tests/migrated.mjs`, and `tests/backup-restore-ui.mjs`; record any environment limitations.
- [ ] 4.2 Verify end-to-end navigation, focus, translations, layout, and safety notices in an isolated Electron profile and browser mode using fictional data; confirm existing workspace presentation and desktop persistence requirements still hold.
