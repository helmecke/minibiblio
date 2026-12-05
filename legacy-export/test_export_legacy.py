"""Fictional, in-memory source tests: no sockets, credentials, or application imports."""

from contextlib import AbstractAsyncContextManager
from datetime import date, datetime, timezone
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import AsyncMock, patch
from uuid import UUID

import export_legacy as exporter


NOW = datetime(2026, 1, 2, 10, 30, tzinfo=timezone.utc)
CATALOG = UUID("10000000-0000-4000-8000-000000000001")
PATRON = UUID("20000000-0000-4000-8000-000000000001")
LOAN = UUID("30000000-0000-4000-8000-000000000001")


def fixture():
    rows = {}
    for table, columns in exporter.SCHEMA.items():
        row = {}
        for name, (kind, nullable) in columns.items():
            row[name] = (
                None if nullable else
                NOW if kind == "timestamptz" else
                CATALOG if kind == "uuid" else
                exporter.ENUMS[kind][0] if kind in exporter.ENUMS else
                2026 if kind == "int4" else
                f"Fictional {name}"
            )
        rows[table] = [row]
    rows["catalog_items"][0].update(
        catalog_id="FICTION-001", title="Die erfundene Bücherei", year=2026,
        description="A fictional catalog description.", status="borrowed",
    )
    rows["patrons"][0].update(
        id=PATRON, membership_id="FICTION-P001", first_name="Ada", last_name="Example",
        email="ada@example.invalid", phone="+00 000 000", address="1 Fiction Lane",
        birthdate=date(1990, 4, 12), status="suspended",
    )
    rows["loans"][0].update(
        id=LOAN, loan_id="FICTION-L001", catalog_item_id=CATALOG, patron_id=PATRON,
        status="overdue", notes="Fictional note — preserve verbatim.",
    )
    rows["app_settings"] = [
        {"key": "catalog_id_format", "value": "{number}/{year}", "updated_at": NOW},
        {"key": "loan_periods", "value": '{"default_period":14}', "updated_at": NOW},
        {"key": "smtp_password", "value": "DO-NOT-EXPORT", "updated_at": NOW},
    ]
    return rows


class Transaction(AbstractAsyncContextManager):
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class FakeConnection:
    def __init__(self):
        self.rows = fixture()
        self.queries = []
        self.revision = exporter.REVISION
        self.extra_column = False
        self.enum_changed = False

    def transaction(self, **kwargs):
        assert kwargs == {"isolation": "repeatable_read", "readonly": True}
        return Transaction()

    async def execute(self, query):
        self.queries.append(query)

    async def fetch(self, query, *params):
        self.queries.append(query)
        if "alembic_version" in query:
            return [{"version_num": self.revision}]
        if "pg_class" in query:
            return [{"relname": name, "relkind": "r"} for name in exporter.SCHEMA]
        if "information_schema.columns" in query:
            columns = [
                {"table_name": table, "column_name": name, "udt_name": kind,
                 "is_nullable": "YES" if nullable else "NO"}
                for table, fields in exporter.SCHEMA.items()
                for name, (kind, nullable) in fields.items()
            ]
            if self.extra_column:
                columns.append({"table_name": "patrons", "column_name": "secret",
                                "udt_name": "text", "is_nullable": "YES"})
            return columns
        if "pg_enum" in query:
            result = [{"typname": name, "enumlabel": label}
                      for name, labels in exporter.ENUMS.items() for label in labels]
            return result[:-1] if self.enum_changed else result
        raise AssertionError("Unexpected query")

    async def cursor(self, query, *params, prefetch):
        self.queries.append(query)
        assert prefetch == 1
        for table in exporter.SCHEMA:
            if f'public."{table}"' in query:
                for row in self.rows[table]:
                    if table != "app_settings" or row["key"] in params[0]:
                        yield row
                return
        raise AssertionError("Unexpected query")


