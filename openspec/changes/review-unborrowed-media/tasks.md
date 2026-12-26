# Tasks

Every task ends with `npm run build` and `npm test` passing and is committed on its own. UI scripts need a current build and use disposable profiles.

## 1. Rule

- [x] 1.1 Add `src/cataloguing.ts` with only `compareInventoryNumbers`; verify in `tests/library-rules.mjs` with one list mixing "1/9", "2/09", "1/98", "1/2010", a space-padded "    3/9", a number with a three-digit year and other numbers in natural order, and with a fixed `today` on both sides of the two-digit pivot.
- [ ] 1.2 Send `created_at` as `addedAt` from `listBooks` (`electron/library.ts`, `src/api.ts`); verify in `tests/library-rules.mjs` that a new item has its creation time, that editing it and a CSV update keep it, that a CSV insert gets the import time, and that a legacy import keeps the exported value.
- [ ] 1.3 Add `src/collection-review.ts` with the filter, order, last loan date and boundary of `design.md`, and let `canRetire` use its test; verify in `tests/library-rules.mjs` (bundled like `src/domain.ts`), with a fixed `now`: never lent and old; lent on the day before and on the first day of the period; added on the first day; 29 February, with 1 March as the boundary; an ordinary day whose target year is not a leap year, which keeps its own month and day; several loans with different offsets; a returned loan that began before the period; retired, on loan, `borrowed` without a loan, damaged and lost copies; and the order, with ties on date and title broken by `compareInventoryNumbers` ("2/26" before "10/26", "10/25" before "2/26").

## 2. Catalog

- [ ] 2.1 Add the filter, the period choice, the two columns, the hint, the empty text, the labels of `design.md` and the header layout in `src/main.tsx`, `src/i18n.ts` and `src/style.css`; add `tests/collection-review-ui.mjs`, which sets old creation and loan dates in its profile's database while the application is closed, and verify there, in both languages: off at first with 3 years preset; each period; the columns and "Never lent"; the order; search with an exact number first; "Only available media"; selecting, the hidden count after turning the filter on, and retiring two listed copies; Back with filter, period and scroll position kept; off again after choosing Catalog in the sidebar; absent in the Retired view; the empty text. The leap-day boundary is covered headlessly in 1.3. Verify in `tests/browser.mjs` that browser mode offers no such filter. Run both, `node tests/workspace-ui.mjs` and `npm run test:browser`.
- [ ] 2.2 Add the filtered list to `tests/screenshots-ui.mjs`; run it at 1366 by 688 and check the light and dark images in German and English for wrapping, clipping and horizontal overflow of the header and table.

## 3. Guidance and acceptance

- [ ] 3.1 Describe the filter and its limits (the four points in `design.md`) in `DESKTOP.md`; verify each statement against the running application.
- [ ] 3.2 Run `npm run build`, `npm test`, `npm run test:browser`, `node tests/collection-review-ui.mjs`, `node tests/workspace-ui.mjs` and `openspec validate review-unborrowed-media --strict`, and confirm they pass.

## Workflow follow-up

- Sync the spec delta when archiving.
