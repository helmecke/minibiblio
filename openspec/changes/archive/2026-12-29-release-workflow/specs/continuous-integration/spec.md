# Spec Delta

## REMOVED Requirements

### Requirement: No automated publication
**Reason**: The maintainer releases through a workflow that publishes a tag, a release and the installer.
**Migration**: Replaced by "Publication only through the release workflow"; the publication rules themselves are in `release-publishing`.

## ADDED Requirements

### Requirement: Publication only through the release workflow
No repository workflow other than the release workflow SHALL publish container images, packages, installers or releases. Continuous integration SHALL publish nothing. The release workflow SHALL use no signing credentials and SHALL grant write access only to the steps that open the pull request or publish.

#### Scenario: Validation succeeds
- **WHEN** all continuous-integration jobs pass
- **THEN** no MiniBiblio artifact is published, signed, or packaged as a consequence

#### Scenario: Version tag is pushed by hand
- **WHEN** a version tag is pushed
- **THEN** no publication workflow runs

#### Scenario: Release build installs dependencies
- **WHEN** the release workflow builds the installer
- **THEN** the job running dependency and build code has read-only repository contents permission
