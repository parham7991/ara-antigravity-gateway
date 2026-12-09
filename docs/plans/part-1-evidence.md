# Part 1 evidence register

Review baseline: source commit `626077b95b5a6c9fbb663a09f24325cfd9edda24` plus this documentation change; release `v3.7.0` tag commit `179211ec7b4aaba9e0354b09ea17cfd7780123b9`. Evidence means source inspection or automated tests, not a clean-device certification. Dates, terms and release claims require rechecking when changed.

| Claim / decision | Evidence | Status / boundary |
|---|---|---|
| Current app installer patches runtime files; IDE changes settings | `src/installer/classic.ts`, `patches.ts`, `binaryPatch.ts`, `ide.ts`, `test/installer.e2e.test.ts`; compared tag and main | Implemented, fixture tests; no real installation performed |
| Runtime modification risks Google terms | https://antigravity.google/terms/ section 6; sections 3 and 5 for Google data | Official terms checked; not legal advice; unmodified supported interfaces do not prove native custom provider support |
| Loopback and Host/Origin checks | `src/gateway/server.ts`, `localGuard.ts`, relevant tests | Implemented; not a local malware defense or complete audit |
| Encryption can degrade to reversible encoding | `src/platform/keystore.ts` at both refs, `test/keystore.test.ts` | Code finding; remains unfixed; AES keyring is local |
| Hosted models receive context; Google traffic not always unchanged | `src/gateway/server.ts` provider and `proxyToGoogle` paths | Code indicates data paths and some response rewriting; provider retention and full Google interactions are governed by their policies and settings |
| File references read local files and fetch remote URLs | `resolveFileData` in `src/gateway/server.ts` at main and tag | Code inspection; security review needed; no live leak established |
| Hook covers defined tool events only | `src/gateway/phone/install.ts`, `hub.ts`, `commandGuard.ts` | Rule-based; not a sandbox; interception depends on setup and matching |
| Budget is optional, token-based and may allow requests through | `src/gateway/budget.ts`, `guardSettings.ts`, `test/budget.test.ts` | Default `dailyTokens: 0`, `hardStop: false`; not a provider bill cap |
| Restore has caveats | `src/installer/classic.ts`, `ide.ts` | App backup may be missing; IDE backup restore can overwrite later settings. No guarantee of recovery |
| Main UI differs from release | `git diff v3.7.0 HEAD -- src/gateway/{dashboardPage,phonePage,customizePage}.ts`; `.github/workflows/release.yml` | Release packages tag, not main; website demo simulated |
| Historical replay and compatibility numbers | `CHANGELOG.md`, earlier README | Historical reports only; replay dataset / clean-device compatibility evidence not available in repository. Removed as current marketing proof |
| Automated regression | `test/website-trust.test.ts`, `test/website-demo.test.ts`, `test/website-experience.test.ts`, suite | Automated coverage only; see final report for actual executed tests and skipped environments |

Maintenance: review both trust languages and generated Pages together when runtime, security posture, release tag, or terms change. Never add real secrets or user transcripts as evidence.

Local verification: `npm run typecheck`, `npm run build`, and `npm test` passed (825 passed, 8 skipped on this environment); Chromium component/demo checks passed at 320–1920 px and EN/FA trust-page navigation checks at 320–1920 px. These are not real-device installation tests. For the first publication attempt at `74f3d9`, CI succeeded and Website generation/build/artifact steps succeeded, but the Pages deployment step failed; its detailed log was not available without authenticated access. A subsequent publication attempt is required.

## Current-source clarification (after the historical baseline)

The table above records the original review at `626077b`, not the current state. In particular, the historical “remains unfixed” encryption row does **not** describe current main: new writes fail if encryption fails, while legacy Base64 remains readable and plaintext files may persist. The published v3.7.0 ZIP is unchanged. The historical remote-fetch row likewise does not describe the current custom-model generation paths: main rejects remote references there, not necessarily on all paths. See TRUST and the Part 4 baseline; neither change proves complete security or migration.

The current bridge falls back to `allow` for an explicitly invoked `PreToolUse` on request failure/non-200/malformed JSON/non-object JSON (but JSON null passes the object check and decision fields are not validated); an event seen by the gateway suppresses the model-response brake for 30 minutes. This timestamp is not a health check. See `install.ts`, `hub.ts`, `commandGuard.ts`, `server.ts`, and the phone and trust tests. These findings concern main; no clean-device or release behavior was independently certified here.

## Subsequent audit of current main

