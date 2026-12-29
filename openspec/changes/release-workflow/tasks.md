# Tasks

## 1. Version-independent checks

- [ ] 1.1 Replace the `0.4.0` assertion in `build/installer-static.mjs` with an `x.y.z` check; verify `npm run test:installer-safety` passes before and after `npm version patch --no-git-tag-version` (then restore the version)

## 2. Release workflow

- [ ] 2.1 Add `.github/workflows/release.yml` with the dispatch job; verify it parses with `actionlint` and that its bump commands, run locally, change only the manifest, lockfile and installer file names
- [ ] 2.2 Add the build and publish jobs; verify with `actionlint` and that `npm run package:win` produces the file the job uploads

## 3. Documentation

- [ ] 3.1 Describe the release steps in `DESKTOP.md`, and update its statements and those in `README.md` about publishing the unsigned installer; verify by reading both against the delta specs

## Workflow follow-up

- After the merge, dispatch a patch release, approve the CI run on the version pull request, merge it, and check tag, installer and hash on the release page.
- Archive the change and sync the delta specs.
