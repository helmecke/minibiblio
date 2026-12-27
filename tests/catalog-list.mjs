import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

// Headless rules of the media list, with fictional data.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-catalog-list-"));
const load = async name => {
  const outfile = join(directory, `${name}.cjs`);
  await build({ entryPoints: [`src/${name}.ts`], outfile, platform: "node", format: "cjs", bundle: true });
  return createRequire(import.meta.url)(outfile);
};
const { openLoans } = await load("loans");

test("Loans lists a match by category that is due first before one by title, and keeps the input order within one day and title", () => {
  const loan = (id, title, category, dueDate) => ({ id, title, author: "", isbn: "", category, history: [{ patron: "P", checkoutAt: "2026-01-01T10:00:00.000Z", dueDate, returnedAt: null, status: "active" }] });
  const books = [loan("1", "Der Roman der Rose", "", "2026-02-02T12:00:00.000Z"), loan("2", "Fiktion", "Roman", "2026-02-01T12:00:00.000Z"),
    loan("3", "Gleich", "Roman", "2026-02-03T12:00:00.000Z"), loan("4", "Gleich", "Roman", "2026-02-03T12:00:00.000Z"),
    { ...loan("5", "Gleich Roman", "", "2026-02-03T12:00:00.000Z"), title: "Gleich", author: "Roman" }];
  assert.deepEqual(openLoans(books, "roman").map(book => book.id), ["2", "1", "3", "4", "5"]);
});
