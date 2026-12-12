# Tasks

## 1. Unify the media workspace

- [x] 1.1 Replace the separate Catalog and Loans primary navigation destinations with the shared media workspace and all-media/on-loan view controls; verify the active navigation and each view in the browser UI.
- [x] 1.2 Preserve catalog add/edit/delete actions in the all-media view and return/renew actions in the on-loan view; verify existing validation, restrictions, and circulation confirmations remain available.
- [ ] 1.3 Add browser coverage for switching views, counts, detail/back navigation, and circulation actions; run the focused browser tests.

## 2. Implement shared filtering and search

- [ ] 2.1 Implement all-query-word matching across the existing searchable fields and exact inventory-number/normalized-ISBN ranking; add tests for reordered cross-field terms, partial-word coverage, and ranking.
- [ ] 2.2 Add the initially-off availability filter to the shared media list; test that it includes all statuses when off and only available media when on.
- [ ] 2.3 Update translations and search/filter accessible labels for the shared list; verify English and German UI labels.

## 3. Verify integration

- [ ] 3.1 Run `npm run build` and `npm run test:browser` with the dev server on `127.0.0.1:5173`; verify existing browser fixture identification and no regressions in Catalog, Loans, or circulation workflows.
- [ ] 3.2 Run `npm run test:desktop` with fictional isolated data; verify the shared views and checkout/return/renewal behavior through the Electron API.