Earlier table rows reflect the historical baseline, not present source. README, trust pages and generated site now distinguish v3.7.0's IDE settings rewrite from newer main's explicit manual `jetski.cloudCodeUrl` workflow. The source dashboard's key warning is also aligned with fail-closed new writes while mentioning legacy Base64. The release remains unchanged. Chromium recheck with isolated static server covered EN/FA at 320, 768 and 1440 px, trust-page content, the sandboxed demo and an add-model click; no external requests were observed, but this is not full browser/device certification.

## Follow-up claim and data-path audit

Scope: source at `35fc563` plus the changes recorded with this section; immutable tag `v3.7.0` resolves to `179211ec7b4aaba9e0354b09ea17cfd7780123b9`. `package.json` says 3.7.0 in both cases, so version text alone does not establish which code ran. This is a code/document review and local fixture/browser validation, not independent certification.

| Surface / claim | Code or other evidence | Boundary |
|---|---|---|
| Installer / rollback | `src/installer/classic.ts`, `ide.ts`, `test/installer.e2e.test.ts`, `docs/QUICKSTART*.md`, Part 2 baseline | New main differs from tag; backup and interrupted multi-file operations can fail. User-reported successful install/restoration has no specific version or independent verification. |
| Local/cloud / Google | `server.ts` listens at IPv4 loopback; provider translation and Google proxy paths; `docs/TRUST*.md` | Loopback is not local inference for hosted models and does not authenticate all same-user processes. Google responses can be modified; third-party and Google policies govern their processing. |
| Credentials and files | `keystore.ts`, `test/keystore.test.ts`, `resolveFileData`, Part 4 baseline | Tag may write reversible Base64; main rejects new writes on encryption failure but reads legacy and may leave existing plaintext. On newer main, local and remote file references are rejected on selected custom generation paths; unrelated paths and Google pass-through are not comprehensively audited. |
| Hook / brake | `phone/install.ts`, `phone/hub.ts`, `commandGuard.ts`, `server.ts`; `test/phone.test.ts`, `test/hook-bridge-failures.test.ts`, `test/hook-seen-window.test.ts` | Request failure/non-200/malformed or non-object JSON falls back to allow for explicitly invoked PreToolUse; JSON null and object payloads are forwarded without decision validation. No guarantee of prompt return for an unresponsive server. A seen event suppresses proxy brake for 30 minutes, not a health check. No exhaustive safety guarantee. |
| Dashboard status | `dashboardPage.ts`, `/api/guards` `hookLive`, `test/website-product-truth.test.ts` | The API field is kept for compatibility; the UI says “Hook seen recently” and explains it is not a health check. It does not establish that every tool is covered or that the brake is enabled. Demo is synthetic. |
| Optional backup/Telegram/logs | `phone/hub.ts`, `phone/telegram.ts`, `src/platform/log.ts`, README and TRUST | Enabling selected features may copy chat files or transmit content to Telegram; diagnostics and logs may contain private data. No provider retention or exhaustive redaction guarantee is established. |
| Budgets, routing and price | `guardSettings.ts`, `budget.ts`, `test/budget.test.ts`, `docs/ENGINE-COMPATIBILITY*.md` | Token limits off by default, not authoritative billing; free-looking heuristic does not prove free pricing and does not waive per-model caps. Retries/fallback are conditional and may incur charges. |
| Historical samples and savings | `CHANGELOG.md`, `slimPrompt.ts`, `test/slimPrompt.test.ts` | The 1,476/262 samples are historical reports without reproducible datasets in the repository. 65,567 → 34,339 is a reported character count, not independently verified token savings or cost. No replacement synthetic corpus proves the historical result. |
| Website/release | `site/tools/build-pages.py`, `build-demo.cjs`, `site/demo/index.html`, `.github/workflows/release.yml` | Pages/demo show simulated current source; published ZIP comes from a tag and is not updated by changing site. No new tag, ZIP or real installation was created here. |

**Local checks for this follow-up:** `npm run build`, `npm run typecheck`, 1,093 passing tests and 9 skipped; selected Chromium checks in English and Persian at 320/768/1440 px, including demo, keyboard navigation and no-JS/reduced-motion/WebGL fallbacks; generated main/trust/demo files reproduced byte-for-byte; 82 relative links across README, TRUST, Quickstart and engine documents resolved. No external requests were observed in the Chromium smoke run. This is not a full browser, accessibility, security or clean-device certification. Firefox, WebKit, real mobile, screen-reader, live provider, Windows installer and real no-patch enterprise account are not verified by this run.
