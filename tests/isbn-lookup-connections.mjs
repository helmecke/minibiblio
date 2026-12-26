import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

// The lookup over Chromium's own network stack, which recorded answers bypass. A local server takes the place of the
// services; nothing else is contacted.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-connections-"));
const picture = await readFile("tests/fixtures/lookup/cover.jpg");

/** What the server answers to every request: null for what a service without the ISBN would send. */
let unwanted = null;
const cookies = [];
let served = 0;
const server = createServer((request, response) => {
  served++;
  if (request.headers.cookie) cookies.push(request.headers.cookie);
  response.setHeader("set-cookie", "tracking=1; Path=/");
  if (unwanted) { response.writeHead(unwanted.status); response.end(Buffer.alloc(unwanted.size, 0xff)); return; }
  const asked = new URL(request.url, "http://local").searchParams.get("url");
  if (/covers|cover\?/.test(asked)) response.end(picture);
  else if (asked.startsWith("https://services.dnb.de/")) response.end("<searchRetrieveResponse><numberOfRecords>0</numberOfRecords></searchRetrieveResponse>");
  else response.end("{}");
});
await new Promise(done => server.listen(0, "127.0.0.1", done));

const main = join(directory, "probe.cjs");
await build({
  stdin: {
    resolveDir: resolve("."),
    contents: `
      import { app, session } from "electron";
      import { createLookup } from "./electron/lookup";
      import { createDnbPictures } from "./electron/covers";
      import { sessionFetch } from "./electron/session-fetch";
      app.setPath("userData", ${JSON.stringify(directory)});
      app.on("window-all-closed", () => {});
      globalThis.ready = app.whenReady().then(async () => {
        const network = session.fromPartition("probe", { cache: false });
        await network.cookies.set({ url: "http://127.0.0.1", name: "kept", value: "1" });
        const send = sessionFetch(network);
        const fetch = (url, init) => send("http://127.0.0.1:${server.address().port}/?url=" + encodeURIComponent(url), init);
        const lookup = createLookup(fetch, 3000), pictures = createDnbPictures(fetch, { deadline: 3000, now: () => time });
        let time = 0;
        globalThis.find = () => lookup.find("9783551551672");
        // Past the pause after a refusal, and another ISBN each time, so that the server is asked.
        let number = 0;
        globalThis.load = async () => { time += 3600000; return Boolean(await pictures(String(++number))); };
      });`
  },
  outfile: main, bundle: true, platform: "node", format: "cjs", external: ["electron"]
});
await writeFile(join(directory, "package.json"), JSON.stringify({ name: "probe", main: "probe.cjs" }));

const app = await electron.launch({ args: [main] });
try {
  await app.evaluate(() => globalThis.ready);
  const find = () => app.evaluate(() => globalThis.find());
  const load = () => app.evaluate(() => globalThis.load());
  // Each of these is more than a connection takes without being read. Chromium opens six per server.
  const cases = { "404 with a large body": { status: 404, size: 3 * 1024 * 1024 }, "500 with a large body": { status: 500, size: 3 * 1024 * 1024 }, "an answer over the limit": { status: 200, size: 6 * 1024 * 1024 } };
  for (const [name, answer] of Object.entries(cases)) {
    unwanted = answer;
    for (let run = 0; run < 3; run++) await find();
    for (let run = 0; run < 8; run++) await load();
    unwanted = null;
    const begin = Date.now();
    const result = await find();
    assert.deepEqual([result.incomplete, result.cover?.source], [false, "openlibrary"], `${name}: a later lookup is answered`);
    assert.ok(await load(), `${name}: a later picture for display is loaded`);
    assert.ok(Date.now() - begin < 2000, `${name}: without waiting for the deadline`);
  }
  assert.ok(served > 50);
  assert.deepEqual(cookies, [], "no cookie is sent back, neither one of an answer nor one already there");
  console.log("Lookup connections passed: unwanted answers are abandoned and later requests are answered, without cookies.");
} finally {
  await app.close();
  server.closeAllConnections();
  server.close();
}
