# minibiblio desktop development preview

This is the **Windows-first development preview, not a production release**.
The legacy Next.js + FastAPI source and runtime tooling are retired from this
checkout; Git history preserves them as history, not current setup instructions.
Retirement does not authorize changing an existing installation or its data.
Do not enter real patron or catalog data
during testing. A fresh normal preview starts with an empty library; isolated
test profiles seed fictional books, patrons and loans. A selective legacy export/import path, catalog and patron
management, CSV preview, reports and settings are available for evaluation.
The selective exporter and its sensitive-data precautions are documented in
`legacy-export/README.md`. That independent Python tool reads an authorized
offline PostgreSQL copy without the retired API or migration runner. Desktop
development and normal operation need no Python, PostgreSQL, Docker, or web API.

The Electron main process owns SQLite (`node:sqlite` bundled with Electron).
The renderer is sandboxed and uses a narrow typed preload interface; production
assets use a local custom protocol rather than an HTTP listener. One Electron
instance holds the profile lock, writes use SQLite transactions, active loans
have a unique index, and foreign keys are enforced. The schema uses
`PRAGMA user_version`; before schema upgrades it creates versioned local
backups and refuses to overwrite one. Settings offer a selected-path SQLite
backup and a restore that checks schema version, integrity and foreign keys,
then makes a safety copy before a transactional replacement. Restore currently
accepts this preview's own database schema only. Before an import it creates a uniquely
named local backup, then replaces catalog, patrons, loans and settings in one
transaction. The selected export is previewed and validated in the main
process before confirmation. This is not a complete recovery strategy.

MiniBiblio uses `%APPDATA%\MiniBiblio\MiniBiblio.sqlite` for the current
Windows account. This is separate from the old Preview profile at
`%APPDATA%\minibiblio-circulation-preview\fictional-library.sqlite`.
A fresh normal profile is empty. Preview data is not automatically moved;
restore a verified SQLite backup through Settings when appropriate.
Tests create uniquely named `minibiblio-test-*` folders under the OS temp
directory; the app accepts `MINIBIBLIO_TEST_DIR` only within such a folder.
Those test folders are left in place for inspection. Never point tests at a
real library or backup.

## Interface

The application starts in the catalog with the search field focused. Ctrl+F
returns there from any screen and asks first if an open form holds changed
input. The tools under Management open directly from the sidebar. Language and
light or dark theme are kept per Windows account in the application profile;
backups and legacy imports do not carry them. A new profile starts in German
with the light theme. Both typefaces ship with the application, with their
licences in `licenses/` inside it.

## Lending and returning

Loans, between Catalog and Patrons in the sidebar, lists every open loan by due
date, overdue ones first, with Extend and Return in each row. Catalog has views
for all media and retired media only.

A return takes effect at once, without a confirmation. A notice then offers
Undo until it is dismissed or another return replaces it, and the item page
keeps offering "Undo return". Undo restores the same loan with its due date and
notes. It is refused once the medium has been lent again, retired or marked
otherwise, the loan has changed, or the borrower's status differs. Returns can
be undone only while the application stays open and not after a restore or
legacy import. A return note is typed on the item page before returning.

Selecting a name in Patrons opens that person's page with their details, current
loans and past loans. From there staff lend several media at once, with one loan
period and note: if one of them cannot be lent, none are, and the page names it.
The borrower of a single medium is chosen by typing a name or membership number;
nobody is preselected.

Browser mode has Loans and returns, but no person page and no lending of several
media. `node tests/loans-ui.mjs` checks all of this in the desktop application.

## Acquisitions

The desktop application records invoices with their files, donated media, money
entries with one dated opening balance, and retired copies. The Acquisitions
tool under Management holds the budget, invoices, donated media, year closing
and the yearly summary as PDF; copies are retired from the catalog. Browser mode
has none of this. Closing a finished year locks its records and those of all
earlier years and keeps the year's summary; only the latest closed year can be
reopened. The summary names no donor and contains no notes or attached files.

Money amounts are stored as integer cents. The rules live in
`electron/acquisitions.ts`, the amount and balance calculation in
`src/acquisitions.ts`. Check them with `npm run test:acquisitions` (headless,
part of `npm test`) and `npm run test:acquisitions-ui` (Electron, isolated
profile, manual).

### Upgrade and rollback

This version uses schema version 5, which only adds a table for covers to
version 4, the version of application version 0.4.0. At first start it copies the
version 4 library to `MiniBiblio.sqlite.before-v5.bak` beside it and then
upgrades. If that file already exists and no longer matches the library, a second
copy named `.before-v5-<id>.bak` is written; no copy is overwritten. A library
of version 3 is upgraded in two steps and also gets `.before-v4.bak`, named by
the same rules.

Application version 0.4.0 and earlier builds cannot open a version 5 library or
restore a version 5 backup. To go back:

