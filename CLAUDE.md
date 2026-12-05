# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Primary entrypoint: Windows desktop preview

Start with `desktop/README.md` for desktop development, tests, packaging, or
release verification. The developer path is the Windows-first Electron
preview. It is **not production-ready**; use fictional
data only and keep the legacy installation separate.

From the repository root in PowerShell, with Node.js 24+ and npm:

```powershell
cd desktop
npm ci
npm run desktop
```

This builds and launches Electron without the legacy servers, Python, PostgreSQL,
or Docker. `npm run dev` inside `desktop/` runs the browser UI with synthetic
in-memory data; it does not validate the Electron bridge or SQLite persistence.
Use `desktop/package.json` and `desktop/README.md` for desktop validation commands.
Run desktop npm commands from `desktop/`, which owns its manifest and lockfile.
Root `dev`, `desktop`, `build`, and `test` scripts also forward to desktop;
install dependencies with `npm ci --prefix desktop` first. Root `npm test` runs
only initialization, legacy-import validation, and signing-mode checks, not the
full Electron or clean-VM acceptance suite.

### Current state and release limits

The preview has catalog/patron management, circulation, CSV preview, reports,
settings, selective legacy import, and SQLite backup/restore. The Electron main
process owns the database; the sandboxed renderer uses a narrow typed preload
interface. Read `desktop/PARITY_REVIEW.md` before claiming workflow parity.

Release remains blocked on broader legacy-data validation and staff
reconciliation, authorized signed Windows builds and clean Windows 11 x64
install/upgrade/offline acceptance, and clean-VM recovery/ACL/interruption checks.
Local process-kill tests do not prove hardware power-loss recovery.
`desktop/README.md` is the detailed acceptance reference. `package:win` is an
unsigned local packaging experiment, not a distributable release; the separate
signed command requires protected signing credentials. Never commit or print
credentials or claim an artifact is signed without verification.

### Source and operational safety

- The legacy Next.js + FastAPI source, runtime, deployment, and migration tooling
  are retired from this checkout; Git history preserves the historical source.
  Source retirement does not authorize changes to an existing installation or
  its data and does not establish desktop production readiness.
- MiniBiblio uses `%APPDATA%\MiniBiblio\MiniBiblio.sqlite`; the Preview
  profile remains separate and is not automatically migrated or deleted.
  Normal fresh profiles start empty. Fictional seeding is enabled only for
  isolated `MINIBIBLIO_TEST_DIR` profiles in disposable `minibiblio-test-*`
  directories; never target real data.
- For export/import work, read `desktop/legacy-export/README.md` first. The
  selective exporter accepts only merged revision `a55cdc127c38` and requires an
  explicitly authorized offline PostgreSQL copy. Keep DSNs secret and exported
  personal data in private storage; exports are neither encrypted nor anonymized.
- Historical SQL restore scripts can drop/recreate their target database. Treat dumps
  as executable, untrusted input and restore only into an authorized isolated
  disposable instance, never a live installation.
- Use only explicitly authorized disposable offline PostgreSQL copies for
  exporter integration checks; never reuse a production connection.
- Report the exact validation performed and outstanding acceptance gaps. Local
  backups and passing development tests do not establish release readiness.

## Retired legacy application

Historical web setup and deployment instructions in Git history are not current
development instructions. The desktop app needs no Python, PostgreSQL, Docker,
or web API. For selective export, use the independent dependency and schema
contract in `desktop/legacy-export/README.md`; the exporter must remain independent
of the retired API and migration runner.

## Key Paths

- `desktop/` - Electron + React + SQLite development preview; separate npm lockfile
- `desktop/legacy-export/` - Standalone selective exporter and safety contract
- `desktop/electron/` - Main-process persistence and typed preload bridge
- `desktop/src/` - Desktop renderer
- `desktop/tests/` - Fictional-data browser, Electron, and packaging checks

# Context7 MCP Server

**Purpose**: Official library documentation lookup and framework pattern guidance

## Triggers

- Import statements: `import`, `require`, `from`, `use`
- Framework keywords: React, Vue, Angular, Next.js, Express, etc.
- Library-specific questions about APIs or best practices
- Need for official documentation patterns vs generic solutions
- Version-specific implementation requirements

## Choose When

- **Over WebSearch**: When you need curated, version-specific documentation
- **Over native knowledge**: When implementation must follow official patterns
- **For frameworks**: React hooks, Vue composition API, Angular services
- **For libraries**: Correct API usage, authentication flows, configuration
- **For compliance**: When adherence to official standards is mandatory

## Works Best With

- **Sequential**: Context7 provides docs → Sequential analyzes implementation strategy
- **Magic**: Context7 supplies patterns → Magic generates framework-compliant components

## Examples

