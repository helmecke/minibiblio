# Supported historical schema

The exporter does not need the legacy API, SQLAlchemy, Alembic, or their source
files. `export_legacy.py` contains the exact projected columns, PostgreSQL
`udt_name` values, nullability, enum order, setting allowlist, and revision check.
Those constants are the executable **export compatibility** contract.

`supported-schema.sql` preserves the merged schema independently of the removed
legacy application. It is a hand-transcribed PostgreSQL DDL reference, not a
replacement for a source backup or the original migration runner. It includes
lengths, defaults, primary/foreign keys, unique and ordinary indexes, plus the
excluded users table. It contains no application rows or credentials.

Use the SQL only to understand the historical schema or build an **empty
disposable fictional fixture**. Never apply it to a restored source, change the
source revision marker, or run migrations to bypass an exporter refusal.
Do not treat passing export validation as a full schema audit: the exporter
does not validate lengths, defaults, indexes, or constraints. SQLAlchemy's
Python-side UUID and `onupdate` behavior does not create database defaults or
update triggers and is deliberately not represented as SQL.

## Provenance

Inspected source snapshot: repository commit
`81aed0a55e7db0a465fde521c55fce3b3efdc228`.
The original paths below are historical identifiers, not runtime dependencies.

The seven `alembic/versions/` files define this graph:

```text
8e0543dd7f8a_create_patrons_table.py
  -> d5f9316aa91f_create_catalog_items_table.py
  -> 24c1ec790252_create_loans_table.py
  -> 22c0e88d5964_add_app_settings_table.py
       -> 3a708b28b709_add_address_birthdate_to_patrons.py
       -> f1a2b3c4d5e6_add_users_table.py
  -> a55cdc127c38_merge_patron_updates_and_user_table.py (both branches)
```

The base creates patrons; subsequent linear revisions add catalog, loans, and
settings. One branch adds nullable patron address/birthdate, and the other adds
users and `userrole`. The merge changes no table definitions. The supported
`public.alembic_version` contains exactly one row: `a55cdc127c38`.

The exporter reads only `catalog_items`, `patrons`, `loans`, the allowlisted
`app_settings` rows, and `alembic_version`. It never reads users or password
hashes. The historical users schema is retained solely to identify what a full
backup can contain; restoring a full backup still requires private storage.
