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

## Local candidate and packaging fixes (follow-up)

An isolated Linux build from commit `e5f973fa40287316768b79a2747aad068b330e05` passed `npm ci`, typecheck, 1129 tests (9 skipped), and build, then produced a **local, unsigned test candidate**, not a published release. Its SHA-256 was `26ab3e04192c1b95d44df15f16d0f5c993c99463d93036c87439ed01f0a7d560`; archive integrity and the extracted CLI version were checked. The prior wording “no package created” describes the earlier increment, not this candidate. No Windows installation or rollback was tested.

Review found 51 unresolved relative Markdown links in that extracted candidate and no UTF-8 ZIP filename flag for Persian paths; one standard ZIP parser decoded those filenames incorrectly. The follow-up packaging workflow includes source/evidence/community documents used by links, checks relative links before and after extraction, and uses Python's `zipfile` to encode non-ASCII names with the UTF-8 flag. A focused fixture verifies a missing link fails and Persian filenames round-trip. Source files, tests, site, workflow, and dependency lockfile are included to support those references; archive size/surface is larger. The checker is heuristic and does not validate anchors, external links or document meaning. The workflow remains automatically tag-triggered; no tag or release was created here. The first candidate is stale and must not be used as a replacement release; a subsequent candidate must be built from the revised exact commit and independently verified. Existing release and all unverified safety/Windows gates remain unchanged.

A second clean local candidate from `6f26b1f264d6e703980c2c09fd4a9d0a929f9dc4` passed archive integrity and 170 heuristic relative links before and after extraction, and all eight non-ASCII plan filenames had the ZIP UTF-8 flag. SHA-256: `34c37fab274747de90f1144925c88d519e2f522c8a0c4d036fb29b752684d6ec`. It is unsigned, unpublished, not Windows-installed or release-ready. Node 20/22 Linux CI passed for that commit, but both Windows CI jobs failed the new ZIP fixture: `ZIP integrity check failed` while the writer was still open. The follow-up now closes the writer and reopens the ZIP for verification, with a fail-first test that requires read mode. This is a targeted correction; Windows CI must run successfully before concluding the failure is resolved. The later commit differs from this candidate and requires a new candidate before any release.
