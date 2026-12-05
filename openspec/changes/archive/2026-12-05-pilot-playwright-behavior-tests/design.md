# Design

## Context

`tests/desktop.mjs` already launches built Electron with Playwright, a `mkdtemp` `minibiblio-test-` profile, `MINIBIBLIO_TEST_DIR`, and seeded fictional data; it tests checkout and restart amongst other cases. `playwright` is installed but the test runner is not. The normal profile is real user data and must never be used for testing. See the proposal for motivation and the circulation delta for the behavioral contract.

## Goals / Non-Goals

**Goals:** Use runner reporting for one real Electron scenario, with explicit traceability and isolated persistent state.

**Non-Goals:** Changing product behavior, returns, Cucumber, migrating other scripts, a general-purpose specification checker, or adding this pilot to `npm test` or hosted CI.

## Decisions

- Add a compatible `@playwright/test` dev dependency and lockfile, aligned with the existing Playwright version. Use a dedicated configuration and test directory so runner discovery cannot accidentally include existing `.mjs` scripts. A separate `test:behavior` npm script builds first and runs only that configuration. This avoids disrupting existing commands; replacing the standalone suite is outside the pilot.
- Map `circulation` / **Checkout an available copy and reopen the library** to `tests/behavior/checkout.spec.mjs` test **checkout remains visible after reopening**. Keep the mapping in the test and contributor documentation, with the exact spec path and scenario title; no automated general-purpose trace checker.
- Launch Electron via `_electron` and `args: ["."]` against a newly created OS-temp `minibiblio-test-` directory passed as `MINIBIBLIO_TEST_DIR`, using seeded fixtures and never a normal profile. Close the first app before reopening the same directory, and close any live app in `finally` even on failure. Retain the directory and print its path consistent with existing tests. No direct SQLite mutation or fake browser adapter is used to prove the behavior.
- Follow `tests/desktop.mjs`: search `Grün`, select `Wildes Grün Johanna`, check the selected copy is available, choose fictional `p2` / `Max Muster`, and confirm. Assert within the selected copy's UI that its checked-out state and borrower are visible both before and after the second launch; do not rely solely on text elsewhere on the page. Validate actual accessible labels/state while implementing. This uses the real preload and database rather than in-memory Vite data.

## Risks / Trade-offs

- [Electron Playwright support is experimental and UI selectors may evolve] → Use user-facing locators, scope assertions to the selected copy, and report actionable failures.
- [A shared or normal profile could corrupt data] → Create a fresh permitted temporary directory per test and explicitly pass it on both launches; leave fictional artifacts for inspection.
- [A passing pilot is overinterpreted] → Document that it tests one Windows development Electron scenario, not release readiness, installed-app behavior, broad parity, recovery, or CI.

## Migration Plan

Add the runner and isolated script without changing existing entry points. Rollback removes the pilot files, new script and runner dependency/lockfile changes; existing scripts and CI remain usable. No data migration is involved.
