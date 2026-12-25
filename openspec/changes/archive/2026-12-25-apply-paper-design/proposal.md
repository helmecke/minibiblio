# Proposal

## Why

The interface looks unfinished and is slower for everyday work than it needs to be: three separate colour palettes, tools hidden behind an overview page, a catalog that loses the scroll position, and language and theme that reset on every start. One or two regular users on a small laptop need a simple, modern interface for an even mix of lending, lookup by title or author, and record keeping.

## What Changes

- Apply one "Paper" visual style to every screen, in light and dark: off-white background, white panels, near-black ink, one ink-blue accent, serif titles, thin rules, small corners, and shadows only on floating layers. Colour values are our own; no files are copied or installed from the design that inspired it.
- Bundle Source Serif 4 (titles) and Public Sans (everything else) so that they work offline.
- **BREAKING** (navigation): the sidebar shows Catalog and Patrons, then Acquisitions, Reports, CSV import, Settings, and Migration under a Management group. The Management overview page is removed.
- Lists use the full width; item pages and forms have a limited reading width.
- An item opens as a compact full page: coloured spine, serif title, status, actions, label and value rows, and loan history. Cover blocks are replaced by small coloured spines; there are no cover images.
- Back restores search, filters, and scroll position.
- The application starts in Catalog with the search field focused, and Ctrl+F opens catalog search from any screen (the key is an assumption), asking first if an open form holds changed input.
- Language and light or dark theme survive a restart.
- At 1366 by 768 the catalog shows at least eight media; long titles still wrap in full.
- Overdue loans are marked by text and colour wherever a loan state is shown, now also in the all-media list and on the item page.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `staff-navigation`: direct tool entries instead of the Management overview, start in Catalog search, a catalog search shortcut that protects changed input, and returning from a record to the unchanged list.
- `workspace-presentation`: one visual theme with bundled typefaces, readable contrast and visible focus, full-width lists with limited-width pages and forms, compact catalog rows, a compact item page, and remembered display preferences.
- `circulation`: overdue loans are marked by label and colour wherever a loan state is shown, in browser mode too.

## Impact

- Renderer: `src/main.tsx`, the screen components, `src/style.css`, `src/tailwind.css`, `src/parity.css`, a new shared theme stylesheet, `src/i18n.ts`, `vite.config.ts`, a small unsaved-input module and discard dialog.
- Two font packages as build-time dependencies, plus their licence texts in the built application.
- UI tests that navigate through the overview or assert old colours, layout, start focus, or a language that resets; new UI and contrast checks.
- `AGENTS.md` (Interface design), `DESKTOP.md`, `PARITY_REVIEW.md`.
- No change to the database schema, IPC, loan rules, retirement, closed years, backup, restore, migration safeguards, or the desktop and browser boundaries.

## Out of Scope

Cover images, barcode scanning, combined search, an overview dashboard, reservations, and fees. Until the follow-up change `speed-up-circulation`, loans stay a view inside Catalog next to all and retired media. That change will add a separate Loans screen, a person page, lending several media at once, and one-click return with Undo.
