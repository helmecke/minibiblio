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
- A sticky list header, a theme that follows the operating system, or unsaved-change warnings for ways of leaving a form other than Ctrl+F.

## Decisions

### One theme stylesheet with semantic tokens

A new `src/theme.css` defines all colours, the two font families, radii, and the floating shadow on `.app` and `.app[data-theme="dark"]`, including `color-scheme` so that native selects, date inputs, and scrollbars follow. Dialogs drawn by the application portal into `.app`, so they inherit; native confirm and file dialogs belong to the operating system and are not themed. `style.css`, `tailwind.css`, and `parity.css` keep only layout and component rules that reference the tokens; the `--p-*` set and the dark overrides for `.parity` are removed. No colour value or shadow may remain outside `theme.css` (see the check below). Merging all stylesheets into one file was rejected: it enlarges the diff without changing the result.

Initial values (our own; all text pairs are at least 5.6:1, the borders of inputs, selects, and checkboxes at least 3:1):

| Token | Light | Dark |
| --- | --- | --- |
| page background | `#f7f5f0` | `#161512` |
| panel | `#ffffff` | `#1f1e1a` |
| sidebar | `#f0ede6` | `#1a1916` |
| hover | `#f3f1ea` | `#292722` |
| ink | `#1d1c19` | `#ece9e1` |
| muted ink | `#5d5950` | `#aca79b` |
| thin rule | `#e3dfd5` | `#35332d` |
| control border (inputs, selects, checkboxes) | `#858074` | `#7a766b` |
| button border (buttons with text) | `#cbc6b9` | `#4b483f` |
| accent (ink blue) | `#2a4a7c` | `#9db9e8` |
| text on accent | `#ffffff` | `#111a28` |
| accent tint | `#e7ecf5` | `#252e40` |
| available | `#2d6844` on `#e8f1eb` | `#94cba7` on `#1e2e24` |
| on loan | `#77500d` on `#f7eeda` | `#e3bd74` on `#322917` |
| overdue | `#9c2b20` on `#fae7e4` | `#f3a197` on `#3b221e` |

Corners are 3 to 4 px; panels and lists are separated by 1 px rules; only dialogs and the skip link have a shadow. The media list panel stays flush with square corners. The focus indicator is a 3 px accent outline. A button is identified by its text, which meets 4.5:1, so its border is light and has no contrast minimum; only button rules may use that token. Views and sections (media views, acquisitions) are text tabs without a box, with a 2 px accent underline on the open one; they stay buttons with `aria-pressed`.

The six spine colours, the neutral spine, the text on covers while they still exist, the dialog backdrop, and the floating shadow are tokens too.

`tests/theme-contrast.mjs` runs in `npm test` and does two things. It reads the tokens from `theme.css` and computes the WCAG ratios for every used text pair (4.5:1) and for focus and field borders (3:1); it also fails if the button border token is used outside a button rule. And it fails on any colour written outside `theme.css` in `src/**/*.{css,ts,tsx}`:

- hex values and `rgb`, `hsl`, `hwb`, `lab`, `lch`, `oklab`, `oklch`, and `color()` functions;
- in colour, background, border, outline, fill, stroke, accent-colour, caret, and shadow declarations (stylesheets and style props), any word left after removing `var()`, lengths, line styles, and `none`, `transparent`, `currentColor`, `inherit`, and `inset`, which catches named colours such as `color:white`;
- Tailwind colour utilities (`text-white`, `bg-black`, `border-red-500`, `bg-[#…]`, `text-[red]`, `[color:red]`) and `shadow` or `shadow-*` utilities that do not take a token.

The word rule also covers gradients, `drop-shadow`, `text-decoration`, `scrollbar-color`, custom properties (which outside `theme.css` may therefore hold only lengths, keywords of the list, or `var()`), and the string literals of a conditional style value. A style value without any string literal, such as `color: mark`, is reported.

