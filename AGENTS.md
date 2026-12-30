# MiniBiblio

Use English for all development work, including code, identifiers, comments, documentation, and every OpenSpec change artifact. Use other languages only for translations.

## Interface design

- Let lists and tables use the available workspace width without outer main-content padding or margins, and limit item pages and forms to a reading width (`.reading`, `.details`). Avoid separate introductory page-heading blocks and demo banners; retain functional section headings, detail titles, and safety notices.
- Colours and shadows live only in `src/theme.css` (light and dark); `tests/theme-contrast.mjs` enforces that and the text contrast. Fields keep `--control-border`; only buttons with text use the lighter `--button-border`.
- Titles use Source Serif 4, everything else Public Sans, both bundled as files (never `data:` URLs, which the CSP blocks).
- Each administrative tool opens from its own sidebar entry; there is no Management overview page.
- A form holds its input as one draft object and registers it with `useUnsaved(draft, baseline)` (`src/unsaved.ts`); without that, Ctrl+F drops the input unasked.

## Internet access and covers

- `electron/lookup.ts` alone names the external services, and the session made by `lookupFetch()` in `electron/main.ts` is the only way out; share that instance. It reaches only the permitted hosts.
- A picture of the German National Library is display only: never write it to the library, a backup, a file or a save call. The library keeps its ISBN.
- Automated tests never contact the real services. `MINIBIBLIO_TEST_LOOKUP=tests/fixtures/lookup` replaces the network in a test profile; without it, a test profile refuses every request. Only `scripts/desktop-isolated.mjs` sets the value `network`, which lets its profile reach the real services for testing by hand. Fixture pictures are self-made, not real covers.
- The media list and item page show the cover or the spine (`src/Cover.tsx`); Lending, Loans and person lists keep the spine.
- The catalog form and new copies share `src/screens/LookupField.tsx`.

## Desktop development

- Run `npm ci` at the root with Node.js 24+ (Windows CI uses 26). This is a Windows-first Electron development preview; the retired Next.js/FastAPI stack, PostgreSQL, and Docker are not desktop dependencies.
- `src/main.tsx` uses `window.library` (`src/api.ts`) through the sandboxed `electron/preload.ts`; `electron/main.ts` handles IPC and owns `node:sqlite` via `electron/database.ts`. Electron loads the built renderer at `minibiblio://app/index.html`. Vite dev uses fictional in-memory circulation data that resets on reload; use Electron to verify IPC, management, migration, or persistence.
- Use `npm run desktop:isolated` for hands-on testing. It builds and seeds a disposable `minibiblio-test-*` profile under the OS temp directory via `MINIBIBLIO_TEST_DIR`, and its ISBN lookup contacts the real services unless the caller has set `MINIBIBLIO_TEST_LOOKUP`. Plain `npm run desktop` opens the normal `%APPDATA%\MiniBiblio\MiniBiblio.sqlite` profile, which starts empty and never automatically migrates the old Preview profile. Test only with fictional data and backups.

## Verification

- `npm run build` type-checks before bundling the renderer and Electron. `npm run test:desktop` builds first; other Electron UI scripts require a current build (for example, `node tests/catalog-title-wrap.mjs`).
- For `npm run test:browser`, first start `npm run dev` on `127.0.0.1:5173`. The test defaults to Windows Edge; set `BROWSER_PATH` for another Chromium executable, and `BROWSER_TEST_URL` if this checkout's server is on another port.
- `npm test` runs headless checks only: database initialization, legacy-import validation, signing mode, review regressions, library and acquisition rules, the ISBN lookup (`npm run test:isbn`), stocktake rules (`npm run test:stocktake`), and the theme check. `node tests/stocktake-ui.mjs` checks the stocktake screen in Electron after a build. `node tests/isbn-lookup-network.mjs`, `node tests/isbn-lookup-connections.mjs`, `node tests/isbn-lookup-ui.mjs`, `node tests/cover-picture-ui.mjs` and `node tests/covers-ui.mjs` check the lookup and covers in Electron after a build. `node tests/workspace-ui.mjs` covers theme, layout, navigation, the search shortcut and remembered preferences; `node tests/screenshots-ui.mjs` writes every screen to `evidence/screenshots/` for review by eye. Windows CI also runs `node tests/profile-isolation.mjs` and `npm run test:installer-safety`; GUI and installed-app acceptance are manual. See `docs/development.md` for the check of each area, and its section "Differences from the earlier web application" before claiming legacy workflow parity.
- Documentation has one home per fact: `README.md` (overview and first steps), `docs/user-guide.md` (staff), `docs/development.md` (developers), `docs/releasing.md` (maintainer), `CONTRIBUTING.md` (contributors). Extend these instead of adding documents at the root; `legacy-export/` keeps its own because it is copied and used on its own.

## Legacy data and releases

- Export/import: read `legacy-export/README.md` first. The standalone Python 3.13 exporter has its own `uv.lock`; its unit tests use fictional fixtures without PostgreSQL. Real export requires an explicitly authorized offline PostgreSQL copy. Keep DSNs secret and unencrypted exports private; treat SQL dumps as executable input and restore only to an authorized isolated disposable instance.
- Packaging: `npm run package:win` produces an unsigned installer; `.github/workflows/release.yml` publishes it (`docs/releasing.md`, "Publish a release"). Follow `docs/releasing.md` for signature verification and clean Windows VM acceptance before making release claims; process-kill checks do not prove power-loss recovery.
