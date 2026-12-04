# Selective legacy export v1

This standalone Python command reads an **explicitly authorized offline PostgreSQL
copy**. It does not import the API, read `.env`, migrate a database, run Docker,
restore SQL, or connect without an explicit DSN. Do not point it at production.

## Investigation and supported source

The contract follows `api/db/models.py` and all seven inspected
`alembic/versions/*.py` migrations. Only the merged Alembic head
`a55cdc127c38` in `public.alembic_version` is supported. Earlier branch heads,
multiple heads, missing/extra exported columns, changed types/nullability,
nonordinary tables, or changed enum definitions are rejected. Validation is
for export compatibility, not a full constraint/index audit.

Legacy `scripts/backup.bat` creates a full `pg_dump`; `scripts/restore.bat`
drops/recreates its target database and runs that SQL. Neither is invoked here.
Full backups include users/password hashes and are **not** selective imports.
If an authorized backup needs restoring, do so separately into a new isolated
disposable PostgreSQL instance; never run the legacy restore against a live
installation. Treat SQL dumps as executable, untrusted input.

## Commands (repository root)

Python 3.10+ and the existing `asyncpg` dependency are required for database
export. `uv run --no-sync` assumes dependencies have already been installed.
Set `MINIBIBLIO_LEGACY_EXPORT_DSN` through your local secure environment/session
mechanism, pointing at the offline copy. Prefer a dedicated role with only
CONNECT, schema USAGE, and SELECT on `alembic_version` and the four exported
tables. No SELECT on `users` is needed. Do not put credentials in command-line
arguments, checked-in files, screenshots, logs, or shell history.

```powershell
uv run --no-sync python desktop/legacy-export/export_legacy.py --output C:\Private\legacy.json
uv run --no-sync python desktop/legacy-export/export_legacy.py --output C:\Private\small.json --max-rows 5000 --max-bytes 8388608
python -m unittest discover -s desktop/legacy-export -p "test_*.py" -v
```

The destination parent must exist. Existing destinations are never overwritten.
Complete output is flushed to a same-directory temporary file, then published
using an exclusive atomic hard link (filesystem must support hard links).
On failure the temporary file is removed. Use a private, access-controlled
directory: Windows permissions are inherited; this tool does not configure ACLs.
The JSON contains patron personal data and is neither encrypted nor anonymized.

## Exact JSON contract

```json
{
  "format": "minibiblio-legacy",
  "version": 1,
  "exported_at": "2026-01-02T10:30:00Z",
  "source": {
    "engine": "postgresql",
    "schema": "public",
    "alembic_revision": "a55cdc127c38"
  },
  "counts": {"catalog_items": 0, "patrons": 0, "loans": 0, "app_settings": 0},
  "data": {"catalog_items": [], "patrons": [], "loans": [], "app_settings": []}
}
```

UTF-8 JSON, one document with a trailing newline; no BOM. Every row includes
every listed key, including null values. Counts are exact exported array lengths,
not total source setting rows. Arrays are ordered by UUID `id`, or setting `key`.
No IDs, statuses, notes, counters or history are rewritten, generated, combined,
or inferred. Empty tables produce empty arrays. UUIDs are lowercase strings;
timestamps are normalized to UTC ISO-8601 with `Z` (microseconds retained when
present); birthdate is `YYYY-MM-DD`; year is an integer or null.

Exact columns (all legacy columns of these tables):

- `catalog_items`: `id, catalog_id, type, title, author, isbn, publisher, year,
  description, genre, language, location, status, created_at, updated_at`
- `patrons`: `id, membership_id, first_name, last_name, email, phone, address,
  birthdate, status, created_at, updated_at`
- `loans`: `id, loan_id, catalog_item_id, patron_id, checkout_date, due_date,
  return_date, status, notes, created_at, updated_at`
- `app_settings`: `key, value, updated_at`

Nullable fields:

- Catalog: `author, isbn, publisher, year, description, genre, location`
- Patron: `email, phone, address, birthdate`
- Loan: `return_date, notes`
- Settings: none

Everything else is a required string except the envelope version/counts.
Enum strings:

- Catalog type: `book, dvd, cd, magazine, other`
- Catalog status: `available, borrowed, reserved, damaged, lost`
- Patron status: `active, inactive, suspended`
- Loan status: `active, returned, overdue, lost`

`app_settings` includes only `catalog_id_format`, `catalog_id_last_number`,
`catalog_id_last_year`, and `loan_periods`, with their **raw string values** and
original `updated_at`. Missing settings are not fabricated. Unknown keys are
excluded because the legacy generic setting endpoint accepts arbitrary keys,
potentially including secrets. There are no users, accounts, password hashes,
tokens, connection URLs, hostnames, or database/user names in the envelope.
Explicit field/key allowlists exclude credential stores by construction; free
text is preserved verbatim and cannot be guaranteed free of manually entered
secrets. Review access and handling accordingly.

Consumers should reject unsupported versions/revisions, unexpected keys, wrong
types, count mismatches, duplicate IDs/human IDs/setting keys, and dangling
references, then validate/import transactionally without silent coercion.

## Safety and bounds

Connection defaults to read-only. Export uses a repeatable-read read-only
transaction, fully qualified table names, an isolated `pg_catalog` search path,
30-second statement/idle limits, a 2-second lock limit, and a 120-second whole-run
timeout. Access-share locks permit normal writes but prevent concurrent source
DDL during extraction. Connection closes even on export failure; nothing commits
source changes. Never use a privileged role as a substitute for an offline copy.

Hard ceilings are 100,000 rows **per table**, 64 MiB total serialized output,
and 1 MiB per string field. Lower row/byte bounds are configurable. Rows stream
one at a time; the final export is assembled in bounded memory, rather than
partially publishing rows. A single database value is received before its field
size is checked, so this is not a defense against a malicious PostgreSQL server
or arbitrarily oversized source cell. Oversized exports fail rather than
truncate. Dangling loan references fail rather than dropping history.

Failures emit only fixed safe messages (never raw driver exceptions/DSNs or
row values). Successful output reports no personal values or connection metadata.

## Verification scope

The unittest fixture is wholly fictional, in memory, and never opens a socket.
It covers the envelope, every projected column, Unicode, nulls, UUID/date/time
serialization, setting credential exclusion, revision/schema/enum refusal,
row/field/byte limits, dangling references, and no-overwrite publication.
It is **not** itself a PostgreSQL integration test. A separate local run against
a disposable PostgreSQL 17.12 instance applied the seven legacy migrations,
exported fictional records, compared all selected values and links, and restored
an SQL dump into another isolated database before exporting it again. The test
artifacts are temporary and contain fictional data only. No production database
was accessed.