The check is a text search, not a parser. It does not see a style object built elsewhere (`style={styles}`), shorthand properties (`style={{ color }}`), a variable beside a literal (`late ? mark : "var(--text)"`), class names or values assembled from parts, styles set from script (`element.style`), spreads, or colours inside image files.

Token pairs cannot show which tokens a rule combines: white on the dark accent is 1.99:1. So `tests/workspace-ui.mjs` also reads the computed text and background colours of the primary button and the active sidebar entry in both themes and requires 4.5:1. The same script asserts the paper look from computed styles: page, panel, text, and accent equal the tokens above, titles resolve to Source Serif 4 and text to Public Sans, rules are 1 px, and corners at most 4 px. An accessibility library was rejected as a dependency for a dozen colour pairs.

### Fonts from npm packages, never inlined

Add `@fontsource-variable/source-serif-4` and `@fontsource-variable/public-sans` (both OFL-1.1) as development dependencies and import their CSS from the renderer. Vite copies the `.woff2` files into `dist/assets`, which the package already includes. Set `build.assetsInlineLimit` to return `false` for font files, so that no font becomes a `data:` URL; widening the CSP with `font-src data:` was rejected. Copy both licence texts to `public/licenses/` so that they ship with the application. Development dependencies keep the package free of a second copy in `node_modules`. System fonts remain the fallback for characters outside the bundled subsets.

Serif applies to screen, section, and dialog titles and to media titles in the list and on the item page; everything else uses Public Sans.

### Navigation is one level

`view` and `tool` collapse into one screen value: `catalog`, `patrons`, or a tool. The sidebar renders the group label "Management" as a non-interactive heading of a labelled group inside the existing `nav`, with the tools in the order Acquisitions, Reports, CSV import, Settings, Migration, each with its own icon and `aria-current`. The trailing "›" marks go. The breadcrumb shows "Management > tool" as plain text. In the narrow layout the entries stay icon-only with their accessible names, the group label is replaced by a rule, and the sidebar scrolls as today. In browser mode the tool entries stay and show the existing desktop-only messages.

### Reading width lives on the content, not on `#main`

`#main` keeps zero padding and margin, so lists stay flush and the existing shell tests stay valid. The item page (about 52rem) and forms (about 46rem: catalog editor, patron form, settings, migration, CSV file and options, report options, acquisitions forms) get a left-aligned maximum width with their own inner padding. The inner padding sits on the panels (`.parity-panel`, `.panel`), not on `.parity-content`, which `tests/review-ui.mjs` requires to stay at 0px. Tables (media, patrons, CSV preview, report results, acquisitions records) are not constrained, even when a narrow form sits above or below them, so the limit applies to the form element inside a panel rather than to the panel.

### Compact list and item page

The list rows use a spine about 6 by 32 px instead of the 37 by 48 px cover, with about 50 px row height. The top bar, list header, selection bar, table header, and footer are tightened so that eight rows fit into a 1366 by 688 content area, the realistic maximized window on a 1366 by 768 screen. The footer stays, slimmer. `wrapTitle` and its existing test are unchanged.

The spine colour is computed in the renderer from the category text (trimmed, case-insensitive hash onto the six colours; neutral without a category). Nothing is stored, and the colour the database still returns is not used. With six colours, different categories can share one. Choosing colours per category was rejected: it needs a setting and stored data.

The item page drops the cover column: spine, serif title, author, status badge, and actions form the head; details, description, and retirement data follow as label and value rows (`.facts`), then the loan section with history. At 1366 by 688 the head is fully visible without scrolling; the spine has a `.spine` class that the test uses. The patron form opens above the patron list with its first field focused, so that opening it is visible however long the list is; the patron search looks like the catalog search. The status badge is larger on the item page than in lists, and moves from the "About this item" panel into the head, so tests that read it there change their selector.

### Overdue is decided in one place

`Status` decides "overdue" itself from the copy's loan history (not retired and a loan with the derived status `overdue`), instead of receiving it only from the on-loan view, and gets an `overdue` class. The media lists and the item head therefore agree. Switching to any media view, including all media, reloads the list so that the marks are current. Item history and the patron report wrap the status word in a span with the overdue colour. No loan rule or stored data changes. The catalog editor's status field is the copy's stored status, not a loan state, and is unchanged.

