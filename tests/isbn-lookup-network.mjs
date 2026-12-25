import { _electron as electron } from "playwright";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

// The application's network session, with fictional data. The real services are never contacted: recorded answers
// replace them, or a local proxy takes all traffic.

/** Counts what reaches it: connections, so that even an abandoned request would show. */
async function witness() {
  const seen = { connections: 0 };
  const server = createServer((_request, response) => response.end());
  server.on("connection", () => seen.connections++);
  server.on("connect", (_request, socket) => socket.destroy());
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  return { seen, port: server.address().port, close: () => server.close() };
}
async function launch(directory, recordings) {
  const env = { ...process.env, MINIBIBLIO_TEST_DIR: directory };
  delete env.MINIBIBLIO_TEST_LOOKUP;
  if (recordings) env.MINIBIBLIO_TEST_LOOKUP = recordings;
  const app = await electron.launch({ args: ["."], env });
  const page = await app.firstWindow();
  await page.locator(".search input").waitFor();
  return { app, page };
}
const find = (page, isbn) => page.evaluate(value => window.library.lookup.find(value), isbn);
const logged = async directory => {
  try { return (await readFile(join(directory, "lookup-requests.log"), "utf8")).trim().split("\n").map(line => JSON.parse(line)); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
};

const fixtures = "tests/fixtures/lookup";
const index = JSON.parse(await readFile(join(fixtures, "index.json"), "utf8"));

let app;
try {
  const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
  let page;
  ({ app, page } = await launch(directory, resolve(fixtures)));

  // A medium on loan: nothing of it may appear in a request.
  const secrets = await page.evaluate(async () => {
    await window.library.parity.saveCatalog({ title: "Geheimtitel", author: "Geheimautor", isbn: "9783551551672", publisher: "", year: "", description: "", genre: "", language: "German", location: "Geheimregal", type: "book", status: "available" });
    const item = (await window.library.parity.listCatalog()).find(entry => entry.title === "Geheimtitel");
    const patron = (await window.library.listPatrons())[0];
    await window.library.checkout(item.id, patron.id);
    return [item.title, item.author, item.location, item.id, item.catalog_id, patron.id, patron.name, patron.membershipId];
  });
  assert.equal((await logged(directory)).length, 0, "no request without a lookup");

  const found = await page.evaluate(async () => {
    const result = await window.library.lookup.find("978-3-551-55167-2");
    return { ...result, cover: { source: result.cover.source, image: [...result.cover.image.slice(0, 3)] } };
  });
  assert.equal(found.details.title, "Harry Potter und der Stein der Weisen");
  assert.deepEqual(found.cover, { source: "openlibrary", image: [0xff, 0xd8, 0xff] });
  assert.equal(found.incomplete, false);

  const requests = await logged(directory), isbn = "9783551551672";
  // The five addresses built from the ISBN's two forms, and the two the cover's source redirected to.
  const built = Object.keys(index).filter(url => url.includes(isbn) && !url.startsWith("https://portal.dnb.de/"));
  const given = [];
  for (let url = built.find(entry => entry.startsWith("https://covers.")); index[url]?.location; url = index[url].location) given.push(index[url].location);
  assert.deepEqual(requests.map(request => request.url).sort(), [...built, ...given].sort());
  assert.ok(requests.every(request => request.method === "GET"));
  for (const request of requests) for (const secret of secrets) assert.ok(!decodeURIComponent(request.url).includes(secret), `${request.url} holds ${secret}`);
  const identity = await app.evaluate(async ({ session }) => {
    const network = session.fromPartition("lookup");
    return { agent: network.getUserAgent(), cookies: (await network.cookies.get({})).length, stored: network.getStoragePath() };
  });
  assert.deepEqual(identity, { agent: "MiniBiblio", cookies: 0, stored: null });

  // This ISBN's cover is redirected to another host. The request ends at the filter; Chromium opens no connection for
  // a redirect cancelled there.
  const redirected = "9783000002021", address = `https://covers.openlibrary.org/b/isbn/${redirected}-L.jpg?default=false`;
  assert.ok(index[address].location.startsWith("https://example.invalid/"));
  const outcome = await app.evaluate(async ({ session }, url) => {
    try { return String((await session.fromPartition("lookup").fetch(url)).status); }
    catch (error) { return error.message; }
  }, address);
  assert.match(outcome, /ERR_BLOCKED_BY_CLIENT/, "the redirect to another host is not followed");
  const refused = await find(page, redirected);
  assert.equal(refused.cover, undefined);
  assert.equal(refused.incomplete, true);

  // Open Library's cover address redirected to the German National Library: its picture must not pass as Open Library's.
  const crossing = "9783000002038", crossed = `https://covers.openlibrary.org/b/isbn/${crossing}-L.jpg?default=false`;
  assert.ok(index[crossed].location.startsWith("https://portal.dnb.de/"));
  const refusal = await app.evaluate(async ({ session }, url) => {
    try { return String((await session.fromPartition("lookup").fetch(url)).status); }
    catch (error) { return error.message; }
  }, crossed);
  assert.match(refusal, /ERR_BLOCKED_BY_CLIENT/);
  assert.equal((await find(page, crossing)).cover, undefined);
  assert.ok(!(await logged(directory)).some(request => request.url === index[crossed].location), "the picture is not asked for");

  await assert.rejects(find(page, "9783551551673"), /ERR_INPUT/);
  await app.close(); app = undefined;
  assert.ok(!(await readdir(directory)).some(name => name.includes("lookup") && name !== "lookup-requests.log"), "the session leaves nothing in the profile");

  // A test profile without recorded answers: the session's whole traffic is sent to the witness as its proxy.
  const silent = await mkdtemp(join(tmpdir(), "minibiblio-test-"));
  ({ app, page } = await launch(silent));
  const proxy = await witness();
  try {
    await app.evaluate(async ({ session }, port) => {
      for (const name of ["lookup", "control"]) await session.fromPartition(name).setProxy({ proxyRules: `127.0.0.1:${port}` });
    }, proxy.port);
    const nothing = await find(page, "9783551551672");
    assert.equal(nothing.unreachable, true);
    assert.equal(proxy.seen.connections, 0, "nothing is sent");
    // The proxy does see traffic of a session without the refusal.
    await app.evaluate(async ({ session }) => { await session.fromPartition("control").fetch("https://openlibrary.org/").catch(() => {}); });
    assert.ok(proxy.seen.connections > 0, "the witness works");
  } finally { proxy.close(); }
  console.log("Lookup network passed: only ISBN addresses and the source's redirects requested, no cookies or library data, redirect to another host not followed, test profile without recorded answers sends nothing.");
} finally {
  if (app) await app.close();
}
