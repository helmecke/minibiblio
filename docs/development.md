# Development guide

This guide is for people who change the code. It explains how MiniBiblio is built
and how to test each part. For the setup, the basic checks and the way to a pull
request, start with [`CONTRIBUTING.md`](../CONTRIBUTING.md). What each feature does
for staff is in the [user guide](user-guide.md).

- [Architecture](#architecture)
- [Profiles and test data](#profiles-and-test-data)
- [Browser mode](#browser-mode)
- [Tests](#tests)
- [Rules behind the features](#rules-behind-the-features)
- [Measured speed](#measured-speed)

## Architecture

MiniBiblio is an Electron application with a React interface and a SQLite library.
It needs no Python, PostgreSQL, Docker or web server.

- **Main process:** `electron/main.ts` handles the calls from the interface and
  owns the library through `node:sqlite`, which is bundled with Electron.
- **Interface:** `src/main.tsx` runs in a sandboxed renderer. It reaches the main
  process only through the typed preload interface `window.library`
  (`src/api.ts`, `electron/preload.ts`).
- **Assets:** the built interface is served by a local custom protocol, not by an
  HTTP listener.

One instance holds the profile lock. Writes use transactions, active loans have a
unique index, and foreign keys are enforced.

### Library format

The format is the schema version in `PRAGMA user_version`, currently 7.
`electron/migrations.ts` upgrades an older library step by step. Before each step
it writes a safety copy: `MiniBiblio.sqlite.before-v7.bak` holds format 6,
`.before-v6.bak` format 5, and so on. If that file exists and no longer matches the
library, a second copy named `.before-v7-<id>.bak` is written. No copy is
overwritten.

A new format changes the table of versions in
[Go back to an earlier version](user-guide.md#go-back-to-an-earlier-version) and
the table of backups in
[Back up and restore the library](user-guide.md#back-up-and-restore-the-library).
Update both.

### Backup, restore and import

A restore checks the schema version, integrity, foreign keys, the contents of the
four shelving details and the stocktake data. Only then does it make a safety copy
and replace the library in one transaction. It accepts only MiniBiblio's own
schema.

The import of the earlier web application previews and validates the export in the
main process. It writes a uniquely named backup, then replaces the library in one
transaction. It supports only the schema revision documented in
[`legacy-export/README.md`](../legacy-export/README.md). Unknown custom setting
keys are excluded on purpose, because the old settings endpoint could store
arbitrary secrets.

### Differences from the earlier web application

The earlier Next.js and FastAPI application survives only in the Git history.
MiniBiblio covers its everyday workflows: catalog, patrons, lending, CSV import,
reports and settings. These points differ or are easy to get wrong:

- **Deleting:** records with linked loans are refused. Loans are never deleted along
  with a medium or a person.
- **CSV duplicates:** a duplicate is a row whose inventory number exists already. The
  old "create" mode inserted the same number again and always failed, so MiniBiblio
  offers only skip and update.
- **Inventory numbers:** previewing the next number does not change the counter.
- **Import:** the export of the old application has no shelving details. Accounts and
  custom settings are left out on purpose.

This comparison comes from reading the old code and from tests with fictional data.
It does not prove that every old data set, CSV dialect or error behaves the same.
Screen readers and the native file dialogs have not been tested thoroughly.

### Internet requests

All requests leave from the main process through one session without cache or
cookies. It reaches only the [permitted hosts](user-guide.md#internet-access) over
HTTPS, also after a redirect. A redirect cannot lead from Open Library to the DNB
or back.

At most 200 DNB covers are held in memory, and never written to a file. For
display, at most four are loaded at once.

### Error messages

Known validation categories have German and English messages. Unexpected errors
show a generic message instead of raw details.

## Profiles and test data

| Profile | Opened by | Content |
| --- | --- | --- |
| Normal | `npm run desktop` and the installed app | the library of your Windows account, empty at first |
| Test | `npm run desktop:isolated` and the tests | fictional books, patrons and loans |

`npm run desktop:isolated` creates a new `minibiblio-test-*` folder under the
system's temporary directory and prints its path. MiniBiblio accepts
`MINIBIBLIO_TEST_DIR` only within such a folder. The folders are left in place for
inspection.

Never point a test at a real library or backup.

### Recorded lookup answers

Automated tests never contact the real lookup services. In a test profile, and only
there, `MINIBIBLIO_TEST_LOOKUP` chooses what takes the place of the network:

| Value | Effect |
| --- | --- |
| not set | every outgoing request is refused |
| a folder, such as `tests/fixtures/lookup` | requests get the recorded answers |
| `network` | requests reach the real services, through the same session and host filter as in a normal profile |

The folder's `index.json` maps each address to a file, a status, a redirect, a delay
or a failure. Each request that reaches the recorded answers is noted in
`lookup-requests.log` in the test profile.

`npm run desktop:isolated` sets `network` unless the variable is already set. Use
it with a few public ISBNs to check against the real services by hand.

## Browser mode

`npm run dev` serves the interface at <http://127.0.0.1:5173/> with fictional data
in memory, which resets on reload. It has the media list, Loans and returns. It has
none of these:

- the catalog form and the ISBN lookup
- person pages and lending several media at once
- filters, sorting and **Not borrowed for**
- selecting, editing or retiring several media, and labels
- the tools under Management

Use Electron to check the preload interface, storage and upgrades.

## Tests

`npm test` runs the headless checks. It does not replace the tests below or the
[acceptance on a clean Windows PC](releasing.md#outstanding-acceptance-work).

The tests in the column "In the app" open Electron with a test profile. They need a
current build, so run `npm run build` first. Exceptions are named below.

| Area | Headless | In the app |
| --- | --- | --- |
| Database and upgrades | `npm run test:initialization` | `npm run test:desktop`, `node tests/crash-recovery.mjs` |
| Library and acquisition rules | `npm run test:rules`, `npm run test:review`, `npm run test:acquisitions` | `npm run test:acquisitions-ui`, `node tests/review-ui.mjs` |
| Lending and returning | | `node tests/loans-ui.mjs`, `node tests/overdue-ui.mjs`, `node tests/staff-circulation.mjs` |
| Patrons | | `node tests/staff-patrons.mjs` |
| Adding media | `npm run test:cataloguing` | `node tests/cataloguing-ui.mjs`, `node tests/staff-catalog.mjs` |
| Search, filters and order | `npm run test:media-search`, `npm run test:catalog-list` | `node tests/catalog-list-ui.mjs` |
| Editing several media | `npm run test:rules` | `node tests/edit-several-ui.mjs` |
| Media not borrowed for a while | | `node tests/collection-review-ui.mjs` |
| Labels | `npm run test:labels` | `node tests/labels-ui.mjs` |
| Stocktake | `npm run test:stocktake` | `node tests/stocktake-ui.mjs`, `node tests/stocktake-speed.mjs` |
| CSV, reports and settings | `npm run test:rules` | `node tests/parity-ui.mjs` |
| ISBN lookup | `npm run test:isbn` | `node tests/isbn-lookup-network.mjs`, `node tests/isbn-lookup-connections.mjs`, `node tests/isbn-lookup-ui.mjs` |
| Covers | | `node tests/cover-picture-ui.mjs`, `node tests/covers-ui.mjs` |
| Backup and restore | | `node tests/backup-restore-ui.mjs` |
| Import of the web application | `npm run test:legacy` | `node tests/validation-ui.mjs`, `npm run test:migrated` |
| Layout, theme and keyboard | `npm run test:theme` | `node tests/workspace-ui.mjs`, `node tests/keyboard-ui.mjs`, `node tests/catalog-title-wrap.mjs`, `node tests/staff-shell.mjs`, `node tests/staff-management.mjs` |
| Name and profile | `node tests/profile-isolation.mjs` | `npm run test:branding` |
| Installer and signing | `npm run test:installer-safety`, `npm run test:signing-mode` | |

`npm run test:desktop`, `npm run test:acquisitions-ui` and `npm run test:behavior`
build the app themselves. `isbn-lookup-connections.mjs` bundles its own build and
uses a local server.

These are checked by hand only: files opened in Excel, printing and the fit on a
label sheet, and scanning with a real phone or scanner.

### Desktop test

`npm run test:desktop` checks the real preload interface and SQLite, two restarts,
invalid operations, a second instance and a version-0 backup. It writes
`evidence/desktop-checkout.png` and prints the path of its test profile.

### Screenshots

`node tests/screenshots-ui.mjs` captures every screen and dialog in both themes into
`evidence/screenshots/` for review by eye. It asserts nothing about their looks.

### Browser test

Start `npm run dev`, then run `npm run test:browser` in a second terminal. The test
uses Microsoft Edge at its standard path. Set `$env:BROWSER_PATH` for another
Chromium browser.

If another checkout holds port 5173, use a different one:

```powershell
npm run dev -- --port 5199
```

```powershell
$env:BROWSER_TEST_URL = "http://127.0.0.1:5199/"
npm run test:browser
```

### Behavior test

`npm run test:behavior` is a pilot with the Playwright test runner. It runs
`tests/behavior/checkout.spec.mjs`, whose test **checkout remains visible after
reopening** traces to the scenario **Checkout an available copy and reopen the
library** in [`openspec/specs/circulation/spec.md`](../openspec/specs/circulation/spec.md).
It is part of neither `npm test` nor CI, and does not show that a release is ready.

### Import test

`npm run test:migrated` checks the import wizard, a refused preview, a failed
transaction, and lending after the import across restarts. It reads the files named
in `M3_EXPORT_FILE` and, optionally, `M3_BACKUP_FILE`. **Use only disposable files
with fictional data:**

```powershell
$env:M3_EXPORT_FILE = 'C:\path\to\fictional-export.json'
$env:M3_BACKUP_FILE = 'C:\path\to\fictional-backup.sql'
npm run test:migrated
```

### Preview restore test

`node tests/preview-backup-restore.mjs` checks that a backup of the old Preview
application can be restored. Set `MINIBIBLIO_PREVIEW_BACKUP` to a fictional backup
inside a `minibiblio-test-*` folder under the system's temporary directory. The test
refuses any other place.

## Rules behind the features

### Acquisitions

Money amounts are stored as integer cents. The rules are in
`electron/acquisitions.ts`, the calculation of amounts and balances in
`src/acquisitions.ts`.

### Attached files

To show an attached file, MiniBiblio writes a copy into its own
`minibiblio-files-*` folder under the system's temporary directory. It clears that
folder at start and quit.

### CSV files

- **Tabs in front of values:** the export writes a tab before text that has a digit
  before its first letter or begins with `=`, `+`, `-` or `@`, before a month name
  followed by a number ("November 1918"), and before the words WAHR, FALSCH, TRUE
  and FALSE.
- **Format column:** the last, empty column `MiniBiblio-CSV 1` names the format. A
  file with this column is read exactly, including spaces at the start or end of a
  value. The column does not prove that a file is unedited.
- **File names:** the suggested name is `minibiblio-catalog-YYYY-MM-DD.csv`, in
  German `minibiblio-katalog-YYYY-MM-DD.csv`.
- **Saving:** the library file and its journal files are refused as destination. The
  new file takes the permissions of its folder, not those of the file it replaces.
  Saved invoice files and the yearly PDF follow the same rule and also replace a
  file only once they are complete.

### Stocktake input

While a stocktake runs, no scanned code may press a button or tick a box, not even
a code that contains a Tab or a space. Typed input reaches the scan field after a
click elsewhere in the window. The button that declines a stocktake question has the
focus and is the only one that plain Enter presses.

In a test, Chromium once treated the window as hidden, and key presses then did not
arrive. The user guide therefore asks staff to keep the window in front.

## Measured speed

All times are from the development computer.

### Covers

Measured on 2026-12-25 with 1,000 media, each with a synthetic cover of 80 KB on
average (400 by 600 px). Times are medians of seven runs.

| 1,000 media | Without covers | With covers |
| --- | --- | --- |
| Library file, and each backup | 0.4 MB | 79 MB |
| Start of the application to the media list | 0.89 s | 0.96 s |
| Until the pictures in view are shown | | 1.08 s |
| Reload to the media list | 0.52 s | 0.58 s |

### Stocktake

Measured from the key or click until the screen is painted, with 5,000 expected
copies and 30 finished stocktakes of 3,000 missing copies each.
`node tests/stocktake-speed.mjs` measures again and fails above 200 ms for a scan or
1 s for a view.

| Step | Time |
| --- | --- |
| Outcome of a scan with 500 kept entries, slowest of 30 | under 0.15 s |
| Removing one of the 500 kept entries | under 0.15 s |
| Start a stocktake; open Stocktake while one runs | under 0.3 s |
| "Not yet seen" or the finishing view with 4,470 copies | under 0.8 s |
| "On loan" with 300 copies, the result with 1,940 missing copies | under 0.5 s |

`edit-several-ui.mjs` prints the times for 5,000 copies, and `labels-ui.mjs` the time
for 501 labels.
