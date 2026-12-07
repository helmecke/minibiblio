# Proposal

## Why

The workspace used substantial space for introductory banners, headings, and outer margins, leaving less room for library content. Long catalogs also need a usable scrolling area while navigation and context remain available.

## What Changes

- Use the available workspace width without outer main-content padding or margins, and remove redundant introductory headings and the browser demo banner.
- Keep the main header, footer, and sidebar in place while the main content scrolls; allow the sidebar to scroll when its contents do not fit.
- Present catalog and loan list counts and the browser-mode fictional-data label in the content header instead of a table footer, and remove the extra search-field icon and rounded catalog-panel corners.
- Expand the fictional browser catalog by 50 records to support scrolling tests. This does not add paging or modify persistent desktop data.
- Preserve functional headings, detail actions, and safety notices.

## Capabilities

### New Capabilities

- `workspace-presentation`: Workspace layout, persistent navigation chrome, and catalog and loan list presentation.

### Modified Capabilities

None.

## Impact

- Renderer layout and list presentation in `src/main.tsx`, `src/Parity.tsx`, and `src/tailwind.css`.
- Browser-only fictional records in `src/browser-api.ts`; desktop library persistence and APIs are unchanged.
- Interface design guidance in `AGENTS.md`.
- The changes have already been applied in the current checkout; this proposal records them retrospectively.
