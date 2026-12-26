# Proposal

## Why

Staff type every detail of a medium by hand, although the ISBN is enough to find most of them. Media are also recognised only by title and a category colour, while borrowers and staff often remember a book by its cover.

## What Changes

- A lookup button beside the ISBN finds one medium at a time on the internet, in the catalog form and for new copies on invoices and donations.
- The lookup fills empty title, author, publisher, year, and language fields. Where a field already holds something else, it keeps it and offers the found value. Genre, description, and location stay manual.
- Media can have a cover, shown on the item page and small in the media list in place of the coloured spine. This reverses the earlier decision not to show cover pictures.
- Open Library covers are stored in the library. Covers from the German National Library (DNB) are used only when Open Library has none, and are displayed from the internet without being stored.
- Staff can choose a picture file as the cover and remove a cover.
- The item page also shows publisher, language, and location.
- The library format gains storage for covers. Existing libraries are upgraded after a safety copy, and earlier backups stay restorable.
- The application makes internet requests for the first time: for a lookup that staff start, and to display DNB covers. Everything else keeps working offline.

Out of scope: new catalog fields, a lookup across the whole catalog, a cover grid, Google Books, and barcode scanning.

## Capabilities

### New Capabilities

- `isbn-lookup`: Finding a medium's details and cover by ISBN, what is filled or offered, and how failures and outgoing requests are handled.
- `media-covers`: The cover of a medium: its sources, storage, own pictures, removal, and display.

### Modified Capabilities

- `acquisitions`: New copies on invoices and donations can be completed by the lookup and carry all found details and the cover.
- `workspace-presentation`: Media with a cover show it in place of the coloured spine in the media list and on the item page, which also shows publisher, language, and location.
- `library-data`: Upgrade, backup, restore of earlier backups, and legacy import cover the new cover data.

## Impact

- **Main process:** a new lookup module and cover storage; changes to `electron/main.ts`, `preload.ts`, `library.ts`, `acquisitions.ts`, `migrations.ts`, and `backup.ts`. The library format moves from version 4 to 5, so version 0.4.0 cannot open an upgraded library.
- **Renderer:** `CatalogEditor`, `CopyLines`, the media list and item page in `src/main.tsx`, shared types, translations, and styles.
- **External services:** Open Library (with redirects to archive.org) and the DNB. Both receive the ISBN and, as with any web request, the internet address of the computer. No key or account is needed, and no runtime dependency is added.
- **Rights:** covers belong to their publishers. DNB refers questions about reusing covers to VLB, and the terms and request limits of its cover address are not established. The user chose display without storing, knowing this.
- **Tests and documentation:** version expectations in existing tests, new headless and interface tests that never contact the real services, and `DESKTOP.md`, `README.md`, and `AGENTS.md`.
