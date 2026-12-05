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

Normal manual preview uses `%APPDATA%\minibiblio-circulation-preview` and
`fictional-library.sqlite`, deliberately separate from the legacy system.
Tests create uniquely named `minibiblio-test-*` folders under the OS temp
directory; the app accepts `MINIBIBLIO_TEST_DIR` only within such a folder.
Those test folders are left in place for inspection. Never point tests at a
real library. The installed-preview test registers a temporary per-user NSIS
installation, refuses to run if another preview is registered, and removes
only the test installation on success or failure.

## Windows development

From the repository root in PowerShell, with Node.js 24+ and npm installed:

```powershell
cd desktop
npm ci
npm run build
npm run desktop
```

The root `package.json` also forwards `dev`, `desktop`, `build`, and `test` to
desktop scripts. To use those shortcuts from the repository root, install
dependencies with `npm ci --prefix desktop` first. Root `npm test` runs only
initialization, legacy-import validation, and signing-mode checks; it does not
replace the Electron, browser, packaging, or clean-VM acceptance checks below.

For browser UI work (synthetic in-memory data, reset on reload):

```powershell
cd desktop
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. In a second terminal:

```powershell
cd desktop
npm run test:browser
npm run test:desktop
npm run test:initialization
node tests/parity-ui.mjs
node tests/legacy-validation.mjs
node tests/validation-ui.mjs
node tests/keyboard-ui.mjs
node tests/backup-restore-ui.mjs
node tests/crash-recovery.mjs
```

The browser test uses Microsoft Edge at the standard Windows path; set
`$env:BROWSER_PATH` to an alternate Chromium executable if needed. The desktop
test builds and launches Electron through Playwright's experimental Electron
support, verifies the real preload and SQLite, tests two restarts, invalid
operations, a second instance and a version-0 backup. It writes
`evidence/desktop-checkout.png` and prints its disposable DB directory.
The parity test covers the Windows desktop UI and bridge with fictional data.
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

For an **unsigned local install/upgrade experiment**, not release distribution:
`package:win` is an explicit alias for `package:win:unsigned`; it overrides
`signAndEditExecutable` and `forceCodeSigning` to false. It does not inspect
signing variables and never claims the resulting installer is signed.

```powershell
cd desktop
npm run package:win
$env:MINIBIBLIO_OLD_SETUP = 'C:\path\to\genuine-schema-v2-0.1.0-installer.exe'
$env:MINIBIBLIO_NEW_SETUP = 'C:\path\to\minibiblio Circulation Preview Setup 0.2.0.exe'
npm run test:installed
```

The old installer must be a genuine prior build with schema version 2; simply
changing the version metadata on the current source does not recreate that build.
Version 0.2.0 adds `condition_notes` in schema version 3. The test installs the
old build into a unique temp directory, checks out a
fictional book, upgrades to 0.2.0, verifies the migration, safety backup and
retained loan, then uninstalls its own test installation. It does not prove
signing or operation on a clean VM. Artifacts are in `release/`, ignored by Git.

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
cd desktop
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
  '.\release\minibiblio Circulation Preview Setup 0.2.0.exe',
  '.\release\win-unpacked\minibiblio Circulation Preview.exe'
)
foreach ($path in $paths) {
  $signature = Get-AuthenticodeSignature $path
  if ($signature.Status -ne 'Valid') { throw "Invalid signature: $path ($($signature.Status))" }
  if ($signature.SignerCertificate.Subject -ne $expectedPublisher) { throw "Unexpected publisher: $path" }
}
Get-FileHash $paths -Algorithm SHA256
```

Install that signed package as a standard user, then also run
`Get-AuthenticodeSignature` on the installed app and its `Uninstall minibiblio
Circulation Preview.exe`. Verify the expected publisher and `Valid` status.
Then run the backup/restore and v2→v3 upgrade checks against disposable data
with egress still disabled. Preserve signature status, publisher and SHA-256
output with the test record. This repository has no trusted signer configured,
so no signed artifact or signature claim is included here.

## Outstanding release and acceptance work

- Test broader legacy datasets and revisions; the exporter currently supports
  only merged Alembic revision `a55cdc127c38`. Compare counts and records with
  a staff member before any cutover.
- Run the documented signed install, launch, version/schema upgrade, offline
  operation and signature checks on a clean Windows 11 x64 VM using an
  authorized signing identity. Do not distribute the unsigned test installer.
- Recheck backup/restore and schema-upgrade behavior on a clean Windows 11 x64
  VM, including ACLs and abrupt power/process interruption. The process-kill
  checkpoints tested locally do not prove hardware power-loss recovery.
- The dependency audit uses npm overrides for `tar` and
  `minimatch` (see `package.json` for current ranges). A previously clean audit
  is not a lasting security guarantee; rerun `npm audit`. Rebuild and test
  the Windows installer after dependency changes. `npm audit --omit=dev` does
  not assess Electron itself because it is a build dependency.