```
"implement React useEffect" → Context7 (official React patterns)
"add authentication with Auth0" → Context7 (official Auth0 docs)
"migrate to Vue 3" → Context7 (official migration guide)
"optimize Next.js performance" → Context7 (official optimization patterns)
"just explain this function" → Native Claude (no external docs needed)
```

# Sequential MCP Server

**Purpose**: Multi-step reasoning engine for complex analysis and systematic problem solving

## Triggers

- Complex debugging scenarios with multiple layers
- Architectural analysis and system design questions
- `--think`, `--think-hard`, `--ultrathink` flags
- Problems requiring hypothesis testing and validation
- Multi-component failure investigation
- Performance bottleneck identification requiring methodical approach

## Choose When

- **Over native reasoning**: When problems have 3+ interconnected components
- **For systematic analysis**: Root cause analysis, architecture review, security assessment
- **When structure matters**: Problems benefit from decomposition and evidence gathering
- **For cross-domain issues**: Problems spanning frontend, backend, database, infrastructure
- **Not for simple tasks**: Basic explanations, single-file changes, straightforward fixes

## Works Best With

- **Context7**: Sequential coordinates analysis → Context7 provides official patterns
- **Magic**: Sequential analyzes UI logic → Magic implements structured components
- **Playwright**: Sequential identifies testing strategy → Playwright executes validation

## Examples

```
"why is this API slow?" → Sequential (systematic performance analysis)
"design a microservices architecture" → Sequential (structured system design)
"debug this authentication flow" → Sequential (multi-component investigation)
"analyze security vulnerabilities" → Sequential (comprehensive threat modeling)
"explain this function" → Native Claude (simple explanation)
"fix this typo" → Native Claude (straightforward change)
```

# Serena MCP Server

**Purpose**: Semantic code understanding with project memory and session persistence

## Triggers

- Symbol operations: rename, extract, move functions/classes
- Project-wide code navigation and exploration
- Multi-language projects requiring LSP integration
- Session lifecycle: `/sc:load`, `/sc:save`, project activation
- Memory-driven development workflows
- Large codebase analysis (>50 files, complex architecture)

## Choose When

- **Over Morphllm**: For symbol operations, not pattern-based edits
- **For semantic understanding**: Symbol references, dependency tracking, LSP integration
- **For session persistence**: Project context, memory management, cross-session learning
- **For large projects**: Multi-language codebases requiring architectural understanding
- **Not for simple edits**: Basic text replacements, style enforcement, bulk operations

## Works Best With

- **Morphllm**: Serena analyzes semantic context → Morphllm executes precise edits
- **Sequential**: Serena provides project context → Sequential performs architectural analysis

## Examples

```
"rename getUserData function everywhere" → Serena (symbol operation with dependency tracking)
"find all references to this class" → Serena (semantic search and navigation)
"load my project context" → Serena (/sc:load with project activation)
"save my current work session" → Serena (/sc:save with memory persistence)
"update all console.log to logger" → Morphllm (pattern-based replacement)
"create a login form" → Magic (UI component generation)
```

# GitHub MCP Server

**Purpose**: Direct GitHub platform integration for repository management, issues, PRs, CI/CD, and code analysis

## Triggers

- Repository operations: browse code, search files, analyze commits, manage branches
- Issue management: create, update, triage, comment on issues
- Pull request workflows: create PRs, review code, merge changes
- CI/CD operations: monitor GitHub Actions, analyze build failures, manage releases
- Code security: scanning alerts, Dependabot alerts, secret scanning
- Team collaboration: discussions, notifications, project boards

## Choose When

- **Over manual git commands**: For GitHub-specific operations (issues, PRs, Actions)
- **For automation**: Creating issues/PRs programmatically, bulk operations
- **For code review**: Adding review comments, approving/requesting changes
- **For CI/CD insight**: Checking workflow status, analyzing failed builds
- **For security**: Reviewing code scanning alerts, Dependabot updates

## Default Toolsets

- `context` - Current user and GitHub context
- `repos` - Repository operations (branches, commits, files)
- `issues` - Issue management
- `pull_requests` - PR operations
- `users` - User information

## Additional Toolsets

- `actions` - GitHub Actions workflows
- `code_security` - Code scanning alerts
- `dependabot` - Dependency alerts
- `discussions` - GitHub Discussions
- `projects` - GitHub Projects
- `notifications` - Notification management
- `secret_protection` - Secret scanning

## Works Best With

- **Serena**: GitHub provides remote context → Serena handles local semantic operations
- **Sequential**: GitHub surfaces issue/PR context → Sequential analyzes complex problems

## Examples

```
"create an issue for this bug" → GitHub (issue_write with method: create)
"list open PRs" → GitHub (list_pull_requests)
"check CI status" → GitHub (pull_request_read with method: get_status)
"review this PR" → GitHub (pull_request_review_write)
"search for authentication code" → GitHub (search_code)
"what failed in the build?" → GitHub (get_job_logs with failed_only: true)
```
