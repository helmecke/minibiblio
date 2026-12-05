# Selective legacy export v1

This standalone Python command reads an **explicitly authorized offline PostgreSQL
copy**. It does not import the API, read `.env`, migrate a database, run Docker,
restore SQL, or connect without an explicit DSN. Do not point it at production.

## Supported source

The self-contained [schema reference](SCHEMA_REFERENCE.md) records the seven
historical migrations and includes `supported-schema.sql`. Neither the retired
API nor Alembic is needed to install, test, or run this exporter. Only the merged Alembic head
`a55cdc127c38` in `public.alembic_version` is supported. Earlier branch heads,
multiple heads, missing/extra exported columns, changed types/nullability,
nonordinary tables, or changed enum definitions are rejected. Validation is
for export compatibility, not a full constraint/index audit.

Historical `scripts/backup.bat` created a full `pg_dump`; `scripts/restore.bat`
dropped/recreated its target database and ran that SQL. Neither is needed here.
Full backups include users/password hashes and are **not** selective imports.
If an authorized backup needs restoring, do so separately into a new isolated
disposable PostgreSQL instance; never run the legacy restore against a live
installation. Treat SQL dumps as executable, untrusted input.

## Independent Windows installation

Requirements: Windows x64, [uv](https://docs.astral.sh/uv/getting-started/installation/),
and Python 3.13 (uv can install it). The dedicated `pyproject.toml` and `uv.lock`
pin `asyncpg==0.31.0` and its distribution hashes. No root Python project, npm,
legacy server, SQLAlchemy, Alembic, or Docker is used.
The entire `desktop/legacy-export` directory can be copied to another location.

From the repository root in PowerShell:

```powershell
cd desktop\legacy-export
uv python install 3.13
uv sync --locked
uv run --locked --offline python -m unittest discover -s . -p "test_*.py" -v
uv run --locked --offline python export_legacy.py --help
```

`uv sync --locked` creates this directory's `.venv` and refuses a stale lockfile.
The first install needs network access to obtain Python and the locked wheel.
For offline export, provision and verify the environment on the isolated
Windows machine **before** transferring any authorized source backup, then
disconnect external networking. Subsequent `uv run --locked --offline` commands
use only that installed environment/cache. Do not copy a `.venv` between
machines; virtual environments are not relocatable. Fully air-gapped first
installation requires separately approved provisioning of uv, Python 3.13,
and its matching locked wheel/cache; it is not automated here.

## Export (from this directory)

Set `MINIBIBLIO_LEGACY_EXPORT_DSN` through your local secure environment/session
mechanism, pointing at the offline copy. Prefer a dedicated role with only
CONNECT, schema USAGE, and SELECT on `alembic_version` and the four exported
tables. No SELECT on `users` is needed. Do not put credentials in command-line
arguments, checked-in files, screenshots, logs, or shell history.

```powershell
uv run --locked --offline python export_legacy.py --output C:\Private\legacy.json
uv run --locked --offline python export_legacy.py --output C:\Private\small.json --max-rows 5000 --max-bytes 8388608
Remove-Item Env:\MINIBIBLIO_LEGACY_EXPORT_DSN
```

These commands never read `.env`. Do not use the removed root `uv.lock` or
`uv run --no-sync` against an unknown pre-existing environment.

The destination parent must exist. Existing destinations are never overwritten.
Complete output is flushed to a same-directory temporary file, then published
using an exclusive atomic hard link (filesystem must support hard links).
On failure the temporary file is removed. Use a private, access-controlled
directory: Windows permissions are inherited; this tool does not configure ACLs.
The JSON contains patron personal data and is neither encrypted nor anonymized.

## Restore an authorized dump into an isolated offline copy

**A SQL dump is executable, untrusted input**, including psql meta-commands that
can execute programs or change connections. A full backup can contain password
hashes and personal data. Do not run a historical restore batch file, restore
into an existing cluster, or use a production account/connection. Do not test
restore with real data unless explicitly authorized.

1. Use a disposable Windows VM and an unprivileged OS account with no production
   credentials, mapped drives, or valuable files. Keep the backup and logs in
   access-controlled private storage. Stage PostgreSQL tools and the exporter
   environment first. Disconnect external networking before transferring the
   authorized backup; retain only loopback access inside the VM.
2. Inspect the dump offline before execution. Confirm its PostgreSQL version,
   expected schema and provenance. The example below is for a plain SQL dump
   targeting one database, **without** `CREATE DATABASE`, `DROP DATABASE`,
   `\connect`, external programs, or unexpected meta-commands. If those are
   present, stop for qualified review or obtain a suitable authorized export;
   a `--dbname` argument does not sandbox SQL. Do not blindly strip errors.
3. Use a new cluster, a new database, and an unused loopback port. The commands
   below never drop a database. Adjust the tool path for a compatible PostgreSQL
   installation (the historical integration used 17.12); use tools compatible
   with the dump. A newer `pg_dump` archive may require newer restore tools.

```powershell
$pgBin = 'C:\Program Files\PostgreSQL\17\bin'
$offlineRoot = Join-Path $env:LOCALAPPDATA ("minibiblio-offline-" + [guid]::NewGuid())
$cluster = Join-Path $offlineRoot 'pgdata'
New-Item -ItemType Directory -Path $offlineRoot -ErrorAction Stop | Out-Null
# Review/restrict this directory's ACLs before placing sensitive files here.
& "$pgBin\initdb.exe" -D $cluster -U offline_restore_admin --auth=scram-sha-256 --pwprompt
if ($LASTEXITCODE -ne 0) { throw 'Cluster initialization failed' }
& "$pgBin\pg_ctl.exe" -D $cluster -l "$offlineRoot\postgres.log" -o "-h 127.0.0.1 -p 55439" -w start
if ($LASTEXITCODE -ne 0) { throw 'Isolated cluster did not start; do not use another server' }
& "$pgBin\createdb.exe" -h 127.0.0.1 -p 55439 -U offline_restore_admin --password minibiblio_offline_test
if ($LASTEXITCODE -ne 0) { throw 'Disposable database creation failed' }
& "$pgBin\psql.exe" -X -h 127.0.0.1 -p 55439 -U offline_restore_admin --password -d minibiblio_offline_test --set ON_ERROR_STOP=on --single-transaction --file C:\Private\authorized-backup.sql
if ($LASTEXITCODE -ne 0) { throw 'Restore failed; do not export a partial restore' }
```

All passwords above are entered at interactive prompts, not in command arguments
or files. Never reuse a production password. If a reviewed plain dump requires
historical owner roles, stop and resolve them within the disposable VM; do not
give the VM production credentials. For an authorized custom/tar archive, inspect
it with `pg_restore --list` and use `pg_restore --no-owner --no-acl --exit-on-error
--single-transaction` with the same explicit host, port, user, and new database,
**without** `--clean` or `--create`, instead of the `psql --file` command.

4. In `psql -X` connected explicitly to this new database, confirm
   `SELECT version_num FROM public.alembic_version;` returns exactly
   `a55cdc127c38`. Do not modify/stamp the revision or apply
   `supported-schema.sql` to make an incompatible dump pass.
5. Create a separate export-only role in this isolated cluster. For example,
   execute the following interactively as its local restore administrator;
   `\password` prompts without placing a password in SQL/history:

```sql
CREATE ROLE offline_export LOGIN;
\password offline_export
GRANT CONNECT ON DATABASE minibiblio_offline_test TO offline_export;
GRANT USAGE ON SCHEMA public TO offline_export;
GRANT SELECT ON public.alembic_version, public.catalog_items,
    public.patrons, public.loans, public.app_settings TO offline_export;
```

6. Inject the DSN for this role through the approved secure session mechanism
   and run the export commands above. Keep the destination private. Compare
   counts, references, records, and excluded settings with authorized staff
   before any cutover. Export success does not establish migration parity.
7. Clear the DSN and stop only the cluster you just created:

```powershell
Remove-Item Env:\MINIBIBLIO_LEGACY_EXPORT_DSN -ErrorAction SilentlyContinue
& "$pgBin\pg_ctl.exe" -D $cluster -m fast -w stop
if ($LASTEXITCODE -ne 0) { throw 'Confirm the isolated cluster is stopped' }
```

Retain or securely dispose of the VM, dump, PostgreSQL files, logs and JSON under
the authorized data-handling policy. No automatic cleanup deletes sensitive data.
This procedure is guidance, not a sandbox or an acceptance-tested restore tool.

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

To repeat the independence check, run this from `desktop/legacy-export` in
PowerShell. It copies only the standalone project files into a new directory,
not any legacy source or existing virtual environment, then installs from the
lockfile and runs offline. It leaves the fictional test directory for inspection.

```powershell
$verification = Join-Path $env:LOCALAPPDATA ("Temp\opencode\legacy-export-verify-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $verification -ErrorAction Stop | Out-Null
Copy-Item .python-version, pyproject.toml, uv.lock, export_legacy.py, test_export_legacy.py, README.md, SCHEMA_REFERENCE.md, supported-schema.sql -Destination $verification
uv sync --directory $verification --locked
if ($LASTEXITCODE -ne 0) { throw 'Independent installation failed' }
uv run --directory $verification --locked --offline python -c "import asyncpg; print(asyncpg.__version__)"
if ($LASTEXITCODE -ne 0) { throw 'Locked driver import failed' }
uv run --directory $verification --locked --offline python -m unittest discover -s . -p "test_*.py" -v
if ($LASTEXITCODE -ne 0) { throw 'Independent tests failed' }
uv run --directory $verification --locked --offline python export_legacy.py --help
if ($LASTEXITCODE -ne 0) { throw 'Independent CLI check failed' }
```

Do not set `UV_PROJECT_ENVIRONMENT` to a shared virtual environment for this
check; let uv create the copied project's own `.venv`.

The unittest fixture is wholly fictional, in memory, and never opens a socket.
It covers the envelope, every projected column, Unicode, nulls, UUID/date/time
serialization, setting credential exclusion, revision/schema/enum refusal,
row/field/byte limits, dangling references, and no-overwrite publication.
It is **not** itself a PostgreSQL integration test. A historical local run against
a disposable PostgreSQL 17.12 instance applied the seven legacy migrations,
exported fictional records, compared all selected values and links, and restored
an SQL dump into another isolated database before exporting it again. The test
artifacts are temporary and contain fictional data only. No production database
was accessed. That historical run is not evidence that the standalone
environment or reconstructed SQL reference was retested against PostgreSQL.

The standalone environment check on 2026-12-04 used Windows x64, uv 0.12.17,
Python 3.13.3 and a fresh copied project/virtual environment. Locked installation,
`asyncpg` 0.31.0 import, all nine in-memory tests, offline CLI help, and refusal
without a DSN passed. No database or credentials were accessed. PostgreSQL tools
were not available for a new integration/SQL-reference execution check; the
documented VM restore procedure remains unexecuted in this change.