### Back, start focus, and Ctrl+F stay in the renderer

- Store `#main.scrollTop` when a record is opened from the list and restore it in a layout effect when the list renders again, including after delete or retirement. Set the item page to the top. Sidebar navigation discards the stored value and shows the chosen screen from its top, also when it is already open. Keeping the list mounted but hidden was rejected because list and item page share one scroll container.
- Focus the search field once at application start, not on every mount of the list.
- A window `keydown` listener handles Ctrl+F (also Meta+F; never with Alt, because AltGr reports Ctrl+Alt on Windows; not with Shift) and calls `preventDefault`. Outside Catalog it does the same as selecting Catalog in the sidebar, then focuses search. Inside Catalog it closes an item page or editor, keeps view and filters, and focuses and selects the search text. While a checkout, return, retirement, or discard dialog is open it does nothing. An Electron global shortcut or menu accelerator was rejected: it needs IPC and would not work in browser mode.

### Unsaved input is compared per draft, not per field

Every form already holds its input as one draft object. A small hook, `useUnsaved(draft, baseline)`, compares the two as a whole (serialized) and registers the result with the app while the form is mounted; the shortcut asks only if any registration is dirty. New fields are covered without further code, and so are changes made by buttons, such as adding or removing a copy line. Typing a value back to the original counts as unchanged.

| Form | Draft | Baseline |
| --- | --- | --- |
| Catalog editor | `edit` | the loaded or blank item |
| Patron form | `edit` | the patron passed to `open` |
| Settings | `settings` and the periods text | the last loaded, saved, or restored values |
| CSV import | file chosen, duplicate handling, language | nothing chosen and the defaults; clean again after an import |
| Money, invoice, and donation forms | `draft`, including copy lines | the value when the form opened; hidden sections count |
| Legacy migration | a preview that can be imported, and consent; a rejected one does not count | nothing chosen |

Search and picker texts, report options, and the summary year are not input that would be saved, so they do not count. Listening for DOM `input` events was rejected: it misses button changes and cannot tell when input is back to its original value.

The question is a dialog drawn by the application ("Keep editing", which has initial focus and is what Escape does, or "Discard"), and keeping returns focus to the field that had it. `window.confirm` was rejected: it cannot be themed, and on Windows Electron can leave inputs without keyboard focus after it closes.

The question belongs to the shortcut only. Sidebar entries, Cancel, and Close behave as before.

### Preferences live in the renderer profile

Read `language` and `theme` from `localStorage` in the state initializers, ignoring unknown values, and write on change. The profile under `userData` persists it for the `minibiblio://app` origin; test profiles stay isolated. Storing them in SQLite was rejected: it needs new IPC, and restore or legacy import would overwrite a preference of this computer with library data.

## Risks / Trade-offs

- [A new form is added without `useUnsaved` and Ctrl+F drops its input] → The hook is the documented way to hold a draft; the shortcut test covers every existing form.
- [A dark-theme user sees a brief white window before the renderer loads] → Accepted; no change to the main process.
- [Window scaling above 100 % leaves less height than the eight-row budget] → The criterion is stated for 100 % scaling; the list still scrolls.
- [Persisted language breaks tests that relaunch one profile and expect German] → The persistence task updates them, among them `tests/crash-recovery.mjs`.
- [The browser test is bound to port 5173, which may serve another checkout] → Run it only against a server known to serve this checkout; never stop someone else's server.
- [Fonts change text metrics and title row heights] → The layout check and the title-wrap test run after the font task.

## Acceptance without a spec scenario

"Existing suites pass and tests change only where a spec changed" constrains how the change is delivered, not what a user can observe. It has no scenario; tasks verify it.

## Migration Plan

No data migration. Ship as one renderer change; rollback reverts the commits. The two `localStorage` keys are harmless to an older version.
