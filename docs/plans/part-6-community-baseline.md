# Part 6 — community and contribution baseline

This baseline records the first increment, not proof that a community member has completed the workflow. The [Persian execution plan](برنامه-پارت-۶-جامعه-مستندات-و-مشارکت.md) defines the gates. Main and the published v3.7.0 ZIP are different artifacts.

## Before this increment

- The repository had bug and feature templates, but no root contribution guide, PR template, starter tasks or current status-oriented roadmap. The bug template invited complete doctor output and log excerpts despite warning that issues are public.
- README listed core commands without explaining the fork/branch/PR workflow or explicitly excluding installer use from development setup. `package.json` declares Node >=18.17, while CI tests Node 20/22 on Ubuntu/Windows; these statements are not equivalent.
- `docs/ARCHITECTURE.md` still described an unconditional restore, legacy archive swaps and a less precise origin rule; main now has interruption markers, retained history and exact same-origin checks. It also described all Google forwarding as untouched and unconditionally flushing partial tools. Each was corrected with scoped language.
- The long changelog is historical release reporting. It lacked an Unreleased section to distinguish post-release work; past statements are preserved and do not become independent validation by repetition.

## Work started

- Added bilingual developer guidance, synthetic-data setup, explicit no-installer warning, reporting privacy, actual CI matrix and fork-to-PR instructions. Templates avoid prompting for raw diagnostics; private vulnerability reporting is conditional on verifying its availability, not a claimed support channel or SLA.
- Added three scoped bilingual starter proposals, status roadmap, bilingual architecture overview, tool troubleshooting and an Unreleased changelog. Proposed tasks are not opened issues or assigned work. Open security/recovery gates and limitations remain open.
- Automated tests cover selected relative links, warnings, version distinctions and architecture claims; they cannot establish the semantic correctness of every paragraph, actual GitHub UI behavior, channel availability or future links.

## Evidence and outstanding acceptance

- A separate disposable Linux source copy (no `.git`, `node_modules` or `dist`) ran `npm ci` using the lockfile, Node 20.20.2/npm 10.8.2, targeted test, typecheck, full suite, build, CLI version and both site generators. The full suite had **1073 passed and 9 skipped** before the community-doc test was added. This is not a clone of a public fork, a Windows local setup, a fresh-person usability study, nor a real PR.
- After adding the documentation checks, the main workspace full suite passed **1078 tests, with 9 skipped**; typecheck, build and targeted document tests passed. The fresh-copy run predates the added documentation test.
- GitHub issue creation, PR review and private reporting availability have not been verified in this increment; no public issue, tag or release was created. Independent newcomer fork-to-PR acceptance is therefore **open**. Tests on synthetic data do not prove actual Antigravity installation or vendor compatibility.

## Reproducible synthetic evidence increment

Added `evidence/brake-synthetic.json`, documentation, a local replay script and Vitest checks. Five hand-authored examples matched the current matcher (5/5); commands are data and are never executed. The chosen examples and labels are not independent; no safety percentage, actual hook behavior or historical 1,476/262 dataset is inferred. The older clean-source developer run predates this increment; this run was on the existing local workspace. Independent newcomer, actual public PR and private disclosure availability remain open.
