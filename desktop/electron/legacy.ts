import type { ImportSummary } from "../src/LegacyImport";

type Row = Record<string, unknown>;
export type LegacyDocument = {
  data: { catalog_items: Row[]; patrons: Row[]; loans: Row[]; app_settings: Row[] };
};
const columns: Record<keyof LegacyDocument["data"], string[]> = {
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

/** Never include row values in errors: exports can contain personal data. */
export function validateLegacy(value: unknown): { summary: ImportSummary; document?: LegacyDocument } {
  const errors: string[] = [];
  const fail = (message: string) => { if (errors.length < 50) errors.push(message); };
  const root = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const source = root.source && typeof root.source === "object" ? root.source as Row : {};
  const revision = typeof source.alembic_revision === "string" ? source.alembic_revision : "";
  if (root.format !== "minibiblio-legacy" || root.version !== 1 || source.engine !== "postgresql" || source.schema !== "public" || revision !== "a55cdc127c38") fail("Nicht unterstützte Exportversion oder Quellrevision.");
  const rawData = root.data && typeof root.data === "object" && !Array.isArray(root.data) ? root.data as Record<string, unknown> : {};
  const rawCounts = root.counts && typeof root.counts === "object" ? root.counts as Record<string, unknown> : {};
  const result = {} as LegacyDocument["data"];
  const counts = { catalog_items: 0, patrons: 0, loans: 0, app_settings: 0 };
  for (const table of Object.keys(columns) as (keyof LegacyDocument["data"])[]) {
    const records = rawData[table];
    if (!Array.isArray(records) || records.length > 100000) { fail(`${table}: ungültige Datensätze.`); result[table] = []; continue; }
    counts[table] = records.length;
    if (rawCounts[table] !== records.length) fail(`${table}: Anzahl stimmt nicht überein.`);
    result[table] = [];
    records.forEach((value, index) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) { fail(`${table}, Zeile ${index + 1}: ungültiger Datensatz.`); return; }
      const row = value as Row;
      if (Object.keys(row).length !== columns[table].length || columns[table].some(key => !(key in row))) {
        fail(`${table}, Zeile ${index + 1}: Felder stimmen nicht überein.`); return;
      }
      for (const key of columns[table]) {
        const field = row[key];
        if (field === null && optional.has(key)) continue;
        if (key === "year") {
          if (!Number.isInteger(field) || Number(field) < 0 || Number(field) > 9999) fail(`${table}, Zeile ${index + 1}: ungültiges Jahr.`);
        } else if (typeof field !== "string" || field.length > (maxLength[key] ?? 1048576) || (!optional.has(key) && !field.trim())) {
          fail(`${table}, Zeile ${index + 1}: ungültiges Feld ${key}.`);
        } else if (uuidFields.has(key) && !uuidPattern.test(field)) {
          fail(`${table}, Zeile ${index + 1}: ungültige UUID.`);
        } else if (dateFields.has(key) && (!timestamp.test(field) || !Number.isFinite(Date.parse(field)))) {
          fail(`${table}, Zeile ${index + 1}: ungültiges Datum ${key}.`);
        } else if (key === "birthdate" && (!/^\d{4}-\d\d-\d\d$/.test(field) || !Number.isFinite(Date.parse(field)) || new Date(field).toISOString().slice(0, 10) !== field)) {
          fail(`${table}, Zeile ${index + 1}: ungültiges Geburtsdatum.`);
        }
      }
      result[table].push(row);
    });
  }
  const unique = (rows: Row[], key: string, label: string) => {
    const seen = new Set<unknown>();
    for (const row of rows) { if (seen.has(row[key])) fail(`${label}: doppelte Kennung ${key}.`); seen.add(row[key]); }
    return seen;
  };
  const itemIds = unique(result.catalog_items, "id", "Medien");
  const patronIds = unique(result.patrons, "id", "Personen");
  unique(result.catalog_items, "catalog_id", "Medien");
  unique(result.patrons, "membership_id", "Personen");
  unique(result.loans, "id", "Ausleihen");
  unique(result.loans, "loan_id", "Ausleihen");
  unique(result.app_settings, "key", "Einstellungen");
  for (const row of result.catalog_items) {
    if (!["book", "dvd", "cd", "magazine", "other"].includes(String(row.type)) || !["available", "borrowed", "reserved", "damaged", "lost"].includes(String(row.status))) fail("Medien: unbekannter Typ oder Status.");
  }
  for (const row of result.patrons) if (!["active", "inactive", "suspended"].includes(String(row.status))) fail("Personen: unbekannter Status.");
  const open = new Set<unknown>();
  for (const row of result.loans) {
    if (!itemIds.has(row.catalog_item_id) || !patronIds.has(row.patron_id)) fail("Ausleihen: fehlende Medien- oder Personenreferenz.");
    if (!["active", "returned", "overdue", "lost"].includes(String(row.status))) fail("Ausleihen: unbekannter Status.");
    if (["active", "overdue"].includes(String(row.status))) {
      if (row.return_date !== null || open.has(row.catalog_item_id)) fail("Ausleihen: widersprüchliche aktive Ausleihe.");
      open.add(row.catalog_item_id);
    }
    if (row.status === "returned" && row.return_date === null) fail("Ausleihen: Rückgabedatum fehlt.");
  }
  for (const row of result.catalog_items) {
    if (open.has(row.id) && row.status !== "borrowed") fail("Medien: aktive Ausleihe und Medienstatus widersprechen sich.");
  }
  for (const row of result.app_settings) {
    if (!knownSettings.has(String(row.key))) { fail("Einstellungen: unbekannter Schlüssel."); continue; }
    if (typeof row.value !== "string") continue;
    if (row.key === "catalog_id_format" && (!/\{number(?::0?[1-9]\d?d)?\}/.test(row.value) || /[{}]/.test(row.value.replace(/\{number(?::0?[1-9]\d?d)?\}/g, "").replaceAll("{year}", "")))) fail("Einstellungen: ungültiges Katalognummernformat.");
    if (row.key === "catalog_id_last_number" || row.key === "catalog_id_last_year") {
      const number = Number(row.value);
      if (!/^\d+$/.test(row.value) || !Number.isSafeInteger(number) || (row.key === "catalog_id_last_year" && number > 9999)) fail("Einstellungen: ungültiger Katalognummernzähler.");
    }
    if (row.key === "loan_periods") {
      try {
        const periods = { default_period: 14, available_periods: [7, 14, 21, 28], extension_period: 7, ...JSON.parse(row.value) };
        if (!periods || !Number.isSafeInteger(periods.default_period) || periods.default_period < 1 || !Number.isSafeInteger(periods.extension_period) || periods.extension_period < 1 || !Array.isArray(periods.available_periods) || !periods.available_periods.length || !periods.available_periods.every((n: unknown) => Number.isSafeInteger(n) && Number(n) > 0) || !periods.available_periods.includes(periods.default_period)) throw new Error();
      } catch { fail("Einstellungen: ungültige Leihfristen."); }
    }
  }
  const summary = { revision: revision === "a55cdc127c38" ? revision : "", counts, errors };
  return errors.length ? { summary } : { summary, document: { data: result } };
}