1. Quit the application.
2. Keep a copy of the current `MiniBiblio.sqlite` elsewhere.
3. Find the copy written by the most recent upgrade. Among
   `MiniBiblio.sqlite.before-v5.bak` and any
   `MiniBiblio.sqlite.before-v5-<id>.bak`, it is the one with the newest
   "Date modified". After an earlier rollback and a second upgrade it has
   `<id>` in its name, and `.before-v5.bak` is the older state. The exception:
   if you restored `.before-v5.bak` and upgraded again without entering
   anything, that upgrade reused it and wrote no new copy. To go back to a build
   from before acquisitions, such as 0.3.0, take the `.before-v4` copy instead.
4. Install the earlier version and put a copy of that file in place of
   `MiniBiblio.sqlite`.

Everything entered after that upgrade is lost. This version restores version 3,
4 and 5 backups. A version 4 backup leaves every medium without a cover, and a
version 3 backup also leaves the acquisitions records empty. A legacy import
removes all acquisitions records, invoice files, retirements, closed years and
covers, after its safety copy.

### Attached files

Files attached to invoices are stored inside the library. They make the
library, every backup and every automatic safety copy larger by their size.
Safety copies are never deleted automatically; the operator may remove old ones.
To show an attachment, the app writes a copy into its own
`minibiblio-files-*` folder under the system temp directory and clears that
folder at start and quit.

## Windows development

From the repository root in PowerShell, with Node.js 24+ and npm installed:

```powershell
npm ci
npm run build
npm run desktop
```

Root `npm test` runs headless checks only (database initialization,
legacy-import validation, signing mode, review regressions, library and
acquisition rules, theme colours and contrast); it does not replace the
Electron, browser, packaging, or clean-VM acceptance checks below.

For browser UI work (synthetic in-memory data, reset on reload):

```powershell
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. In a second terminal:

```powershell
npm run test:browser
npm run test:desktop
npm run test:initialization
npm run test:acquisitions-ui
npm run test:branding
node tests/profile-isolation.mjs
node tests/parity-ui.mjs
node tests/legacy-validation.mjs
node tests/validation-ui.mjs
node tests/keyboard-ui.mjs
node tests/backup-restore-ui.mjs
node tests/crash-recovery.mjs
node tests/workspace-ui.mjs
node tests/loans-ui.mjs
node tests/screenshots-ui.mjs
```

`workspace-ui` checks theme, layout, navigation, the search shortcut, unsaved
input and remembered preferences. `screenshots-ui` captures every screen and
dialog in both themes at 1366 by 688 into `evidence/screenshots/` for review by
eye; it asserts nothing about their looks.

The browser test uses Microsoft Edge at the standard Windows path; set
`$env:BROWSER_PATH` to an alternate Chromium executable if needed. It opens
`http://127.0.0.1:5173/`; if another checkout holds that port, start this one's
server with `npm run dev -- --port 5199` and set
`$env:BROWSER_TEST_URL = "http://127.0.0.1:5199/"`. The desktop
test builds and launches Electron through Playwright's experimental Electron
support, verifies the real preload and SQLite, tests two restarts, invalid
operations, a second instance and a version-0 backup. It writes
`evidence/desktop-checkout.png` and prints its disposable DB directory.
The parity test covers the Windows desktop UI and bridge with fictional data.
For the local Playwright test-runner pilot on Windows, use Node.js 24+ and run
from the repository root:

```powershell
npm ci
npm run test:behavior
```

The command builds the app and runs only
`tests/behavior/checkout.spec.mjs`, whose test **checkout remains visible
after reopening** traces to **Checkout an available copy and reopen the
library** in
`openspec/specs/circulation/spec.md`.
It launches real Electron with a newly seeded fictional `minibiblio-test-*`
profile, prints its path, and leaves it under the OS temp directory for
inspection. It closes and reopens that same profile; never substitute a normal
library profile or real data. This one local development scenario is not part
of `npm test` or hosted CI and does not establish release readiness, installed
app behavior, broad parity, or recovery acceptance.

`tests/migrated.mjs` accepts `M3_EXPORT_FILE` and optional `M3_BACKUP_FILE`
pointing **only to disposable fictional test artifacts**; it exercises the
import wizard (the native file picker is simulated), invalid preview and a
forced transaction failure, verifies raw records and settings, then checks out
and returns a migrated item across desktop restarts.

For example, after preparing a disposable fictional export and SQL dump:

```powershell
$env:M3_EXPORT_FILE = 'C:\path\to\fictional-export.json'
$env:M3_BACKUP_FILE = 'C:\path\to\fictional-backup.sql'
npm run test:migrated
```

