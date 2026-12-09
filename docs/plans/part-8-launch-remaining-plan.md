# Part 8 — remaining launch items: plan and status

Scope: the user's remaining list (site 🔴🟡🟢, project 🔴🟡🟢). Constraints: no purchases, credentials, public posts or publication without review. Fixture results are kept separate from real-product results.

| Item | Status | Evidence / limit |
|---|---|---|
| Hero numbers with footnotes + benchmark/methodology page (EN/FA) + downloadable results | Done | `site/benchmark/`, `site/fa/benchmark/`, `evidence/slim-synthetic-result.json` (CI drift test). Historical figures are labelled as not reproducible. |
| 90 s "download to first reply" video in hero + README | Done | `site/assets/video/first-reply-90s.webm`. Terminal text comes from the probe10 log and ARA main (wrapped or omitted lines are marked). Render script: `tools/launch-video/`. |
| macOS/Linux button, version-aware badge, warnings, keys FAQ, trust evidence line | Done | `site/release.json` drives the warnings; they disappear once a fixed release is recorded there. |
| Persian site `/fa/` | Done (already existed; new sections are bilingual) | |
| Enterprise Gateway mode + `admin_settings.json`/`gateway.env` + Import guide | Done (experimental) | `docs/ENTERPRISE-GATEWAY*.md`; real `agy` 1.5.27 fixture run; 7 e2e tests. **Beta exit / default installer: blocked** until the app/IDE and Windows have been checked on clean machines. |
| DPAPI default, no Base64 writes, encrypted Unified key, `ara keyring` migration | Done | `docs/KEY-PROTECTION*.md`; CLI smoke test found and fixed the missing-keyring bug (test fails without the fix). |
| 429 / RESOURCE_EXHAUSTED failover | Done | Pattern bug fixed; immediate per-model cooldown; both changes verified fail-first. |
| Compatibility matrix | Partial | Only `agy` 1.5.27 can be obtained here (older builds return 401; app/IDE need a desktop and sign-in). |
| Antivirus page | Done | `docs/ANTIVIRUS*.md`; no signing exists. |
| v3.8.0 | Candidate prepared, **not published** | Version bumped, `docs/release-notes/v3.8.0.md`, local ZIP + CLI tgz + SHA256SUMS (outside the repo). The release workflow now creates a **draft** only. Pushing the tag and publishing need a maintainer's review. |
| Code signing (EV), Show HN / X / competitor issues, guard extension API, "ARA for agentic IDEs" | Not done (needs money, accounts or public posting) | Drafts: `part-7-release-launch-drafts.md`, `part-7-signing-runbook.md`. |
