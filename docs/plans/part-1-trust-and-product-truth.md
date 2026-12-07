# Part 1 — Product truth and trust

Status: **in progress**. This is the first part in the user-facing roadmap: «اعتماد و حقیقت محصول». It corresponds to Part 0 in the earlier detailed roadmap; the later first-run, engine, security and design parts are separate.

## Outcome

Make it possible for someone landing on the README or the website to understand what ARA actually does, what it changes, where data goes, what is and is not protected, how the source preview relates to a release, and which claims are tested versus merely intended. Good communication must not be confused with a fix to the implementation.

## Boundaries

- Documentation, website content, evidence, and automated truth/regression checks only. Do not change runtime/installer code or user devices as part of this slice. No real credentials, customer conversations, production servers or accounts.
- Work against the current `main` and the immutable release tag `v3.7.0`; identify differences rather than treating a package version string as proof that main and the release are identical.
- No unsubstantiated universals, feature guarantees, fake metrics, staged testimonials, or claim of compliance with terms. Do not claim that a cloud provider keeps prompts local.
- Keep the full safety disclosure and the selected ARA and product identities; English and Persian must carry the same substantive meaning. Do not touch the main site's support-ticket system.
- Public claims about security must distinguish a finding in code, verified artifact behavior and unverified deployment; no instruction to expose or paste a real secret.

## P1.1 — Evidence baseline

1. Confirm clean working tree and release tag hash; compare source paths between `v3.7.0` and `main`, especially installer, gateway, credentials and dashboard.
2. Read actual code and tests for provider routing, local listening/auth, key storage and encryption fallback, guard and hook modes, budget/fallback, update and restore, and release packaging.
3. Check the official Antigravity terms directly. Identify compatibility notices and claims which assert effects beyond tested evidence. Record any source ambiguity explicitly, rather than guess.
4. Build a concise, maintainable EN/FA trust page with a claims/evidence matrix: scope, local/cloud data, keys, tools/hooks, limitations, release vs main, installation risk, and uninstall/backup boundaries.

**Gate:** Every high-impact statement links to a file/test or official source; main, release and simulated demo are not conflated. Do not claim runtime behavior was tested live when only code/tests were inspected.

## P1.2 — Correct public entry points

1. Compare `README.md`, `README.fa.md`, `site/tools/build-pages.py` and generated pages against the matrix. Fix known misleading absolutes: any model/API, unsafe/guaranteed behavior, zero-cost claims, guaranteed restoration, unsupported versions, automatic update, local/privacy, or permanent security claims.
2. Clearly link the trust page from README and website, disclose runtime modification before install, and state what the demo does and does not do.
3. Update any statistics only where a reproducible checked source exists; remove or qualify otherwise. Do not add unverifiable customer counts.
4. Ensure source-preview vs installed release distinction is visible near the demo and package link. Keep the existing product/parent brand.

**Gate:** English and Persian have equivalent disclosures; quick access to the terms and trust page; no statement guarantees risk-free operation, free providers, untested compatibility or release UI parity.

## P1.3 — Safeguards for maintainers

1. Add focused checks for English/Persian trust links and risk language, release/preview disclosure, no fabricated universals and preservation of the external offline demo sandbox.
2. Test site generator determinism, typecheck and project test suite, UI layout/keyboard/RTL at narrow and wide widths, website demo behavior and no real network requests. Check live published website and GitHub workflows.
3. Avoid tests that require the presence of a vulnerability forever. If a later security change removes the fallback, the disclosure test must be updated alongside the fixed runtime.

**Gate:** relevant tests pass; real-browser results are recorded by browser/viewport; skipped Windows devices, external providers and real installer scenarios are explicit.

## P1.4 — Handoff and next gates

1. Explain implemented vs researched vs untested; link the trust pages, plan and latest release without claiming a new binary is shipped.
2. Report any uncovered higher-priority security risk to the user and keep remediation in the planned security part; provide no false guarantee of 100% safety.
3. Confirm SHA and non-force push, wait for CI/Website success, and validate live website after deploy. If publishing fails, report the failure rather than claim success.

## Acceptance checklist

- [ ] Evidence matrix reviewed against release tag and main.
- [ ] Runtime and terms risk, cloud data and credential fallback are stated accurately.
- [ ] No screenshot of simulated UI is presented as released software.
- [ ] EN/FA README and website point to a maintained trust reference.
- [ ] Regressive safety tests and browser checks pass; any limits explicitly documented.
- [ ] Public changes committed and checked online; no new installer or device changes.

## Rollback

Revert the Part 1 documentation/site commit and redeploy Pages. Runtime, installer, existing user configurations and release tags remain unchanged by this part.
