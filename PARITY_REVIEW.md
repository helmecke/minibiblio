# Bounded everyday-workflow review

This compares historically inspected legacy behavior with the isolated Electron
preview; it is not a clean-VM, screen-reader, release-security, or production-data
certification. The legacy Next.js + FastAPI application and migration tooling
are retired from this checkout. Legacy paths below identify historical source
in Git history, not runnable files or current dependencies.

- **Catalog and patrons:** historical legacy `api/routers/catalog.py` and
  `api/routers/patrons.py` and their admin screens provided search, create, edit
  and delete. The desktop
  management screens expose these operations and fields. Deletes with linked
  loans are rejected rather than cascading. `tests/parity-ui.mjs` exercises
  create/edit/delete through the renderer and bridge; `tests/keyboard-ui.mjs`
  creates both using the keyboard. A name in Patrons opens the person page.
  While a medium is added, desktop also names the copies with the same ISBN,
  fills another copy from a record and suggests categories and locations in use;
  a new medium's language follows the interface (`tests/cataloguing-ui.mjs`).
  CSV and legacy imports keep their own defaults and are not checked for
  duplicate ISBNs.
- **Shelving details, filters and order:** desktop copies can record a call
  number, recommended age, series and volume, which the search finds along with
  category, location and publisher. The media list filters by category,
  location, language, media type and suitable age, and sorts
  (`tests/catalog-list-ui.mjs`, `tests/catalog-list.mjs`). The legacy export
  carries none of the four details, so a legacy import leaves them empty; CSV
  files carry them.
- **Circulation:** historical `api/routers/loans.py` provided checkout, return, extension,
  dates and notes. Desktop checkout, return and extension use transactions and
  retain notes and history. `tests/migrated.mjs` covers the real bridge with an
  exported fictional PostgreSQL fixture and restarts. The legacy and desktop
  screen layouts differ. Desktop lists open loans under Loans, records a return
  without a confirmation and can undo it while the application stays open, shows
  a person's current and past loans, and lends several media to one person in
  one transaction; the borrower is chosen by typing. `tests/loans-ui.mjs` covers
  these.
- **CSV:** historical legacy `api/routers/import_router.py` detected duplicates only
  by `catalog_id`; `create` fell through to insertion **with the same ID**.
  Historical `alembic/versions/d5f9316aa91f_create_catalog_items_table.py` made
  `catalog_id` unique while ISBN is indexed but not unique. The duplicate-ID
  insert therefore cannot commit; the outer handler rolls back. Desktop offers
  skip/update for duplicate IDs and permits separate copies with the same title
  and ISBN when catalog IDs differ. The renderer test imports two such copies
  and checks both IDs. Preview also identifies duplicate IDs. Desktop also
  exports the whole catalog as CSV, which the historical legacy import did not
  need to read back: its format column makes an unedited export import exactly,
  while status, retirement, loans and covers are not restored
  (`tests/library-rules.mjs`, `tests/parity-ui.mjs`). Opening the file in Excel
  is not covered by any automated test. By hand on 2026-12-28 (version not
  recorded), German Excel showed the values of a check file unchanged when opened
  by double-click; editing or saving there, other versions and other spreadsheet
  programs were not checked.
- **Reports:** the historical legacy UI had patron history and yearly statistics; the
  desktop implements those views, including monthly and top-item counts. The
  renderer/bridge test opens each report with synthetic records.
- **Settings:** historical legacy `api/routers/settings.py` previewed the next ID
  without incrementing the counter. Desktop previews the draft format/counter
  through the preload bridge without writing settings; the test checks that
  the later generated ID matches and the preview did not mutate saved values.
  Loan and extension periods are persisted and used by circulation.
- **Keyboard, themes and language:** tests exercise skip link, focus indication,
  keyboard catalog/patron creation, reports, settings preview, checkout and
  Escape focus restoration, as well as German/English navigation and validation.
  Every screen follows the chosen light or dark theme, which the desktop keeps
  with the language across restarts, and there is a single main landmark. The
  desktop starts in the catalog search; Ctrl+F returns to it and asks before
  dropping changed input (`tests/workspace-ui.mjs`). Native file-selection and
  OS screen-reader behavior have not been comprehensively tested.
- **Legacy migration:** the independent exporter and desktop importer accept export version 1 and
  merged Alembic revision `a55cdc127c38` only; unsupported revisions fail
  closed without import. The exporter excludes arbitrary custom settings and
  accounts by allowlist. See `legacy-export/README.md` for the supported schema
  and protected-file handling. `tests/validation-ui.mjs` tests refusal in the
  renderer without echoing untrusted revision text; `tests/migrated.mjs`
  covers a fictional exported source and import rollback.

The UI deliberately displays generic localized messages for unexpected bridge
failures, not raw database errors. Known validation categories are localized.
The tests do not establish exhaustive equivalence for every possible legacy
dataset, unusual CSV dialect, assistive technology or error condition.
