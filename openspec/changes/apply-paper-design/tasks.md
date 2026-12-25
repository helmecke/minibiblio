# Tasks

Every task ends with `npm run build` and `npm test` passing and is committed on its own. UI scripts need a current build and use disposable profiles. A test is changed only where a spec delta changes the behaviour it asserts; state which one in the commit.

`npm run test:browser` expects a dev server on `127.0.0.1:5173` that serves this checkout. Do not stop a server you did not start; if another checkout holds the port, say so and ask.

`tests/workspace-ui.mjs` is one new Electron script that grows with the tasks below.

## 1. Fonts and theme

- [ ] 1.1 Add the two font packages, apply Public Sans and serif titles, keep fonts out of `data:` URLs, and ship both OFL texts from `public/licenses/`; create `tests/workspace-ui.mjs` to verify that both families are loaded after a reload, that every request is `minibiblio://`, that no CSP violation is logged, and that the built CSS contains no `data:font`; `node tests/catalog-title-wrap.mjs` still passes. (AC2)
- [ ] 1.2 Add `src/theme.css` with the tokens of `design.md`, move every colour in the other stylesheets and both dialog backdrops onto them, and remove the `--p-*` set; add `tests/theme-contrast.mjs` to `npm test`; update the dark-background assertion in `tests/keyboard-ui.mjs`. Verify the contrast check passes, a search for colour literals (`#…`, `rgb(`) in `src/` finds them only in `theme.css`, and `node tests/keyboard-ui.mjs` passes. (AC1, AC3)
- [ ] 1.3 Restyle panels, lists, controls, dialogs, and notices with thin rules, small corners, shadows on floating layers only, and one focus outline; extend `tests/workspace-ui.mjs` to check a 3 px outline on a sidebar entry, a button, an input, and a select in both themes, and run `npm run test:browser`, `node tests/parity-ui.mjs`, and `node tests/review-ui.mjs`. (AC1, AC3)

## 2. Navigation

- [ ] 2.1 Put the five tools under the Management group in the sidebar, remove the overview page and its breadcrumb button, and give each entry its own icon; update every test that uses `.management-overview`, the sidebar label list, or the "Verwaltung" or "Management" button, and replace the overview assertions in `tests/staff-management.mjs` with direct entries, active marking, and both languages. Verify no `management-overview` remains in `src/` or `tests/`, and run `npm run test:browser`, `npm run test:desktop`, `npm run test:acquisitions-ui`, `npm run test:branding`, and the `staff-*`, `parity`, `review`, `validation`, `overdue`, `keyboard`, `backup`, and `crash-recovery` UI scripts. (AC5)

## 3. Layout

- [ ] 3.1 Limit item pages and forms to a reading width while tables and lists stay full width; in `tests/workspace-ui.mjs` verify at a 1600 px wide window that the media and patron lists span the workspace and that the item page, catalog editor, patron form, and settings do not, and that at 620 px nothing is cut off; run `node tests/staff-shell.mjs` and `node tests/review-ui.mjs`. (AC6)
- [ ] 3.2 Replace list covers with coloured spines and tighten the list chrome; in `tests/workspace-ui.mjs` add media up to more than eight and verify at 1366 by 688 that eight rows are completely visible in both languages, and that a long title is shown in full; run `node tests/catalog-title-wrap.mjs`. (AC4)
- [ ] 3.3 Rebuild the item page as spine, serif title, status, actions, label and value rows, and loan history; update only the selectors for the moved status badge and removed cover in `tests/browser.mjs`, `tests/desktop.mjs`, `tests/acquisitions-ui.mjs`, `tests/overdue-ui.mjs`, `tests/review-ui.mjs`, and `tests/behavior/checkout.spec.mjs`, and run them, `npm run test:behavior` included. Verify actions for available, borrowed, and retired media are all still offered.
- [ ] 3.4 Give overdue loans their own colour in the on-loan view, item history, and patron report; extend `tests/overdue-ui.mjs` to verify, in both languages and themes, that label and computed colour differ from a normal loan in all three places, and run `npm run test:browser`. (AC10)

## 4. Faster daily work

- [ ] 4.1 Restore the list scroll position on every return from an item page and start item pages at the top; in `tests/workspace-ui.mjs` verify search, view, availability filter, and scroll position after Back, after delete, and after closing the editor. (AC7)
- [ ] 4.2 Focus the catalog search once at start; update the first-Tab assertions in `tests/browser.mjs` and `tests/keyboard-ui.mjs` to check the focused search and reach the skip link backwards; verify in `tests/workspace-ui.mjs` that typing right after start filters the list, and run `npm run test:browser` and `node tests/keyboard-ui.mjs`. (AC8)
- [ ] 4.3 Add the Ctrl+F shortcut; in `tests/workspace-ui.mjs` verify it from Patrons, each tool, an item page, the catalog editor, and a scrolled list, that it keeps the dialog open in checkout and retirement, and that Ctrl+Alt+F does nothing. (AC8)
- [ ] 4.4 Persist language and theme; in `tests/workspace-ui.mjs` close and reopen the same profile and verify English and dark are restored and a new profile starts German and light; make tests that relaunch a profile tolerate the kept language, and run `node tests/crash-recovery.mjs` and `npm run test:behavior`. (AC9)

## 5. Guidance and acceptance

- [ ] 5.1 Update "Interface design" in `AGENTS.md` (one theme file and fonts, full-width lists, limited-width pages and forms, no Management overview) and the affected statements in `DESKTOP.md` and `PARITY_REVIEW.md`; verify each statement against the running application.
- [ ] 5.2 Add `tests/screenshots-ui.mjs`, which captures every screen and dialog in light and dark into `evidence/screenshots/`: all, on-loan, and retired media, item page, catalog editor, checkout, return, and retirement dialogs, patron list and form, each acquisitions section, reports, CSV import, settings, and migration. Run it at 1366 by 688, look at every image for unthemed areas, clipping, and overflow, fix what is found, and report the file list. (AC1)
- [ ] 5.3 Run `npm run build`, `npm test`, `npm run test:browser`, `npm run test:behavior`, `node tests/profile-isolation.mjs`, `npm run test:installer-safety`, and every Electron UI script; for `migrated`, `preview-backup-restore`, and `installed`, run them if their fictional inputs or disposable VM exist and otherwise report them as not run. Review `git diff main -- tests` and confirm each changed assertion traces to a spec delta. (AC16)

## Workflow follow-up

- Check by eye on the small laptop that the style and row density suit daily work.
- Sync the spec deltas when archiving.
- Plan the follow-up change `speed-up-circulation`: a separate Loans screen, a person page, lending several media at once, and one-click return with Undo.
