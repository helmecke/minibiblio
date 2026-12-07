# Tasks

The implementation was made before this change was recorded. The tasks below track verification and any corrections needed, rather than assuming the existing work is complete.

## 1. Workspace shell

- [x] 1.1 Verify the main content uses the workspace width without outer padding or margins across catalog, loans, management, and migration; correct any deviations and confirm the design guidance matches.
- [x] 1.2 Verify a long catalog scrolls while the main header, footer, and sidebar remain in place; check that a short window allows access to all sidebar controls.
- [x] 1.3 Verify keyboard navigation, focus visibility, dialogs, and content reachability at narrow widths and increased zoom; correct any layout regressions found.

## 2. Catalog and loans presentation

- [x] 2.1 Verify both lists omit redundant introductory headings and the demo banner, retain their functional title and search control, and display square panel corners without the trailing search icon.
- [x] 2.2 Verify filtering updates the displayed count in each list header, no count footer remains, and the fictional-inventory label appears in browser mode.
- [x] 2.3 Verify detail headings, circulation actions, and migration safety notices remain available after the layout changes.

## 3. Fictional catalog and integration

- [x] 3.1 Verify the browser catalog contains 50 additional fictional records with distinct identifiers, and that search and checkout/return still work with the expanded catalog; update any affected browser tests.
- [x] 3.2 Run `npm run build` and the relevant browser tests against the expanded catalog; record or resolve failures.
- [x] 3.3 Verify management, migration, and persistent circulation behavior in an isolated Electron profile with fictional data, following `DESKTOP.md`.

## Workflow follow-up

- Review and verify the completed change, then sync its canonical spec when archiving.
