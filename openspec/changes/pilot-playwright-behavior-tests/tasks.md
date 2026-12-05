# Tasks

## 1. Local runner and checkout scenario

- [x] 1.1 Add a Playwright-version-compatible `@playwright/test` dev dependency and lockfile, a dedicated runner configuration limited to `tests/behavior`, and a separate `test:behavior` script that runs `npm run build` then that configuration; verify `npm ci` and `npx playwright test --config playwright.behavior.config.mjs --list` succeed without discovering standalone scripts.
- [x] 1.2 Implement `tests/behavior/checkout.spec.mjs` as the explicitly mapped **checkout remains visible after reopening** test for `specs/circulation/spec.md` scenario **Checkout an available copy and reopen the library**. Use the disposable seeded profile, real Electron and scoped UI assertions described in the design; verify `npm run test:behavior` passes on Windows and reports exactly this scenario.
- [ ] 1.3 Document in `DESKTOP.md` the mapping, Windows Node 24+ prerequisites, exact command `npm ci` followed by `npm run test:behavior`, disposable profile retention and the limits of the pilot; verify the documented commands run as written on Windows.

## 2. Integration verification

- [ ] 2.1 On Windows run `npm test` and `npm run test:desktop` and confirm their existing behavior still passes; inspect `package.json` and `.github/workflows` diffs to verify `npm test`, existing scripts, and hosted CI triggers/jobs were not changed.
- [ ] 2.2 Verify the pilot fails if either the post-checkout or post-reopen copy/borrower assertion is deliberately made false, then restore the assertion and rerun `npm run test:behavior` successfully; ensure no deliberate failure edits remain.
- [ ] 2.3 Run `openspec validate pilot-playwright-behavior-tests --strict` and confirm the scenario-to-test mapping and all scope boundaries remain accurate.
