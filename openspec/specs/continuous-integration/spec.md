# continuous-integration Specification

## Purpose
Defines repeatable automated validation for the Windows desktop preview and its standalone selective legacy exporter. Historical web/backend CI requirements remain in archived changes; they do not define the active workflow.

## Requirements

### Requirement: Repeatable Windows desktop validation
The project SHALL provide non-interactive commands in the repository root that build the renderer and Electron main/preload bundles, check TypeScript, validate fictional legacy exports, verify database initialization, and verify that signed packaging fails closed without signing credentials.

#### Scenario: Contributor validates the desktop
- **WHEN** a contributor installs `package-lock.json` dependencies with `npm ci`
- **THEN** `npm run build`, `npm run test:legacy`, `npm run test:initialization`, and `npm run test:signing-mode` each terminate with a success or failure status

#### Scenario: Database initialization regresses
- **WHEN** a fresh normal profile receives fictional seed records, existing user records change on reopen, or isolated test fixtures fail to initialize
- **THEN** the database initialization test fails without opening a normal user profile

#### Scenario: Signing credentials are absent
- **WHEN** the signing-mode test runs in its sanitized environment
- **THEN** it verifies that the signed command stops at preflight before building or packaging and does not access real signing credentials

### Requirement: Independent selective exporter validation
The project SHALL maintain an independent Python project and committed `uv.lock` in `legacy-export/`. Exporter validation SHALL NOT require the legacy application, root Python dependencies, PostgreSQL, Docker, a source DSN, or real library data.

#### Scenario: Contributor validates the exporter
- **WHEN** a contributor runs `uv sync --locked` followed by `uv run --no-sync python -m unittest discover -s . -p "test_*.py" -v` from `legacy-export/`
- **THEN** dependencies are installed from the exporter lockfile and fictional in-memory exporter tests report a success or failure status

#### Scenario: Export safety behavior regresses
- **WHEN** covered schema/revision refusal, credential exclusion, serialization, bounds, reference checks, or no-overwrite publication behavior regresses
- **THEN** at least one exporter test fails without connecting to a database

### Requirement: Pull-request continuous integration
The repository SHALL automatically run independent desktop and exporter validation jobs on GitHub-hosted runners for pull requests and pushes to `main`. The desktop job SHALL run on Windows.

#### Scenario: Pull request updates the application
- **WHEN** a pull request is opened or updated
- **THEN** GitHub Actions runs the desktop build and headless checks on Windows and the standalone exporter tests in a separate job

#### Scenario: Change reaches main
- **WHEN** a revision is pushed to `main`
- **THEN** GitHub Actions runs both validation jobs for that revision

#### Scenario: One validation area fails
- **WHEN** either desktop or exporter validation fails
- **THEN** the workflow reports failure without suppressing the other job's independently reported result

### Requirement: Reproducible and least-privilege CI execution
Continuous integration SHALL install dependencies from the corresponding committed lockfiles, use explicit supported runtime versions, avoid application and signing secrets, and grant only read-only repository contents permission.

#### Scenario: CI installs project dependencies
- **WHEN** either validation job installs dependencies
- **THEN** it uses `npm ci` in the repository root or `uv sync --locked` in `legacy-export/` and fails rather than silently updating dependency resolution

#### Scenario: CI runs untrusted pull-request code
- **WHEN** validation runs for a pull request
- **THEN** jobs receive no application, database, or signing credentials and have read-only repository contents permission

### Requirement: Preview acceptance limits remain explicit
Passing CI SHALL NOT establish release readiness or replace manual GUI, installer, signed-build, offline Windows, or recovery acceptance.

#### Scenario: Headless checks pass
- **WHEN** the desktop build, headless checks, and exporter fixtures pass
- **THEN** clean Windows installation/upgrade, authorized signing, broader legacy-data reconciliation, and recovery acceptance remain separately required

### Requirement: Active dependency update scope
Dependabot SHALL target the desktop npm project, the standalone exporter uv project, and GitHub Actions, rather than obsolete root web/backend or Docker dependencies.

#### Scenario: Scheduled dependency checks run
- **WHEN** Dependabot performs its weekly checks
- **THEN** it checks `/` with the npm ecosystem, `/legacy-export` with the uv ecosystem, and repository workflows with the GitHub Actions ecosystem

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
