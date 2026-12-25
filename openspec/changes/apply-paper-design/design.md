# Design

## Context

See `proposal.md` for motivation. The relevant current state:

- Colours are spread over `src/style.css` (`--bg` and similar, plus many literals), `src/tailwind.css` (literals and dark overrides), `src/parity.css` (its own `--p-*` set), and two dialog backdrops in `src/main.tsx` and `src/RetireDialog.tsx`. `Inter` is named but never loaded.
- `index.html` sets `default-src 'self'` with no `font-src`, so fonts inlined as `data:` URLs would be blocked. Vite inlines assets below 4 KiB by default, and the font packages contain small subset files.
- `src/main.tsx` holds navigation, list, item page, `language`, and `theme` as component state. `#main` is the only scroll container; opening a record replaces the list, so the scroll position is lost. Search, view, and filter already survive Back.
- The application menu is removed, so Electron has no built-in find on Ctrl+F.
- Many UI tests navigate through `.management-overview`; `tests/keyboard-ui.mjs` asserts a fixed dark background; `tests/browser.mjs`, `tests/parity-ui.mjs`, `tests/staff-shell.mjs`, and `tests/review-ui.mjs` assert zero padding and, in the browser test, square list corners.
- `AGENTS.md` asks for full-width content without outer padding.

## Goals / Non-Goals

**Goals:**

- One token set that all stylesheets and dialogs use.
- Keep existing class names that tests use as hooks (`.parity*`, `.catalog-panel`, `.catalog-top`, `.book-link`, `.detail-head`, `.facts`, `.panel`, `.status`, `.sidebar nav`, `button.theme`), so that tests change only where behaviour changes.

**Non-Goals:**

- A rewrite in Tailwind utilities or a component library, or splitting `main.tsx` beyond what a task needs.
- Changes to the database, IPC, preload, or domain rules.
- Restyling the yearly summary PDF (`electron/summary-html.ts`): it is a printed document with its own CSP, not a screen.
- A sticky list header, a theme that follows the operating system, or unsaved-change warnings.

## Decisions

### One theme stylesheet with semantic tokens

A new `src/theme.css` defines all colours, the two font families, radii, and the floating shadow on `.app` and `.app[data-theme="dark"]`, including `color-scheme` so that native selects, date inputs, and scrollbars follow. Dialogs portal into `.app`, so they inherit. `style.css`, `tailwind.css`, and `parity.css` keep only layout and component rules that reference the tokens; the `--p-*` set and the dark overrides for `.parity` are removed. No colour literal may remain outside `theme.css`. Merging all stylesheets into one file was rejected: it enlarges the diff without changing the result.

Initial values (our own; all text pairs are at least 5.6:1, control borders at least 3:1):

| Token | Light | Dark |
| --- | --- | --- |
| page background | `#f7f5f0` | `#161512` |
| panel | `#ffffff` | `#1f1e1a` |
| sidebar | `#f0ede6` | `#1a1916` |
| hover | `#f3f1ea` | `#292722` |
| ink | `#1d1c19` | `#ece9e1` |
| muted ink | `#5d5950` | `#aca79b` |
| thin rule | `#e3dfd5` | `#35332d` |
| control border | `#858074` | `#7a766b` |
| accent (ink blue) | `#2a4a7c` | `#9db9e8` |
| text on accent | `#ffffff` | `#111a28` |
| accent tint | `#e7ecf5` | `#252e40` |
| available | `#2d6844` on `#e8f1eb` | `#94cba7` on `#1e2e24` |
| on loan | `#77500d` on `#f7eeda` | `#e3bd74` on `#322917` |
| overdue | `#9c2b20` on `#fae7e4` | `#f3a197` on `#3b221e` |

Corners are 3 to 4 px; panels and lists are separated by 1 px rules; only dialogs and the skip link have a shadow. The media list panel stays flush with square corners. The focus indicator is a 3 px accent outline. The six spine colours and the dialog backdrop are tokens too.

`tests/theme-contrast.mjs` reads the tokens from `theme.css`, computes the WCAG ratios for every used text pair (4.5:1) and for focus and control borders (3:1), and runs in `npm test`. An accessibility library was rejected as a dependency for a dozen colour pairs.

### Fonts from npm packages, never inlined

Add `@fontsource-variable/source-serif-4` and `@fontsource-variable/public-sans` (both OFL-1.1) as development dependencies and import their CSS from the renderer. Vite copies the `.woff2` files into `dist/assets`, which the package already includes. Set `build.assetsInlineLimit` to return `false` for font files, so that no font becomes a `data:` URL; widening the CSP with `font-src data:` was rejected. Copy both licence texts to `public/licenses/` so that they ship with the application. Development dependencies keep the package free of a second copy in `node_modules`. System fonts remain the fallback for characters outside the bundled subsets.

