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

The current bridge falls back to `allow` for an explicitly invoked `PreToolUse` on request failure/non-200/invalid response; an event seen by the gateway suppresses the model-response brake for 30 minutes. This timestamp is not a health check. See `install.ts`, `hub.ts`, `commandGuard.ts`, `server.ts`, and the phone and trust tests. These findings concern main; no clean-device or release behavior was independently certified here.

## Subsequent audit of current main

Earlier table rows reflect the historical baseline, not present source. README, trust pages and generated site now distinguish v3.7.0's IDE settings rewrite from newer main's explicit manual `jetski.cloudCodeUrl` workflow. The source dashboard's key warning is also aligned with fail-closed new writes while mentioning legacy Base64. The release remains unchanged. Chromium recheck with isolated static server covered EN/FA at 320, 768 and 1440 px, trust-page content, the sandboxed demo and an add-model click; no external requests were observed, but this is not full browser/device certification.
