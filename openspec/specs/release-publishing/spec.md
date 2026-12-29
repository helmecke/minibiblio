# release-publishing Specification

## Purpose

Lets the maintainer release a new MiniBiblio version from GitHub, with a reviewed version change and a downloadable Windows installer.

## Requirements

### Requirement: Dispatched version pull request
The maintainer SHALL be able to dispatch a release from `main` with a patch, minor or major step. The workflow SHALL open a pull request that sets the next version in the package manifest, its lockfile and the documented installer file names. Historical mentions of earlier versions SHALL stay unchanged.

#### Scenario: Patch release is dispatched
- **WHEN** the maintainer dispatches a patch release while the version is 0.4.0
- **THEN** a pull request from `release/v0.4.1` changes the version to 0.4.1 and nothing is tagged or published

#### Scenario: Version is already taken
- **WHEN** the tag or release branch for the next version already exists
- **THEN** the run fails without changing either

#### Scenario: Dispatched from another branch
- **WHEN** the workflow is dispatched from a branch other than `main`
- **THEN** no pull request is opened

### Requirement: Publication on merge
Merging a version pull request from this repository SHALL create the tag `v<version>` on the merge commit and a release that carries the Windows installer built from that commit and the installer's SHA-256 hash. The release notes SHALL say that the installer is unsigned.

#### Scenario: Version pull request is merged
- **WHEN** the pull request `release/v0.4.1` is merged
- **THEN** release `v0.4.1` offers the installer and its hash for download

#### Scenario: Pull request is closed or unrelated
- **WHEN** a version pull request is closed without merging, or another pull request or a fork's `release/` branch is merged
- **THEN** nothing is tagged or published

#### Scenario: Build fails
- **WHEN** the headless checks or packaging fail for the merge commit
- **THEN** neither tag nor release is created