Serif applies to screen, section, and dialog titles and to media titles in the list and on the item page; everything else uses Public Sans.

### Navigation is one level

`view` and `tool` collapse into one screen value: `catalog`, `patrons`, or a tool. The sidebar renders the group label "Management" as a non-interactive heading of a labelled group inside the existing `nav`, with the tools in the order Acquisitions, Reports, CSV import, Settings, Migration, each with its own icon and `aria-current`. The trailing "›" marks go. The breadcrumb shows "Management > tool" as plain text. In the narrow layout the entries stay icon-only with their accessible names, the group label is replaced by a rule, and the sidebar scrolls as today. In browser mode the tool entries stay and show the existing desktop-only messages.

### Reading width lives on the content, not on `#main`

`#main` keeps zero padding and margin, so lists stay flush and the existing shell tests stay valid. The item page (about 52rem) and forms (about 46rem: catalog editor, patron form, settings, migration, CSV file and options, report options, acquisitions forms) get a left-aligned maximum width with their own inner padding. Tables (media, patrons, CSV preview, report results, acquisitions records) are not constrained, even when a narrow form sits above or below them.

### Compact list and item page

The list rows use a spine about 6 by 32 px instead of the 37 by 48 px cover, with about 50 px row height. The top bar, list header, selection bar, table header, and footer are tightened so that eight rows fit into a 1366 by 688 content area, the realistic maximized window on a 1366 by 768 screen. The footer stays, slimmer. `wrapTitle` and its existing test are unchanged.

The item page drops the cover column: spine, serif title, author, status badge, and actions form the head; details, description, and retirement data follow as label and value rows (`.facts`), then the loan section with history. The status badge moves from the "About this item" panel into the head, so tests that read it there change their selector.

### Overdue styling reuses the existing decision

`Status` gets an `overdue` class in addition to the label it already chooses. Item history and the patron report wrap the status word in a span with the overdue colour. Where the label appears is unchanged: the view of all media and the item head still say "On loan".

### Back, start focus, and Ctrl+F stay in the renderer

- Store `#main.scrollTop` when a record is opened from the list and restore it in a layout effect when the list renders again, including after delete or retirement. Set the item page to the top. Sidebar navigation discards the stored value. Keeping the list mounted but hidden was rejected because list and item page share one scroll container.
- Focus the search field once at application start, not on every mount of the list.
- A window `keydown` listener handles Ctrl+F (also Meta+F; never with Alt, because AltGr reports Ctrl+Alt on Windows; not with Shift) and calls `preventDefault`. Outside Catalog it does the same as selecting Catalog in the sidebar, then focuses search. Inside Catalog it closes an item page or editor, keeps view and filters, and focuses and selects the search text. While a checkout, return, or retirement dialog is open it does nothing. An Electron global shortcut or menu accelerator was rejected: it needs IPC and would not work in browser mode.

### Preferences live in the renderer profile

Read `language` and `theme` from `localStorage` in the state initializers, ignoring unknown values, and write on change. The profile under `userData` persists it for the `minibiblio://app` origin; test profiles stay isolated. Storing them in SQLite was rejected: it needs new IPC, and restore or legacy import would overwrite a preference of this computer with library data.

## Risks / Trade-offs

- [Ctrl+F or a direct sidebar entry leaves a form and drops unsaved input] → Same behaviour as selecting a sidebar entry today; a warning would be a separate change.
- [A dark-theme user sees a brief white window before the renderer loads] → Accepted; no change to the main process.
- [Window scaling above 100 % leaves less height than the eight-row budget] → The criterion is stated for 100 % scaling; the list still scrolls.
- [Persisted language breaks tests that relaunch one profile and expect German] → The persistence task updates them, among them `tests/crash-recovery.mjs`.
- [The browser test is bound to port 5173, which may serve another checkout] → Run it only against a server known to serve this checkout; never stop someone else's server.
- [Fonts change text metrics and title row heights] → The layout check and the title-wrap test run after the font task.

## Acceptance without a spec scenario

"Existing suites pass and tests change only where a spec changed" constrains how the change is delivered, not what a user can observe. It has no scenario; tasks verify it.

## Migration Plan

No data migration. Ship as one renderer change; rollback reverts the commits. The two `localStorage` keys are harmless to an older version.
