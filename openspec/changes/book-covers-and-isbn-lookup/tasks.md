# Tasks

## 1. Library format version 5

- [x] 1.1 Add the `item_covers` table with its checks as migration to version 5, with safety copy, second copy name, and checkpoint; verify in `tests/library-rules.mjs` that libraries of versions 3 and 4 upgrade with unchanged records, that an interrupted or failed upgrade leaves the previous version, and that a DNB row with a picture is refused
- [x] 1.2 Accept backups of versions 3, 4, and 5 in `electron/backup.ts`; verify that a round trip returns identical covers, that older backups restore without covers, and that a damaged or unknown version is refused
- [x] 1.3 Delete covers with their medium and on legacy import, and extend the import notice in both languages; verify with rule tests
- [x] 1.4 Update the version expectations in the existing tests and the upgrade and rollback section of `DESKTOP.md`; verify that `npm test`, `node tests/crash-recovery.mjs`, `node tests/backup-restore-ui.mjs`, and `node tests/preview-backup-restore.mjs` pass

## 2. Saving covers and details

- [x] 2.1 Add the cover types, return `cover` without contents from `listBooks` and `listCatalog`, and let `saveCatalog` keep, replace, or remove a cover in its transaction; verify with rule tests, including refusal of oversized and non-JPEG contents
- [x] 2.2 Extend `NewCopy` with publisher, year, and cover through IPC checks and `addCopy`; verify in `tests/acquisition-rules.mjs` that invoices and donations create complete copies and that a rejected invoice stores nothing

## 3. Lookup in the main process

- [x] 3.1 Write `src/isbn-lookup.ts` with the ISBN check and the merge into a draft; verify with a new headless `tests/isbn-lookup.mjs` covering ISBN-10 and ISBN-13, empty, equal, and different values, and the preset language
- [x] 3.2 Write `electron/lookup.ts` with the MARC and Open Library readers, merging, cover order, limits, and deadline; verify with trimmed recorded answers for non-sorting marks, bracketed years, volumes, several titles, unknown ISBN, malformed answers, one failing source, and a slow source
- [x] 3.3 Add the restricted in-memory session, the host filter, the `MINIBIBLIO_TEST_LOOKUP` replacement, and the IPC and preload calls; verify with an Electron test that a redirect to another host is not followed, that a test profile without recorded answers sends nothing, and that a request contains only the ISBN
- [x] 3.4 Add `tests/isbn-lookup.mjs` to `npm test` and the Windows CI job; verify that both run it

## 4. Showing covers

- [x] 4.1 Serve `cover/item` and `cover/dnb` addresses with the memory limit, the limit of four requests, and the pause after a failure; verify with an Electron test that a stored cover appears offline and that no DNB picture is found in the profile folder or a backup
- [x] 4.2 Add `src/Cover.tsx` to the media list and item page with the spine as fallback; verify in `tests/workspace-ui.mjs` that titles align, eight rows still fit at 1366 by 688, the head of the item page is visible with a cover, only rows in view are requested, and a failed picture shows the spine
- [ ] 4.3 Show publisher, language, and location on the item page in the desktop application; verify in `tests/staff-catalog.mjs`
- [ ] 4.4 Add covers to `tests/screenshots-ui.mjs`; verify the media list and item page by eye in both themes, and that `npm run test:theme` passes

## 5. Forms

- [ ] 5.1 Add decoding, turning, reducing, and re-encoding of pictures in the renderer; verify in an Electron test with a rotated JPEG containing a location, a PNG, a WebP, a file over 20 MB, and a file that is no picture
- [ ] 5.2 Add `LookupField` with status, messages, and offers to `CatalogEditor`, together with choosing and removing a cover, in both languages; verify with a new `tests/isbn-lookup-ui.mjs` covering filling, offers, typing during a lookup, late results, nothing found, no connection, cancel, and the question before discarding
- [ ] 5.3 Add the lookup, publisher, year, and cover to new copies in `CopyLines`; verify in `tests/acquisitions-ui.mjs` for an invoice with two new copies and for a donation

## 6. Documentation and overall check

- [ ] 6.1 Describe the lookup, sources, contacted hosts, what is stored, and cover rights in `README.md` and `DESKTOP.md`, and the new test commands and the test replacement in `DESKTOP.md` and `AGENTS.md`; verify that the documented commands run as written
- [ ] 6.2 Measure the library and backup size and the start of the media list with 1,000 stored covers; verify that the figures are recorded in `DESKTOP.md` and that the list opens without a noticeable delay compared with no covers
- [ ] 6.3 Run `npm run build`, `npm test`, and all interface tests affected; verify that they pass
- [ ] 6.4 Check by hand in an isolated profile against the real services with one German and one English ISBN, then without a connection; record the result in the pull request

## Workflow follow-up

- Archive the change on its branch with the canonical specs synced, after review.
