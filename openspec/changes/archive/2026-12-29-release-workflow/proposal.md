# Proposal

## Why

Releasing MiniBiblio is manual: the version is edited by hand in several files, no tag marks a released state, and the installer exists only on the machine that built it. The maintainer wants to start a release from GitHub and download the installer from the release page.

## What Changes

- A release workflow that the maintainer dispatches with a version step (patch, minor or major). It opens a pull request that sets the new version wherever the current one is written.
- Merging that pull request creates the tag `v<version>` and a GitHub release with the Windows installer and its SHA-256 hash attached.
- **BREAKING** (policy): repository workflows may now publish releases, and the **unsigned** installer is published in this public repository. The maintainer accepts this for now, so the wording in `DESKTOP.md` and `README.md` that forbids it is removed.
- The static installer check stops requiring version `0.4.0`, which would fail every version pull request.

## Capabilities

### New Capabilities

- `release-publishing`: dispatching a version pull request and publishing the tag, release and installer when it is merged.

### Modified Capabilities

- `continuous-integration`: the ban on automated publication narrows to everything except the release workflow.

## Impact

- New `.github/workflows/release.yml`.
- `build/installer-static.mjs`, `README.md`, `DESKTOP.md`.
- Repository setting "Allow GitHub Actions to create and approve pull requests" (switched on 2026-12-29).
- Signed releases, auto-update and other platforms are not part of this change.
