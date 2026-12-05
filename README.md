# MiniBiblio

MiniBiblio is a **Windows-first desktop development preview** for library
management. Develop and test the Electron + React + SQLite app in
[`desktop/`](desktop/README.md).

The legacy Next.js + FastAPI application and its runtime, deployment, and
database-migration tooling are retired from this checkout. Git history retains
the historical source; the standalone selective exporter remains in
[`desktop/legacy-export/`](desktop/legacy-export/README.md).

**The desktop app is not a production release or an approved replacement for a
live installation. Use fictional data only during preview testing.**

## Start the Windows desktop preview

Prerequisites: Windows, Node.js 24+ and npm. From the repository root in PowerShell:

```powershell
cd desktop
npm ci
npm run desktop
```

`npm run desktop` builds and launches Electron. This path does not require the
legacy web servers, Python, PostgreSQL, or Docker.

For browser-only UI work, run `npm run dev` from `desktop/` and open
<http://127.0.0.1:5173/>. The browser uses synthetic in-memory data that resets on
reload; it does not exercise Electron persistence.

Read [`desktop/README.md`](desktop/README.md) for the architecture, validation
commands, local packaging experiments, and signed Windows acceptance procedure.
`desktop/` owns the package manifest and lockfile for the app. Alternatively,
from the repository root, first run `npm ci --prefix desktop`; root `npm run dev`,
`npm run desktop`, `npm run build`, and `npm test` forward to desktop scripts.
Root `npm test` runs initialization, legacy-import validation, and signing-mode
checks, not the full Electron or clean-VM acceptance suite.

## Current desktop state

The preview includes catalog and patron management, checkout and return,
CSV preview, reports, settings, selective legacy import, and selected-path SQLite
backup/restore. Normal fresh profiles start empty; fictional seed data is enabled
only for isolated `MINIBIBLIO_TEST_DIR` test profiles.
Electron's main process owns SQLite; the sandboxed renderer uses a typed preload
interface. See the [bounded parity review](desktop/PARITY_REVIEW.md) for workflow
and accessibility scope.

MiniBiblio data lives in `%APPDATA%\MiniBiblio\MiniBiblio.sqlite`, separate
from the old Preview profile and legacy database. Preview data is not moved
automatically; the existing SQLite backup can be restored explicitly in Settings.
Tests use disposable `minibiblio-test-*` directories.
Never point tests at a real library or reuse a live database as a test fixture.
Automatic local safety copies and transactional writes are not a complete
recovery strategy.

### Release blockers

- Broader legacy datasets and revisions still need validation and staff
  reconciliation before cutover. The selective exporter currently accepts only
  merged Alembic revision `a55cdc127c38`.
- An authorized signing identity and clean Windows 11 x64 VM acceptance evidence
  are still required: signed install and launch, publisher/signature checks,
  version/schema upgrade, and offline operation. No trusted signer or signed
  artifact is supplied by this repository.
- Backup/restore, ACLs, schema upgrades, and abrupt interruption need clean-VM
  checks. Local process-kill tests do not establish hardware power-loss recovery.
- Dependency changes require a rebuilt and retested Windows installer.
  `npm audit --omit=dev` does not assess Electron, which is a build dependency.

`npm run package:win` in `desktop/` produces an **unsigned local experiment**,
not a distribution release. Follow the
[desktop release and acceptance guidance](desktop/README.md#outstanding-release-and-acceptance-work)
before making release claims.

## Legacy retirement and selective exporter

Source retirement is not production cutover approval. Existing legacy
installations and their data remain separate; this change does not authorize
modifying, uninstalling, or restoring a live system. Historical web-development
and deployment instructions in Git history are not current setup instructions.

For selective migration evaluation, read
[`desktop/legacy-export/README.md`](desktop/legacy-export/README.md) first.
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
