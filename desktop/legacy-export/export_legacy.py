"""Selective, bounded PostgreSQL export. Never imports the legacy application."""

import argparse
import asyncio
from datetime import date, datetime, timezone
import json
import os
from pathlib import Path
import sys
import tempfile
from uuid import UUID


FORMAT = "minibiblio-legacy"
VERSION = 1
REVISION = "a55cdc127c38"
SETTING_KEYS = (
    "catalog_id_format", "catalog_id_last_number", "catalog_id_last_year", "loan_periods",
)
# name: (PostgreSQL udt_name, nullable). These are explicit projections, never SELECT *.
SCHEMA = {
    "catalog_items": {
        "id": ("uuid", False), "catalog_id": ("varchar", False),
        "type": ("catalogitemtype", False), "title": ("varchar", False),
        "author": ("varchar", True), "isbn": ("varchar", True),
        "publisher": ("varchar", True), "year": ("int4", True),
        "description": ("text", True), "genre": ("varchar", True),
        "language": ("varchar", False), "location": ("varchar", True),
        "status": ("catalogitemstatus", False),
        "created_at": ("timestamptz", False), "updated_at": ("timestamptz", False),
    },
    "patrons": {
        "id": ("uuid", False), "membership_id": ("varchar", False),
        "first_name": ("varchar", False), "last_name": ("varchar", False),
        "email": ("varchar", True), "phone": ("varchar", True),
        "address": ("text", True), "birthdate": ("date", True),
        "status": ("patronstatus", False),
        "created_at": ("timestamptz", False), "updated_at": ("timestamptz", False),
    },
    "loans": {
        "id": ("uuid", False), "loan_id": ("varchar", False),
        "catalog_item_id": ("uuid", False), "patron_id": ("uuid", False),
        "checkout_date": ("timestamptz", False), "due_date": ("timestamptz", False),
        "return_date": ("timestamptz", True), "status": ("loanstatus", False),
        "notes": ("text", True),
        "created_at": ("timestamptz", False), "updated_at": ("timestamptz", False),
    },
    "app_settings": {
        "key": ("varchar", False), "value": ("text", False),
        "updated_at": ("timestamptz", False),
    },
}
ENUMS = {
    "catalogitemtype": ["book", "dvd", "cd", "magazine", "other"],
    "catalogitemstatus": ["available", "borrowed", "reserved", "damaged", "lost"],
    "patronstatus": ["active", "inactive", "suspended"],
    "loanstatus": ["active", "returned", "overdue", "lost"],
}
MAX_ROWS = 100_000
MAX_BYTES = 64 * 1024 * 1024
MAX_FIELD_BYTES = 1024 * 1024


class ExportError(Exception):
    """Public messages deliberately contain no database values or credentials."""


def json_value(value):
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, datetime):
        if value.tzinfo is None:
            raise ExportError("Source contains a timestamp without timezone.")
        return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(value, date):
        return value.isoformat()
    if value is None or type(value) in (str, int, bool):
        return value
    raise ExportError("Source contains an unsupported value type.")


async def validate_schema(conn):
    revisions = await conn.fetch("SELECT version_num FROM public.alembic_version")
    if [row["version_num"] for row in revisions] != [REVISION]:
        raise ExportError("Unsupported Alembic revision; expected merged head a55cdc127c38.")
    relations = await conn.fetch(
        """SELECT c.relname, c.relkind::text AS relkind FROM pg_catalog.pg_class c
           JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relname=ANY($1::text[])""",
        list(SCHEMA),
    )
    if {r["relname"]: r["relkind"] for r in relations} != {t: "r" for t in SCHEMA}:
        raise ExportError("Expected ordinary public source tables.")
    columns = await conn.fetch(
        """SELECT table_name, column_name, udt_name, is_nullable
           FROM information_schema.columns
           WHERE table_schema='public' AND table_name=ANY($1::text[])""",
        list(SCHEMA),
    )
    actual = {t: {} for t in SCHEMA}
    for row in columns:
        actual[row["table_name"]][row["column_name"]] = (
            row["udt_name"], row["is_nullable"] == "YES",
        )
    # Fail closed on missing, changed, or extra columns in exported tables.
    if actual != SCHEMA:
        raise ExportError("Unsupported source table shape.")
    enums = await conn.fetch(
        """SELECT t.typname, e.enumlabel FROM pg_catalog.pg_type t
           JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
           JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid
           WHERE n.nspname='public' AND t.typname=ANY($1::text[])
           ORDER BY t.typname, e.enumsortorder""",
        list(ENUMS),
    )
    actual_enums = {name: [] for name in ENUMS}
    for row in enums:
        actual_enums[row["typname"]].append(row["enumlabel"])
    if actual_enums != ENUMS:
        raise ExportError("Unsupported source enum definitions.")


