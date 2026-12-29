import { build } from "esbuild";
import * as fs from "node:fs";
import * as sqlite from "node:sqlite";
import { mkdtemp, mkdir, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

// Execute the real bundled main process with mocked Electron paths. No installed
// app, actual APPDATA, registry, or live user profile is accessed by this test.
const directory = await mkdtemp(join(tmpdir(), "minibiblio-test-profile-"));
const appData = join(directory, "fake-appdata");
const oldProfile = join(appData, "minibiblio-circulation-preview");
const finalProfile = join(appData, "MiniBiblio");
await mkdir(oldProfile, { recursive: true });
const require = createRequire(import.meta.url);
const databaseBundle = join(directory, "database.cjs");
await build({ entryPoints: ["electron/database.ts"], outfile: databaseBundle, bundle: true, platform: "node", format: "cjs" });
const { openLibrary } = require(databaseBundle);
const oldDatabase = openLibrary(join(oldProfile, "fictional-library.sqlite"), undefined, true);
oldDatabase.close();
async function manifest(path) {
  return Promise.all((await readdir(path)).sort().map(async name => {
    const file = join(path, name);
    const info = await stat(file);
    return { name, size: info.size, modified: info.mtimeMs, hash: createHash("sha256").update(await readFile(file)).digest("hex") };
  }));
}
const original = await manifest(oldProfile);
const result = await build({ entryPoints: ["electron/main.ts"], bundle: true, platform: "node", format: "cjs", external: ["electron"], write: false });
const source = result.outputFiles[0].text;
let blockedOldAccesses = 0;
function guard(path) {
  if (typeof path === "string" && (resolve(path) === oldProfile || resolve(path).startsWith(oldProfile + sep))) {
    blockedOldAccesses++;
    throw new Error("Main process must not access the old preview profile.");
  }
}
const guardedFs = Object.fromEntries(Object.entries(fs).map(([name, value]) => [name, typeof value === "function" ? (...args) => {
  for (const arg of args) guard(arg);
  return value(...args);
} : value]));
const guardedSqlite = { ...sqlite, DatabaseSync: new Proxy(sqlite.DatabaseSync, {
  construct(target, args) { guard(args[0]); return Reflect.construct(target, args); }
}) };
async function launch(testDir) {
  const paths = { appData, userData: oldProfile, temp: join(directory, "fake-temp") };
  const handlers = new Map();
  const events = new Map();
  let name;
  let window;
  let started;
  let failed;
  const ready = new Promise((resolveReady, rejectReady) => { started = resolveReady; failed = rejectReady; });
  const app = {
    setName(value) { name = value; }, getName: () => name,
    setPath(key, value) { paths[key] = value; }, getPath: key => paths[key],
    getAppPath: () => process.cwd(), requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(), on(key, handler) { events.set(key, handler); },
    quit() { failed(new Error("Unexpected quit")); }
  };
  class BrowserWindow {
    constructor() {
      window = this;
      this.webContents = { mainFrame: { url: "minibiblio://app/index.html" }, setWindowOpenHandler() {}, on() {} };
    }
    setMenu(menu) { assert.equal(menu, null); }
    on() {}
    async loadURL() { started(); }
  }
  const electron = {
    app, BrowserWindow, protocol: { registerSchemesAsPrivileged() {}, handle() {} },
    session: { defaultSession: { setPermissionRequestHandler() {} }, fromPartition: () => ({ webRequest: { onBeforeRequest() {}, onCompleted() {}, onErrorOccurred() {} }, setUserAgent() {} }) }, shell: {},
    ipcMain: { handle(key, handler) { handlers.set(key, handler); } }, net: {},
    dialog: { showErrorBox(...args) { failed(new Error(args.join(": "))); } }
  };
  runInNewContext(source, {
    require: id => id === "electron" ? electron : id === "node:fs" ? guardedFs : id === "node:sqlite" ? guardedSqlite : require(id),
    process: { env: testDir ? { MINIBIBLIO_TEST_DIR: testDir } : {} },
    __dirname: directory, console, Buffer, URL, Uint8Array, TextDecoder, Response
  });
  await ready;
  return {
    paths, name,
    invoke: channel => handlers.get(channel)({ sender: window.webContents, senderFrame: window.webContents.mainFrame }),
    close: () => events.get("before-quit")()
  };
}
let app = await launch();
assert.equal(app.name, "MiniBiblio");
assert.equal(app.paths.userData, finalProfile);
assert.deepEqual(await app.invoke("library:listBooks"), []);
app.close();
assert.ok(fs.existsSync(join(finalProfile, "MiniBiblio.sqlite")));
const staff = openLibrary(join(finalProfile, "MiniBiblio.sqlite"));
staff.library.saveCatalog({ title: "Fictional retained staff book", author: "", isbn: "", publisher: "", year: "", description: "", genre: "", language: "English", location: "", type: "book", status: "available" });
staff.close();
app = await launch();
assert.equal((await app.invoke("library:listBooks"))[0].title, "Fictional retained staff book");
app.close();
const isolated = await mkdtemp(join(tmpdir(), "minibiblio-test-isolated-"));
app = await launch(isolated);
assert.equal(app.paths.userData, isolated);
assert.ok((await app.invoke("library:listBooks")).length > 1, "isolated test fixtures are still seeded");
app.close();
assert.ok(fs.existsSync(join(isolated, "MiniBiblio.sqlite")));
assert.equal(blockedOldAccesses, 0, "main never attempted to read or modify the preview");
assert.deepEqual(await manifest(oldProfile), original, "old profile files, bytes and modification times are unchanged");
console.log(`Profile isolation passed: canonical path, empty first launch, staff retention, seeded test override, zero old-profile access. Fake APPDATA: ${appData}`);
