import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const out = join(await mkdtemp(join(tmpdir(), "minibiblio-validator-")), "legacy.cjs");
await build({ entryPoints: ["electron/legacy.ts"], outfile: out, platform: "node", format: "cjs", bundle: true });
const { validateLegacy } = createRequire(import.meta.url)(out);
const stamp = "2026-01-02T03:04:05Z";
const doc = {
  format: "minibiblio-legacy", version: 1,
  source: { engine: "postgresql", schema: "public", alembic_revision: "a55cdc127c38" },
  counts: { catalog_items: 1, patrons: 1, loans: 1, app_settings: 1 },
  data: {
    catalog_items: [{ id: "11111111-1111-4111-8111-111111111111", catalog_id: "1/26", type: "book", title: "Äpfel & Öl", author: "Öz", isbn: null, publisher: null, year: 2020, description: "Straße", genre: null, language: "German", location: null, status: "borrowed", created_at: stamp, updated_at: stamp }],
    patrons: [{ id: "22222222-2222-4222-8222-222222222222", membership_id: "LIB-22", first_name: "Zoë", last_name: "Müller", email: null, phone: null, address: null, birthdate: null, status: "active", created_at: stamp, updated_at: stamp }],
    loans: [{ id: "33333333-3333-4333-8333-333333333333", loan_id: "LN-1", catalog_item_id: "11111111-1111-4111-8111-111111111111", patron_id: "22222222-2222-4222-8222-222222222222", checkout_date: stamp, due_date: stamp, return_date: null, status: "active", notes: "Prüfung", created_at: stamp, updated_at: stamp }],
    app_settings: [{ key: "catalog_id_last_number", value: "42", updated_at: stamp }]
  }
};
assert.equal(validateLegacy(doc).summary.errors.length, 0);
for (const mutate of [
  x => { x.counts.loans = 2; },
  x => { x.data.loans[0].patron_id = "44444444-4444-4444-8444-444444444444"; },
  x => { x.data.catalog_items[0].status = "invented"; },
  x => { x.version = 2; },
  x => { x.data.patrons[0].hashed_password = "must-not-be-accepted"; }
]) {
  const invalid = structuredClone(doc); mutate(invalid);
  assert.ok(validateLegacy(invalid).summary.errors.length > 0);
  assert.equal(validateLegacy(invalid).document, undefined);
}
console.log("Legacy validation: valid fictional export accepted; counts, links, status, version and unexpected fields rejected");
