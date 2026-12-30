# Contributing to MiniBiblio

Thank you for helping to improve MiniBiblio. Bug reports, ideas, translations,
documentation and code are all welcome. Please be friendly and assume good intent.

**Never put real library data in an issue, a pull request, a screenshot or a
test.** Libraries and backups contain personal data. Use fictional data only.

## Report a bug

First check the [open issues](https://github.com/helmecke/minibiblio/issues).
If the bug is new, open an issue with:

- the MiniBiblio version, or the commit if you built it yourself, and your
  Windows version
- the steps that lead to the bug, starting from a screen in the sidebar
- what you expected and what happened instead
- a screenshot with fictional data, if it helps

**Do not report a security problem in a public issue.** Use the
[private report form](https://github.com/helmecke/minibiblio/security/advisories/new)
instead. Only you and the maintainers can see the report.

## Suggest a feature

Open an issue that describes the task you want to do in your library and what
makes it hard today. Wait for a maintainer's answer before you write code, so
that you do not work on something that does not fit.

## Set up the project

You need Windows, Git and Node.js 24 or newer. Fork the repository, clone your
fork, and run this in PowerShell from its root:

```powershell
npm ci
npm run desktop:isolated
```

The second command builds the app and opens it with fictional data in a new
temporary profile. Use it for all testing by hand: `npm run desktop` opens the
normal library of your Windows account instead.

For work on the interface alone, `npm run dev` serves a browser version with
fewer features at <http://127.0.0.1:5173/>.

## Make a change

1. Create a branch from `main`.
2. For a new feature or a change in behavior, agree on a plan first (see
   [Plan a feature](#plan-a-feature)). Bug fixes, documentation and version bumps
   need none.
3. Make the change. Keep it to one topic.
4. Add or update a test for changed behavior. Update the
   [user guide](docs/user-guide.md) if staff will notice the change, and the
   [development guide](docs/development.md) if developers will.
5. [Run the checks](#run-the-checks).
6. Open a pull request.

Follow these rules:

- Write code, comments, documentation and commit messages in English.
- Add every interface text in German and English in `src/i18n.ts`.
- Follow the rules for interface design, internet access and tests in
  [`AGENTS.md`](AGENTS.md). They apply to people as well as to coding agents.

### Plan a feature

Features are planned with [OpenSpec](https://github.com/Fission-AI/OpenSpec).
Once a maintainer has agreed to the idea in its issue:

1. Create the branch `openspec/<change-id>` from `main`.
2. Write the plan in `openspec/changes/<change-id>/`. The folders in
   `openspec/changes/archive/` are examples.
3. Open a draft pull request that contains only the plan.
4. Start the implementation on the same branch after a maintainer has approved
   the plan.

[`openspec/config.yaml`](openspec/config.yaml) holds the full process. If you do
not want to write the plan yourself, say so in the issue.

## Run the checks

Run these before every pull request:

```powershell
npm run build
npm test
```

`npm test` does not open the app. If you changed a screen, also run the test that
covers it, for example `node tests/stocktake-ui.mjs`. These tests need a current
build. The [development guide](docs/development.md#tests) lists them by area.

If you changed `legacy-export/`, run its tests as described in its
[README](legacy-export/README.md).

## Open a pull request

- Explain what changes and why, and link the issue.
- Say which checks you ran and what you tested by hand.
- Add screenshots with fictional data for visible changes.
- Name anything that could put existing libraries or backups at risk.

Write commit messages as
[Conventional Commits](https://www.conventionalcommits.org/), for example
`fix(labels): keep the focus after a failure`.

CI builds the app and runs headless checks on every pull request. It does not run
the tests that open the app, so your own results matter. A maintainer reviews and
merges the pull request, and [publishes releases](docs/releasing.md).

## License

MiniBiblio is available under the [MIT License](LICENSE). By contributing, you
agree that your contribution is published under the same license.