async def export_snapshot(conn, max_rows=MAX_ROWS, max_bytes=MAX_BYTES):
    data = {}
    # Reserve room for envelope; account for UTF-8 bytes before accumulating rows.
    used = 4096
    async with conn.transaction(isolation="repeatable_read", readonly=True):
        await conn.execute("SET LOCAL statement_timeout = '30s'")
        await conn.execute("SET LOCAL lock_timeout = '2s'")
        await conn.execute("SET LOCAL idle_in_transaction_session_timeout = '30s'")
        await conn.execute("SET LOCAL search_path = pg_catalog")
        # Lock only exported tables against concurrent DDL, not normal application writes.
        await conn.execute(
            "LOCK TABLE public.catalog_items, public.patrons, public.loans, "
            "public.app_settings IN ACCESS SHARE MODE"
        )
        await validate_schema(conn)
        for table, columns in SCHEMA.items():
            projection = ", ".join(f'"{name}"' for name in columns)
            order = "key" if table == "app_settings" else "id"
            where = ' WHERE "key"=ANY($1::text[])' if table == "app_settings" else ""
            params = [list(SETTING_KEYS)] if where else []
            # LIMIT is still applied even when streaming via a server-side cursor.
            sql = f'SELECT {projection} FROM public."{table}"{where} ORDER BY "{order}" LIMIT {max_rows + 1}'
            rows = []
            async for record in conn.cursor(sql, *params, prefetch=1):
                if len(rows) >= max_rows:
                    raise ExportError("Row limit exceeded; no export was published.")
                row = {name: json_value(record[name]) for name in columns}
                if any(isinstance(v, str) and len(v.encode("utf-8")) > MAX_FIELD_BYTES
                       for v in row.values()):
                    raise ExportError("Field size limit exceeded.")
                encoded = json.dumps(row, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
                used += len(encoded.encode("utf-8")) + 1
                if used > max_bytes:
                    raise ExportError("Export size limit exceeded; no export was published.")
                rows.append(row)
            data[table] = rows
        # Preserve source states exactly; reject broken references rather than silently dropping history.
        catalog_ids = {row["id"] for row in data["catalog_items"]}
        patron_ids = {row["id"] for row in data["patrons"]}
        if any(row["catalog_item_id"] not in catalog_ids or row["patron_id"] not in patron_ids
               for row in data["loans"]):
            raise ExportError("Source contains dangling loan references.")
    document = {
        "format": FORMAT,
        "version": VERSION,
        "exported_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": {"engine": "postgresql", "schema": "public", "alembic_revision": REVISION},
        "counts": {table: len(rows) for table, rows in data.items()},
        "data": data,
    }
    encoded = (json.dumps(document, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n").encode("utf-8")
    if len(encoded) > max_bytes:
        raise ExportError("Export size limit exceeded.")
    return encoded


def publish(output, encoded):
    """Publish a complete file exclusively, never replace an existing destination."""
    output = Path(output)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".legacy-export-", delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(encoded)
            handle.flush()
            os.fsync(handle.fileno())
        # Same-directory hard link is atomic and refuses an existing path on Windows/POSIX.
        os.link(temporary, output)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


async def run(output, max_rows, max_bytes):
    # Use a dedicated explicit environment variable; never load .env or application config.
    dsn = os.environ.get("MINIBIBLIO_LEGACY_EXPORT_DSN")
    if not dsn:
        raise ExportError("Set MINIBIBLIO_LEGACY_EXPORT_DSN for an authorized offline copy.")
    import asyncpg

    conn = await asyncpg.connect(
        dsn, timeout=10, command_timeout=30,
        server_settings={"default_transaction_read_only": "on", "application_name": "minibiblio-selective-export"},
    )
    try:
        encoded = await export_snapshot(conn, max_rows, max_bytes)
    finally:
        await conn.close(timeout=5)
    publish(output, encoded)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, help="New JSON file (never overwritten)")
    parser.add_argument("--max-rows", type=int, default=MAX_ROWS, help="Per-table row limit, at most 100000")
    parser.add_argument("--max-bytes", type=int, default=MAX_BYTES, help="Output byte limit, at most 67108864")
    args = parser.parse_args()
    if not 1 <= args.max_rows <= MAX_ROWS or not 4096 <= args.max_bytes <= MAX_BYTES:
        parser.error("Limits must be positive and within the documented hard bounds.")
    try:
        asyncio.run(asyncio.wait_for(run(args.output, args.max_rows, args.max_bytes), timeout=120))
    except ExportError as exc:
        print(f"Export refused: {exc}", file=sys.stderr)
        return 1
    except Exception:
        # Driver exceptions can contain DSNs, query values, server details, or patron PII.
        print("Export failed; verify offline source, permissions, schema, limits, and output path.", file=sys.stderr)
        return 1
    print("Selective export created. Contains patron personal data; store it securely.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
