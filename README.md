# MiniBiblio

MiniBiblio is a **Windows-first desktop development preview** for library
management. The repository root contains the Electron + React + SQLite app.

The legacy Next.js + FastAPI application and its runtime, deployment, and
database-migration tooling are retired from this checkout. Git history retains
the historical source; the standalone selective exporter remains in
[`legacy-export/`](legacy-export/README.md).

**The desktop app is not a production release or an approved replacement for a
live installation. Use fictional data only during preview testing.**

## Start the Windows desktop preview

Prerequisites: Windows, Node.js 24+ and npm. From the repository root in PowerShell:

```powershell
npm ci
npm run desktop
```

`npm run desktop` builds and launches Electron. This path does not require the
legacy web servers, Python, PostgreSQL, or Docker.

For an isolated Electron session with fictional seed data, run
`npm run desktop:isolated`. It creates a new `minibiblio-test-*` directory under
the system temporary directory and prints its path. It does not open the normal profile.
An ISBN lookup there contacts the real catalog services.

For browser-only UI work, run `npm run dev` from the repository root and open
<http://127.0.0.1:5173/>. The browser uses synthetic in-memory data that resets on
reload; it does not exercise Electron persistence.

Read [`DESKTOP.md`](DESKTOP.md) for the architecture, validation
commands, local packaging experiments, and signed Windows acceptance procedure.
Root `npm test` runs initialization, legacy-import validation, and signing-mode
checks, not the full Electron or clean-VM acceptance suite.

## Current desktop state

The preview includes catalog and patron management, checkout and return,
CSV preview, reports, stocktaking, settings, selective legacy import, and selected-path SQLite
backup/restore. Normal fresh profiles start empty; fictional seed data is enabled
only for isolated `MINIBIBLIO_TEST_DIR` test profiles.
Electron's main process owns SQLite; the sandboxed renderer uses a typed preload
interface. See the [bounded parity review](PARITY_REVIEW.md) for workflow
and accessibility scope.

MiniBiblio data lives in `%APPDATA%\MiniBiblio\MiniBiblio.sqlite`, separate
from the old Preview profile and legacy database. Preview data is not moved
automatically; the existing SQLite backup can be restored explicitly in Settings.
Tests use disposable `minibiblio-test-*` directories.
Never point tests at a real library or reuse a live database as a test fixture.
Automatic local safety copies and transactional writes are not a complete
recovery strategy.

### Stocktake

"Stocktake" under Management compares the shelves with the records, for the whole
collection, a location or a category. Scan or type inventory numbers; a phone or
hardware scanner must type them and send Enter. Lending and returning count as
seen too. At the end you choose which missing copies to mark as lost. Details are
in [`DESKTOP.md`](DESKTOP.md#stocktake).

### ISBN lookup and covers

The catalog, invoice and donation forms can look up a medium by its ISBN at the
German National Library (DNB) and Open Library. This and the display of DNB
covers are the only times the application goes online: it contacts
`services.dnb.de`, `portal.dnb.de`, `openlibrary.org`,
`covers.openlibrary.org` and `archive.org` with its subdomains, with the ISBN
and no library data.

Covers from Open Library and own picture files are stored in the library and its
backups. Covers of the DNB are never stored, only the ISBN they belong to.
Covers belong to their publishers; do not publish or pass them on. The terms of
the DNB cover address are not established. Details are in
[`DESKTOP.md`](DESKTOP.md#isbn-lookup-and-covers).

### Release blockers

- The operator reports a successful migration rehearsal. The final export still
  needs staff reconciliation at cutover. The selective exporter accepts only
  merged Alembic revision `a55cdc127c38`.
- Clean Windows 11 x64 VM acceptance is still required: install and launch,
  version/schema upgrade, uninstall, and offline operation. The operator accepts
  an unsigned installer for the one library PC only; wider distribution also
  needs an authorized signing identity and signature checks. This repository
  supplies no trusted signer or signed artifact.
- Backup/restore, ACLs, schema upgrades, and abrupt interruption need clean-VM
  checks. Local process-kill tests do not establish hardware power-loss recovery.
- Dependency changes require a rebuilt and retested Windows installer.
  `npm audit --omit=dev` does not assess Electron, which is a build dependency.

`npm run package:win` produces an **unsigned installer** for local tests and the
one library PC, not for wider distribution. Follow the
[desktop release and acceptance guidance](DESKTOP.md#outstanding-release-and-acceptance-work)
before making release claims.

## Legacy retirement and selective exporter

Source retirement is not production cutover approval. Existing legacy
installations and their data remain separate; this change does not authorize
modifying, uninstalling, or restoring a live system. Historical web-development
and deployment instructions in Git history are not current setup instructions.

For selective migration evaluation, read
[`legacy-export/README.md`](legacy-export/README.md) first.
The exporter requires an explicitly authorized **offline PostgreSQL copy** and
an explicit DSN; it does not migrate or restore the source. Keep credentials out
of command history, logs, screenshots, and committed files. Exports contain
personal data, are not encrypted or anonymized, and require private storage.
Full SQL backups are not selective imports; treat dumps as executable, untrusted
input.

Python and PostgreSQL are needed only for selective export from an authorized
offline copy, not for desktop development or normal desktop operation. Follow
the exporter's own dependency and schema instructions; it does not depend on
the retired API or migration runner.
