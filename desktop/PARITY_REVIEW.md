# Bounded everyday-workflow review

This compares repository behavior with the isolated Electron preview; it is not
a clean-VM, screen-reader, release-security, or production-data certification.

- **Catalog and patrons:** legacy `api/routers/catalog.py` and `patrons.py` and
  their admin screens provide search, create, edit and delete. The desktop
  management screens expose these operations and fields. Deletes with linked
  loans are rejected rather than cascading. `tests/parity-ui.mjs` exercises
  create/edit/delete through the renderer and bridge; `tests/keyboard-ui.mjs`
  creates both using the keyboard.
- **Circulation:** `api/routers/loans.py` provides checkout, return, extension,
  dates and notes. Desktop checkout, return and extension use transactions and
  retain notes and history. `tests/migrated.mjs` covers the real bridge with an
  exported fictional PostgreSQL fixture and restarts. The legacy and desktop
  screen layouts differ.
- **CSV:** legacy `api/routers/import_router.py:215-254` detects duplicates only
  by `catalog_id`; `create` falls through to insertion **with the same ID**.
  `alembic/versions/d5f9316aa91f_create_catalog_items_table.py:25-30` makes
  `catalog_id` unique while ISBN is indexed but not unique. The duplicate-ID
  insert therefore cannot commit; the outer handler rolls back. Desktop offers
  skip/update for duplicate IDs and permits separate copies with the same title
  and ISBN when catalog IDs differ. The renderer test imports two such copies
  and checks both IDs. Preview also identifies duplicate IDs.
- **Reports:** the legacy UI has patron history and yearly statistics; the
  desktop implements those views, including monthly and top-item counts. The
  renderer/bridge test opens each report with synthetic records.
- **Settings:** legacy `api/routers/settings.py:100-125` previews the next ID
  without incrementing the counter. Desktop previews the draft format/counter
  through the preload bridge without writing settings; the test checks that
  the later generated ID matches and the preview did not mutate saved values.
  Loan and extension periods are persisted and used by circulation.
- **Keyboard, themes and language:** tests exercise skip link, focus indication,
  keyboard catalog/patron creation, reports, settings preview, checkout and
  Escape focus restoration, as well as German/English navigation and validation.
  Management now follows the active dark theme and exposes a single main
  landmark. Native file-selection and OS screen-reader behavior have not been
  comprehensively tested.
- **Legacy migration:** exporter and importer accept export version 1 and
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
