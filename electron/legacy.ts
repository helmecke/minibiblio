import { catalogStatuses, catalogTypes, defaultLoanPeriods, isCatalogIdFormat, isLoanPeriods, isOpenLoan, loanStatuses, patronStatuses } from "../src/domain";
import type { ImportSummary, LegacyIssue, LegacyTable } from "../src/domain";

type Row = Record<string, unknown>;
export type LegacyDocument = {
  data: Record<LegacyTable, Row[]>;
};
const columns: Record<LegacyTable, string[]> = {
  catalog_items: ["id", "catalog_id", "type", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "status", "created_at", "updated_at"],
  patrons: ["id", "membership_id", "first_name", "last_name", "email", "phone", "address", "birthdate", "status", "created_at", "updated_at"],
  loans: ["id", "loan_id", "catalog_item_id", "patron_id", "checkout_date", "due_date", "return_date", "status", "notes", "created_at", "updated_at"],
  app_settings: ["key", "value", "updated_at"]
};
const optional = new Set(["author", "isbn", "publisher", "year", "description", "genre", "location", "email", "phone", "address", "birthdate", "return_date", "notes"]);
const uuidFields = new Set(["id", "catalog_item_id", "patron_id"]);
const dateFields = new Set(["created_at", "updated_at", "checkout_date", "due_date", "return_date"]);
const knownSettings = new Set(["catalog_id_format", "catalog_id_last_number", "catalog_id_last_year", "loan_periods"]);
const maxLength: Record<string, number> = {
  catalog_id: 20, membership_id: 20, loan_id: 20, title: 500, author: 255, isbn: 20,
  publisher: 255, genre: 100, language: 50, location: 100, first_name: 100,
  last_name: 100, email: 255, phone: 50, key: 100
};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const timestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/;
const includes = (values: readonly string[], value: unknown) => values.includes(String(value));

/** Never include row values in issues: exports can contain personal data. */
export function validateLegacy(value: unknown): { summary: ImportSummary; document?: LegacyDocument } {
  const errors: LegacyIssue[] = [];
  const fail = (code: LegacyIssue["code"], table?: LegacyTable, row?: number) => { if (errors.length < 50) errors.push({ code, table, row }); };
  const root = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const source = root.source && typeof root.source === "object" ? root.source as Row : {};
  const revision = typeof source.alembic_revision === "string" ? source.alembic_revision : "";
  if (root.format !== "minibiblio-legacy" || root.version !== 1 || source.engine !== "postgresql" || source.schema !== "public" || revision !== "a55cdc127c38") fail("version");
  const rawData = root.data && typeof root.data === "object" && !Array.isArray(root.data) ? root.data as Record<string, unknown> : {};
  const rawCounts = root.counts && typeof root.counts === "object" ? root.counts as Record<string, unknown> : {};
  const result = {} as LegacyDocument["data"];
  const counts = { catalog_items: 0, patrons: 0, loans: 0, app_settings: 0 };
  for (const table of Object.keys(columns) as LegacyTable[]) {
    const records = rawData[table];
    if (!Array.isArray(records) || records.length > 100000) { fail("records", table); result[table] = []; continue; }
    counts[table] = records.length;
    if (rawCounts[table] !== records.length) fail("count", table);
    result[table] = [];
    records.forEach((value, index) => {
      const invalid = () => fail("record", table, index + 1);
      if (!value || typeof value !== "object" || Array.isArray(value)) { invalid(); return; }
      const row = value as Row;
      if (Object.keys(row).length !== columns[table].length || columns[table].some(key => !(key in row))) {
        fail("fields", table, index + 1); return;
      }
      for (const key of columns[table]) {
        const field = row[key];
        if (field === null && optional.has(key)) continue;
        if (key === "year") {
          if (!Number.isInteger(field) || Number(field) < 0 || Number(field) > 9999) invalid();
        } else if (typeof field !== "string" || field.length > (maxLength[key] ?? 1048576) || (!optional.has(key) && !field.trim())) {
          invalid();
        } else if (uuidFields.has(key) && !uuidPattern.test(field)) {
          invalid();
        } else if (dateFields.has(key) && (!timestamp.test(field) || !Number.isFinite(Date.parse(field)))) {
          invalid();
        } else if (key === "birthdate" && (!/^\d{4}-\d\d-\d\d$/.test(field) || !Number.isFinite(Date.parse(field)) || new Date(field).toISOString().slice(0, 10) !== field)) {
          invalid();
        }
      }
      result[table].push(row);
    });
  }
  const unique = (table: LegacyTable, key: string) => {
    const seen = new Set<unknown>();
    for (const row of result[table]) { if (seen.has(row[key])) fail("duplicate", table); seen.add(row[key]); }
    return seen;
  };
  const itemIds = unique("catalog_items", "id");
  const patronIds = unique("patrons", "id");
  unique("catalog_items", "catalog_id");
  unique("patrons", "membership_id");
  unique("loans", "id");
  unique("loans", "loan_id");
  unique("app_settings", "key");
  for (const row of result.catalog_items) {
    if (!includes(catalogTypes, row.type) || !includes(catalogStatuses, row.status)) fail("unknownTypeStatus");
  }
  for (const row of result.patrons) if (!includes(patronStatuses, row.status)) fail("patronStatus");
  const open = new Set<unknown>();
  for (const row of result.loans) {
    if (!itemIds.has(row.catalog_item_id) || !patronIds.has(row.patron_id)) fail("reference");
    if (!includes(loanStatuses, row.status)) fail("loanStatus");
    if (isOpenLoan(row.status)) {
      if (row.return_date !== null || open.has(row.catalog_item_id)) fail("openLoan");
      open.add(row.catalog_item_id);
    }
    if (row.status === "returned" && row.return_date === null) fail("returnDate");
  }
  for (const row of result.catalog_items) {
    if (open.has(row.id) && row.status !== "borrowed") fail("itemStatusConflict");
  }
  for (const row of result.app_settings) {
    if (!knownSettings.has(String(row.key))) { fail("settingKey"); continue; }
    if (typeof row.value !== "string") continue;
    if (row.key === "catalog_id_format" && !isCatalogIdFormat(row.value)) fail("catalogFormat");
    if (row.key === "catalog_id_last_number" || row.key === "catalog_id_last_year") {
      const number = Number(row.value);
      if (!/^\d+$/.test(row.value) || !Number.isSafeInteger(number) || (row.key === "catalog_id_last_year" && number > 9999)) fail("counter");
    }
    if (row.key === "loan_periods") {
      try {
        if (!isLoanPeriods({ ...defaultLoanPeriods(), ...JSON.parse(row.value) })) fail("loanPeriods");
      } catch { fail("loanPeriods"); }
    }
  }
  const summary = { revision: revision === "a55cdc127c38" ? revision : "", counts, errors };
  return errors.length ? { summary } : { summary, document: { data: result } };
}
