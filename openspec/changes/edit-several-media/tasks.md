# Tasks

`speed-up-cataloguing`, `add-shelving-details`, and `print-labels` are merged and archived and `main` is merged into this branch.

Every task ends with `npm run build` and `npm test` passing and is committed on its own. UI scripts need a current build and use test profiles.

## 1. Library and bridge

- [ ] 1.1 Check the assumptions in the Context of `design.md` against the merged code (field and filter names, suggestion control, selection predicate, whether `Book` has the media type and whether "select all shown" exists); correct `design.md` and these tasks where they differ, and verify with `openspec validate edit-several-media --strict`.
- [ ] 1.2 Add `Library.editMany` and the media type on `listBooks`; verify in `tests/library-rules.mjs` that setting and clearing each field changes only that field, that a copy on loan keeps status, loan, and due date, that the return Undo of an edited copy still works, that unchanged copies keep `updated_at` and are not counted, that series volume is kept, that more than 500 copies work, and that a missing or retired copy in any position, a duplicate id, an empty list or change set, a `null` type, and an over-long or invalid value leave every record unchanged.
- [ ] 1.3 Expose `editMany` through `src/api.ts`, `electron/preload.ts`, and `electron/main.ts`, allowing only the five fields and no 500 limit; verify in a new `tests/edit-several-ui.mjs` that the call works over the bridge and that other fields (`status`, `title`) and malformed arguments are rejected with a code and change nothing.

## 2. Media list

- [ ] 2.1 Add "Select all shown" to the selection bar, unless present already; verify in `tests/edit-several-ui.mjs` that it selects exactly the copies shown under search and filters including one on loan, keeps earlier hidden selections and reports them, and is absent in the retired view and in browser mode (`npm run test:browser`).
- [ ] 2.2 Add the "Edit" action and the dialog with both steps, the labels of `design.md`, suggestions, and the success and refusal handling; verify in `tests/edit-several-ui.mjs`, by keyboard and in both languages, the spec scenarios for choices (unchanged, set, clear, empty value, nothing differs), the review counts with hidden copies and the replaced values, Back keeping the draft, cancel and Escape keeping the selection, refusal after a selected copy was deleted over the bridge while the review is open, and after saving the notice, new values, spine colour, cleared selection, and focus. Run `node tests/acquisitions-ui.mjs` for the selection and retiring behaviour.

## 3. Guidance and acceptance

- [ ] 3.1 Describe editing several media, including that it cannot be undone, in `DESKTOP.md`, and verify the text against the running application.
- [ ] 3.2 Add the dialog's two steps to `tests/screenshots-ui.mjs`; run it at 1366 by 688 in light and dark and look at each new image for clipping and overflow.
- [ ] 3.3 Run `npm run build`, `npm test`, `npm run test:browser`, `npm run test:behavior`, `node tests/edit-several-ui.mjs`, `node tests/workspace-ui.mjs`, `node tests/keyboard-ui.mjs`, `node tests/acquisitions-ui.mjs`, `node tests/profile-isolation.mjs`, and `openspec validate edit-several-media --strict`; report any that could not run.

## Workflow follow-up

- Sync the spec delta into `cataloguing` when archiving, after the changes it depends on.
