# Tasks

`speed-up-cataloguing` and `add-shelving-details` are merged and archived and `main` is merged into this branch. This change brings the selection of copies on loan itself.

Every task ends with `npm run build` and `npm test` passing and is committed on its own. UI scripts need a current build and use test profiles.

## 1. Library and bridge

- [x] 1.1 Check the Context of `design.md` against the merged code of the two earlier changes, and that the `retirement` delta keeps the scenarios of the canonical requirements it modifies; correct the artifacts where they differ and verify with `openspec validate edit-several-media --strict`.
- [x] 1.2 Add `src/edit-several.ts`, `Library.editMany`, and `ERR_CHANGED` with its messages; verify in `tests/library-rules.mjs` that setting and clearing each field changes only that field; that null and empty are equal, age 0 differs from no age and `"0"` equals 0, an entered `"00"` against a stored 0 counts as unchanged and keeps `updated_at`, and a stored value with surrounding spaces counts as different; that unchanged copies keep `updated_at` and are not counted; that a copy on loan keeps status, loan, and due date and the return Undo of an edited copy still works; that series volume is kept and more than 500 copies work; and that a missing or retired copy or a value changed since `before` (also on a copy that would not change) in any position, a duplicate id, an empty list or change set, a mismatched `before`, a `null` type, and an invalid value leave every record unchanged.
- [x] 1.3 Expose `editMany` through `src/api.ts`, `electron/preload.ts`, and `electron/main.ts`, allowing only the five fields and no 500 limit; verify in a new `tests/edit-several-ui.mjs` that the call works over the bridge with more than 500 copies and that other fields (`status`, `title`) and malformed arguments are rejected with a code and change nothing.

## 2. Media list

- [x] 2.1 Make every non-retired copy selectable and disable Retire with its hint while a chosen copy is on loan; change the assertion in `tests/acquisitions-ui.mjs` that a copy on loan cannot be selected; verify in a new `tests/edit-several-ui.mjs` by keyboard: a loaned copy is selected, Retire is disabled with the hint in both languages, unselecting it enables Retire, a selected copy that is then lent stays selected, the item page of a loaned copy still has Retire disabled, and a retired copy cannot be selected. Run `node tests/acquisitions-ui.mjs` and `node tests/keyboard-ui.mjs`.
- [x] 2.2 Add "Select all shown" to the selection bar and disable Retire above 500 chosen copies with its hint; verify in `tests/edit-several-ui.mjs` that it selects exactly the copies shown under search and filters including one on loan, keeps and reports hidden selections, and is absent in the retired view and in browser mode (`npm run test:browser`); that Retire is enabled at 500 and disabled with the hint at 501, also with some of them hidden, with the selection kept, in both languages; that with more than 500 chosen and one of them on loan both hints appear; and that the bridge still refuses to retire 501 and a selection holding a copy on loan.
- [x] 2.3 Add the "Edit" action and the dialog with both steps, the labels of `design.md`, suggestions, and the success and refusal handling; verify in `tests/edit-several-ui.mjs`, by keyboard and in both languages, the spec scenarios for choices (unchanged, set, clear, empty value, age 0, nothing differs), the review counts with hidden copies and the replaced values, Back keeping the draft, cancel and Escape keeping the selection, refusal with a refreshed review after a selected copy was changed or deleted over the bridge, and after saving the notice, new values, spine colour, cleared selection, and focus. Run `node tests/acquisitions-ui.mjs` for selection and retiring.

## 3. Guidance and acceptance

- [x] 3.1 Describe editing several media, including that it cannot be undone, and the retiring limit in `DESKTOP.md`, and verify the text against the running application.
- [x] 3.2 Add the dialog's two steps to `tests/screenshots-ui.mjs`; run it at 1366 by 688 in light and dark and look at each new image for clipping and overflow.
- [x] 3.3 Run `npm run build`, `npm test`, `npm run test:browser`, `npm run test:behavior`, `node tests/edit-several-ui.mjs`, `node tests/workspace-ui.mjs`, `node tests/keyboard-ui.mjs`, `node tests/acquisitions-ui.mjs`, `node tests/catalog-list-ui.mjs`, `node tests/collection-review-ui.mjs`, `node tests/profile-isolation.mjs`, `npm run test:desktop`, and `openspec validate edit-several-media --strict`; report any that could not run.

## 4. Corrections from the code review

- [x] 4.1 Show and send the review as it was read, renewed only after a refusal or on entering it again, and not confirmable after a failed reload; verify in `tests/edit-several-ui.mjs` with a list reload held until the review is open.
- [x] 4.2 Clear the load message after a later successful reload, keep focus on the selection bar after "Clear selection", set the number of copies apart before each replaced value, say "item" in English, and assert the number of replaced values in the layout check.

## Workflow follow-up

- Sync the `cataloguing` and `retirement` deltas when archiving, after the changes this depends on.
