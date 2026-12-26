# Proposal

## Why

The yearly weeding round starts from memory: the application cannot say which media nobody has borrowed for years. Library advisory offices recommend reviewing such media yearly, often after 3 years without a loan, while keeping local history and classics by judgement.

## What Changes

- The list of all media in Catalog gets a filter "Not borrowed for" with 1, 2, 3 or 5 years; it is off at first and 3 years are preselected.
- While it is on, the list shows only copies that were neither lent nor added within that period, with the date of the last loan or "Never lent" and the date the copy was added, longest unused first.
- Retired copies and copies on loan are never listed.
- Staff select and retire from that list with the existing selection bar and retire dialog. Nothing is retired automatically, and nothing marks a copy to be kept: that stays staff judgement.
- The list says that only loans recorded in the application count.

## Capabilities

### New Capabilities

- `collection-review`: finding copies that have not been lent for a chosen period, as a basis for weeding.

### Modified Capabilities

None. Retiring, selection, search ranking, the availability filter and returning from a record keep their requirements.

## Dependency

None. This change is implemented before `speed-up-cataloguing`, so it brings that change's `compareInventoryNumbers` (`src/cataloguing.ts`) itself, and only that function; `speed-up-cataloguing` adds its other functions to the same file.

## Impact

- Renderer: `src/main.tsx`, new `src/collection-review.ts` and `src/cataloguing.ts`, `src/api.ts`, `src/i18n.ts`, `src/style.css`.
- Library: `electron/library.ts` also gives the renderer the creation date of each catalog record.
- Tests: `tests/library-rules.mjs`, `tests/browser.mjs`, `tests/screenshots-ui.mjs`, a new `tests/collection-review-ui.mjs`; `DESKTOP.md`.
- No change to the library format, backup, restore, legacy import or dependencies.

## Out of Scope

Automatic retiring, a "keep" mark or exclusion list, loan counts or usage statistics, a printed or exported weeding list (`export-catalog-csv`), further filters and sort choices (`add-shelving-details`), remembering the chosen period after a restart, and browser mode.