class ExportTests(unittest.IsolatedAsyncioTestCase):
    async def test_complete_contract_and_secret_exclusion(self):
        conn = FakeConnection()
        encoded = await exporter.export_snapshot(conn)
        doc = json.loads(encoded)
        self.assertEqual(doc["format"], "minibiblio-legacy")
        self.assertEqual(doc["version"], 1)
        self.assertEqual(doc["source"]["alembic_revision"], exporter.REVISION)
        self.assertEqual(doc["counts"], {"catalog_items": 1, "patrons": 1, "loans": 1, "app_settings": 2})
        for table, rows in doc["data"].items():
            for row in rows:
                self.assertEqual(set(row), set(exporter.SCHEMA[table]))
        self.assertEqual(doc["data"]["loans"][0]["notes"], "Fictional note — preserve verbatim.")
        self.assertEqual(doc["data"]["loans"][0]["return_date"], None)
        self.assertEqual(doc["data"]["patrons"][0]["birthdate"], "1990-04-12")
        self.assertEqual(doc["data"]["app_settings"][0]["updated_at"], "2026-01-02T10:30:00Z")
        self.assertNotIn(b"DO-NOT-EXPORT", encoded)
        self.assertNotIn(b"users", encoded)
        self.assertTrue(all("SELECT *" not in q for q in conn.queries))
        self.assertTrue(any("statement_timeout" in q for q in conn.queries))

    async def test_unsupported_revision(self):
        conn = FakeConnection()
        conn.revision = "unknown"
        with self.assertRaises(exporter.ExportError):
            await exporter.export_snapshot(conn)

    async def test_changed_schema_and_enums(self):
        for flag in ("extra_column", "enum_changed"):
            conn = FakeConnection()
            setattr(conn, flag, True)
            with self.assertRaises(exporter.ExportError):
                await exporter.export_snapshot(conn)

    async def test_row_byte_and_field_limits(self):
        conn = FakeConnection()
        conn.rows["catalog_items"] *= 2
        with self.assertRaises(exporter.ExportError):
            await exporter.export_snapshot(conn, max_rows=1)
        with self.assertRaises(exporter.ExportError):
            await exporter.export_snapshot(FakeConnection(), max_bytes=4096)
        conn = FakeConnection()
        conn.rows["loans"][0]["notes"] = "x" * (exporter.MAX_FIELD_BYTES + 1)
        with self.assertRaises(exporter.ExportError):
            await exporter.export_snapshot(conn)

    async def test_dangling_reference(self):
        conn = FakeConnection()
        conn.rows["loans"][0]["patron_id"] = CATALOG
        with self.assertRaises(exporter.ExportError):
            await exporter.export_snapshot(conn)

    def test_timezone_required(self):
        with self.assertRaises(exporter.ExportError):
            exporter.json_value(datetime(2026, 1, 1))

    def test_publish_is_exclusive_and_cleans_temporary_files(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "export.json"
            exporter.publish(path, b'{"fictional":true}\n')
            with self.assertRaises(FileExistsError):
                exporter.publish(path, b"overwrite")
            self.assertEqual(path.read_bytes(), b'{"fictional":true}\n')
            self.assertEqual(list(Path(directory).iterdir()), [path])

    def test_driver_error_is_not_logged(self):
        error = RuntimeError("postgresql://secret:password@private-host patron@example.invalid")
        with patch.object(exporter, "run", AsyncMock(side_effect=error)):
            with patch("sys.argv", ["export_legacy.py", "--output", "unused.json"]):
                with patch("sys.stderr", new_callable=io.StringIO) as stderr:
                    self.assertEqual(exporter.main(), 1)
                    self.assertNotIn("secret", stderr.getvalue())
                    self.assertNotIn("patron@", stderr.getvalue())

    async def test_no_implicit_source(self):
        with patch.dict(exporter.os.environ, {}, clear=True):
            with self.assertRaisesRegex(exporter.ExportError, "MINIBIBLIO_LEGACY_EXPORT_DSN"):
                await exporter.run("unused.json", 10, 4096)


if __name__ == "__main__":
    unittest.main()
