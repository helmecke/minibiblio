# Proposal

## Why

The existing Electron checks use standalone Playwright scripts, making it harder to evaluate the Playwright test runner's scenario reporting for real circulation behavior. A narrow local pilot can establish whether that runner expresses a persistent checkout clearly without migrating the existing suite.

## What Changes

- Specify and trace one checkout-and-reopen scenario to a named `@playwright/test` Electron test on Windows.
- Add a separately invoked local pilot using a disposable seeded fictional profile and the existing Electron launch conventions.
- Document the pilot's exact commands and limitations; leave existing standalone tests, `npm test`, and hosted CI behavior unchanged.

## Capabilities

### New Capabilities

- `circulation`: Checkout of an available copy to a borrower and visibility of the persisted loan after reopening.

### Modified Capabilities

None.

## Impact

The future implementation adds `@playwright/test`, a local runner configuration and focused test, and documentation; it may update the npm lockfile and add a separate npm script. It exercises built Electron, preload, and SQLite with fictional fixtures, without changing application behavior or hosted CI.