The export/import supports only the legacy merged schema revision documented
in `legacy-export/README.md`. Unknown custom setting keys are deliberately
excluded because the historical legacy generic settings endpoint could store
arbitrary secrets. CSV duplicate handling supports skip and update; the historical legacy UI's
create-duplicate mode conflicts with the database's unique catalog IDs and is
not offered. Known validation categories are localized; unexpected errors show
a generic localized message rather than raw backend details. The bounded
workflow and accessibility comparison is in `PARITY_REVIEW.md`.

For an **unsigned build**, for local tests and the one library PC (see below):
`package:win` is an explicit alias for `package:win:unsigned`; it overrides
`signAndEditExecutable` and `forceCodeSigning` to false. It does not inspect
signing variables and never claims the resulting installer is signed.

```powershell
npm run package:win
npm run test:installer-safety
```

Static installer checks do not prove installation, shortcuts, upgrades or
signing. Run installer acceptance only on a disposable Windows VM; do not
replace or uninstall an existing Preview. MiniBiblio has a distinct installer
identity and uses a separate data profile. Artifacts are in `release/`,
ignored by Git.

### Unsigned installer on the library PC

The operator accepts an unsigned installer for the single library PC, provided
they install it themselves. It must not be passed on or published; any other
distribution needs the signed build below. Before copying the installer, note
its hash, and compare it on the library PC before starting it:

```powershell
Get-FileHash '.\MiniBiblio Setup 0.4.0.exe' -Algorithm SHA256
```

Windows may show a SmartScreen warning because the publisher is unknown. Continue
only if the hash matches.

### Authorized signed Windows release build

The release command is separate and fails closed before building unless the
authorized operator injects `WIN_CSC_LINK` through the approved protected
environment (for example, CI secrets or a signing worker). If the certificate
requires a password, electron-builder also reads `WIN_CSC_KEY_PASSWORD`.
These values must not be committed, printed, or put in command history. The
preflight checks only that `WIN_CSC_LINK` is present; it does not open the
certificate or read the password. electron-builder v26 then uses its documented
Windows certificate environment variables, with `win.forceCodeSigning=true`
and `win.signAndEditExecutable=true`, so a missing or invalid signature fails
the package build.

```powershell
npm run test:signing-mode
npm run package:win:signed
```

`test:signing-mode` runs the signed command in a sanitized environment with no
signing variables. It verifies the command stops at preflight, before build or
electron-builder. It does not access a certificate, signing store, password,
or real credential. `package:win` remains the reproducible unsigned local
preview command.

For clean Windows 11 x64 offline verification, first stage the already-built
signed installer and its certificate-chain trust on a clean test VM. Disconnect
network access before launching the app. On that VM, verify the installer and
packaged executable signatures and expected publisher:

```powershell
$expectedPublisher = 'CN=<authorized publisher subject>'
$paths = @(
  '.\release\MiniBiblio Setup 0.4.0.exe',
  '.\release\win-unpacked\MiniBiblio.exe'
)
foreach ($path in $paths) {
  $signature = Get-AuthenticodeSignature $path
  if ($signature.Status -ne 'Valid') { throw "Invalid signature: $path ($($signature.Status))" }
  if ($signature.SignerCertificate.Subject -ne $expectedPublisher) { throw "Unexpected publisher: $path" }
}
Get-FileHash $paths -Algorithm SHA256
```

Install that signed package as a standard user, then also run
`Get-AuthenticodeSignature` on the installed app and its `Uninstall MiniBiblio.exe`.
Verify the expected publisher and `Valid` status.
Then run the backup/restore, v4→v5 upgrade and rollback checks against disposable
data with egress still disabled. Preserve signature status, publisher and SHA-256
output with the test record. This repository has no trusted signer configured,
so no signed artifact or signature claim is included here.

## Outstanding release and acceptance work

- The operator reports a successful migration rehearsal with an authorized copy
  of the legacy database. At cutover, compare the counts and records of the
  final export with a staff member again. The exporter supports only merged
  Alembic revision `a55cdc127c38`.
- At cutover, import the legacy export before entering any acquisitions: the
  import removes them (see "Upgrade and rollback").
- Run install, launch, version/schema upgrade, uninstall and offline operation
  with the unsigned installer on a clean Windows 11 x64 VM before using it on the
  library PC.
- Before any wider distribution, repeat this with a signed build and check its
  signatures, using an authorized signing identity.
- Recheck backup/restore and schema-upgrade behavior on a clean Windows 11 x64
  VM, including ACLs and abrupt power/process interruption. The process-kill
  checkpoints tested locally do not prove hardware power-loss recovery.
- The dependency audit uses npm overrides for `tar` and
  `minimatch` (see `package.json` for current ranges). A previously clean audit
  is not a lasting security guarantee; rerun `npm audit`. Rebuild and test
  the Windows installer after dependency changes. `npm audit --omit=dev` does
  not assess Electron itself because it is a build dependency.
