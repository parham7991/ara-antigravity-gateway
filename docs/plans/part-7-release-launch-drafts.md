# Part 7 — unpublished release and launch drafts

**DRAFT ONLY — no release, tag, package, post, message or recording created.** Current main is not the published v3.7.0 ZIP. No date, version, user count, compatibility guarantee or approval is implied.

## Gate register

| Gate | Current evidence and remaining work |
|---|---|
| Source and version | Pin exact candidate commit and version, correlate all checks. Existing CI is not proof of Windows install. |
| Packaging | The proposed workflow now includes `docs` and synthetic `evidence`, but no candidate archive or installed relative links have been inspected. Existing ZIP does not contain main fixes. |
| Integrity | The proposed workflow computes and checks SHA-256 before upload. No candidate archive or post-upload bytes have been verified; checksums are not signatures. |
| Security and recovery | See part-4 baseline and recovery guide. Plaintext Unified key and hook fail-open remain important disclosures. Clean Windows upgrade/uninstall/rollback remain unverified. |
| Code signing | Do not assume EV is required or that signing prevents all warnings. Compare current provider policies, reputation, cost and private-key protection with trusted up-to-date sources before decision; no certificate purchased. |
| Final authority | Release and communication are separate decisions; require applicable authorization and an identified responsible operator. |

## Draft release note

ARA is an independent, local gateway project and is not an official Google product. A future build from the reviewed source would include clearer bilingual trust information, onboarding guidance, scoped engine tests and key-handling improvements. It does not make every provider or Antigravity version compatible. The Unified key remains plaintext; the hook can fail open if its bridge fails. See TRUST and compatibility documentation for details. These changes are not in the existing v3.7.0 ZIP. This draft is not a release announcement.

## Video storyboards (unrecorded)

**90 seconds:** 0–15s explain independent project and source/release distinction; 15–40s show local dashboard with synthetic inputs; 40–65s demonstrate a simulated tool-policy example and say it is not a security guarantee; 65–80s show trust limitations, plaintext and fail-open; 80–90s link docs and explicitly state verified version. No real keys, chats or user environment.

**Long version:** provide system and artifact identity, prerequisites, clean VM walkthrough, synthetic configuration, bounded test output, security/privacy, recovery and uninstall, known incompatibilities, and sources. Do not present a mock as a real provider or user installation. Record only after real reproduction and review.

## Channel drafts — not submitted

- **HN:** “ARA Gateway: an independent local gateway for experimenting with provider routing. Source and existing ZIP differ; please read the trust and compatibility notes. Feedback on reproducible examples is welcome.”
- **Reddit/community:** “We are documenting a local gateway and would value scoped, opt-in feedback. No logs, keys or personal conversations please; limitations are in the trust docs.” Check subreddit rules first.
- **X:** “ARA Gateway is an independent project. Read the trust notes and version-specific compatibility before trying it. Source changes are not yet in the existing ZIP.”
- **فارسی:** «ARA یک پروژهٔ مستقل است؛ تغییرات سورس با ZIP فعلی یکسان نیستند. پیش از استفاده محدودیت‌های اعتماد و سازگاری را بخوانید و کلید یا لاگ خصوصی منتشر نکنید.»

## Measurement and sustainability

If a release is authorized, record a dated baseline and data source for GitHub stars, release-download counters and site views, with known bot/double-count and privacy limitations. Opt-in interviews need informed consent, purpose, retention/deletion and redaction, not default collection. Support, consulting and hosted options need scope, staffing, pricing, isolation, data retention and incident-response review before offers or SLAs. Goals are targets, not measured results.

## Workflow increment, not a release

The tag-triggered workflow now checks tag against package version, includes `docs` and `evidence`, and generates and verifies `SHA256SUMS` for the ZIP before listing both for upload. A fail-first static test checks selected workflow text; it does not execute GitHub Actions, build a ZIP, validate the upload or prove an installation. The workflow still automatically publishes when a matching `v*` tag is pushed: do not push a tag until the separate gate and authorization are satisfied. The published v3.7.0 artifact is unchanged.
