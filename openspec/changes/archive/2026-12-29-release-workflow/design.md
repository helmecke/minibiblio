# Design

## Context

`.github/workflows/ci.yml` is the only workflow. The version is written in `package.json`, `package-lock.json`, two installer file names in `DESKTOP.md` and an assertion in `build/installer-static.mjs`. No signing identity exists. Tags `v0.1.0` to `v0.1.7` come from the retired stack; `0.4.0` was never tagged.

## Goals / Non-Goals

**Goals:** one workflow file, no new secrets or third-party actions beyond those CI uses plus artifact upload and download.

**Non-Goals:** signing, changelog curation, auto-update, releasing the current `0.4.0` without a version step.

## Decisions

- **One file, two triggers** (`workflow_dispatch`, `pull_request: closed` on `main`). A separate tag-triggered workflow would not start, because tags pushed with `GITHUB_TOKEN` trigger nothing.
- **Recognise the version pull request** by a `release/v*` head branch in this repository and `merged == true`; the version in `package.json` must equal the branch's.
- **Bump** with `npm version <step> --no-git-tag-version`, then rewrite only `MiniBiblio Setup x.y.z.exe` in the documents. A blanket replace would corrupt the upgrade history in `DESKTOP.md`.
- **`GITHUB_TOKEN`, not a personal token.** GitHub then holds CI on the version pull request until someone presses "Approve workflows to run". A token or App would avoid the click but adds a secret to maintain.
- **Build and publish in separate jobs.** The Windows build runs `npm ci`, `npm test` and `npm run package:win:unsigned -- --publish never` read-only and uploads the installer; an Ubuntu job with `contents: write` runs `gh release create --target <merge sha>`, which creates tag and release together.
- **Asset name** `MiniBiblio-Setup-<version>.exe`, because GitHub rewrites spaces in asset names. A `.sha256` file goes with it.
- **Installer check** asserts a `x.y.z` version and that manifest and lockfile agree.

## Risks / Trade-offs

- [Anyone can download an unsigned installer] → accepted for now by the maintainer; release notes say it is unsigned and point to the hash; signing can be added later.
- [Published release looks accepted although VM acceptance is open] → notes state that CI does not replace installer acceptance.
- [Publish job fails after a good build] → "Re-run failed jobs" uses the kept artifact.
