# Contributing

[فارسی](CONTRIBUTING.fa.md) · [Architecture](docs/ARCHITECTURE.md) · [Trust and limitations](docs/TRUST.md) · [Roadmap](ROADMAP.md)

Thank you for helping. Changes can include documentation, accessibility, test fixtures and code. The [issue tracker](https://github.com/parham7991/ara-antigravity-gateway/issues) and PRs are public; do not post credentials, private code, conversation content, sensitive paths or unreviewed logs. Do not publish vulnerability details in a public issue or PR; see [security reporting](#security-reporting). No response time or acceptance is guaranteed.

## Before you begin

- Use a disposable development checkout and synthetic data. Tests do not require an Antigravity installation, provider account or real credentials. **Do not run `install.bat`, `uninstall.bat`, `repair`, or migration tools as part of development setup:** they operate on real application or user data. An isolated VM and a separate explicit test plan are needed for real installation tests.
- CI currently tests Node **20 and 22** on Ubuntu and Windows. Use one of these for development; `package.json` declares a runtime minimum of Node 18.17, which is not the CI test matrix or evidence that all developer dependencies run there. Python 3 is needed for generated website pages. Install Git, Node and npm through sources you trust.
- `npm ci` downloads locked dependencies and can run package lifecycle scripts. Inspect the lockfile/scripts and use a trusted, isolated environment if that risk matters. No extra secrets or production services are needed for the commands below.
- `main` can contain unreleased changes after the latest tag. The package version alone does not identify a build: compare with the tag and the [releases page](https://github.com/parham7991/ara-antigravity-gateway/releases) (latest published: `3.8.0`; the older `3.7.0` ZIP lacks its fixes). Consult the [trust page](docs/TRUST.md) and [quickstart](docs/QUICKSTART.md) for risks, terms and actual release behavior.

## Setup and checks

Fork this repository on GitHub, then clone your fork (replace `YOUR-USER` locally with your actual account):

```sh
git clone https://github.com/YOUR-USER/ara-antigravity-gateway.git
cd ara-antigravity-gateway
git switch -c docs/my-change
node --version
npm ci
npm run typecheck
npm test
npm run build
node bin/ara.js version
```

The full suite has platform-specific skips; CI runs its own Linux/Windows matrix. A successful fixture test does not prove a real device or service is compatible. Run one targeted file while iterating:

```sh
npx vitest run test/engine-compatibility.test.ts
```

For website or generated trust/demo changes, from the repository root:

```sh
python3 site/tools/build-pages.py
npm run build
node site/tools/build-demo.cjs
npm test
git diff --check
git status --short
```

Commit the generated site changes along with their sources. `site/tools/export-rules.cjs` is run during website deployment; do not treat the demo's simulated data as a real provider test.

## Make and submit a change

1. Check [existing issues](https://github.com/parham7991/ara-antigravity-gateway/issues) and [starter tasks](docs/STARTER-TASKS.md); for larger or behavior-changing work, describe the problem and trade-offs before spending significant effort. A draft task is not an assigned GitHub issue.
2. Make a focused change with regression tests where appropriate. Keep English and Persian user-facing documentation consistent. For security, installers and state migrations, include failure cases and preserve data; don't bypass safety checks or claim atomicity without evidence.
3. Run the relevant checks above. State exactly what was and wasn't tested, including operating system, Node version, fixtures versus real services, and compatibility implications. Review your diff for secrets, personal data, logs and generated artifacts.
4. Commit your branch and push it to **your fork**: `git push -u origin docs/my-change`. On GitHub, open a pull request from your fork branch to this repository's `main`; fill in the PR template. Do not include user data. Maintainers can ask for changes, and CI is not a guarantee of review or acceptance. If a check fails, investigate and report its actual output after redaction.

Please discuss behavior changes that affect provider cost, compatibility, recovery or privacy; avoid unrelated refactors. Follow the Apache-2.0 license and include attribution for material you are entitled to contribute. Never submit someone else's secret or private transcript.

## Security reporting

Do not open a public issue with a vulnerability's exploit details. Visit the repository's **Security** tab and check whether private vulnerability reporting is actually available. If it is, use that private channel and disclose only the minimum necessary; availability and response time are not verified or promised here. If no private channel is available, do not post sensitive details publicly: ask the project owner for a private reporting method without disclosing the vulnerability, and wait for confirmation. Never send credentials or unredacted user files.
