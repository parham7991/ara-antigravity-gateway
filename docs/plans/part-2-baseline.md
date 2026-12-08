# Part 2 — first-run evidence baseline

Source baseline: `main` at `748ffb4ca1487b67f441b6b8315f6685cef3ad31`; release tag `v3.7.0` resolves to `179211ec7b4aaba9e0354b09ea17cfd7780123b9`. The public release API identifies `ara-antigravity-gateway-3.7.0-win.zip` (519,547 bytes), SHA-256 `2461910038bcd24733d45ae9d424f1a2fd89cf12608465a02158cd446c1389bf`; downloaded to a temporary sandbox path, its SHA-256 matched the API's digest. Digest comparison is not a signature or a guarantee of trust. Archive listing was inspected without running it. The zip contains old README files; those cannot be updated in the existing zip without replacing/releasing an artifact. Current documentation and main UI are not part of that zip.

| Step | Evidence | Boundary / finding |
|---|---|---|
| Choose release | release workflow and tag, GitHub release metadata | Prebuilt zip contains dist and dependencies; Node is still checked by `install.bat`. No new release was made. |
| Decide / backup | `src/installer/classic.ts`, `ide.ts`, Google terms linked from trust page | App modifies runtime, IDE edits settings. Independent backups are important. No legal compliance guarantee. |
| Install | `install.bat`, `src/cli.ts`, installer code and `test/installer.e2e.test.ts` | Fixture test operates on a fabricated app and asar; it is not a real Antigravity run. Installer can close app and language server. |
| Occupied port | `src/installer/system.ts` `freePort`, installer | On Windows the existing implementation can terminate a listener named `node.exe` when freeing the chosen port, without proving it is ARA. Avoid an occupied port; this is a code-review finding requiring later safety remediation, not tested against a real user process. |
| Add and test | `src/gateway/dashboardPage.ts` at tag and main; `src/gateway/dashboard.ts` `testModelConnection` | Test sends a real generation request with a small prompt; hosted service may charge. HTTP success is treated as connected even if the response has no recognized text. This does not prove a real reply, model picker integration, streaming or tools. |
| Save | dashboard form and `/api/models` handler | Saving configuration is not successful connection, nor model selection or first reply. Key fallback remains reversible if encryption fails. |
| First Antigravity reply | actual app/provider not available in this sandbox | Not tested. Presence of a model in a simulated interface does not establish picker compatibility or real generation. |
| Uninstall | `src/installer/classic.ts`, `ide.ts`, `src/cli.ts`, `uninstall.bat` | Restore can warn if backup is absent, yet CLI prints a generic restored message afterward. Batch wrapper does not reliably propagate the inner result. Inspect individual steps and verify; do not rely on the final message. IDE backup may overwrite later settings. |

Google/provider access, pricing, real Windows installation, version compatibility and a real first answer remain unverified. No user PC, real credential or provider was used in this review.

## Follow-up implementation on main (not released)

Following the request to continue Part 2, the installer source no longer kills a process solely because its image is `node.exe`; it probes loopback and may request graceful shutdown from a service that reports the ARA health identity. That self-reported identity is not authentication against hostile local software, and the bind check has a race; occupied/unknown ports abort before deployment. In classic uninstall, a missing, unreadable, foreign, mismatched-version or unverifiable restore aborts without clearing state or purging backups; the known language-server URL is reversed in place rather than replacing a possibly stale full binary. State/backup preservation is not a guarantee of complete rollback after a partial I/O failure. The CLI no longer prints unconditional restoration success, and `uninstall.bat` propagates the inner status. The IDE's old-settings restoration caveat remains.

Automated coverage includes a real unrelated Node child listener and a cooperative mock gateway (loopback only); occupied-port preflight for classic/IDE; synthetic asar install, repair, uninstall and missing/mismatched/unknown cases; and a Windows-only batch exit-code fixture. A synthetic provider test exercises model save, provider test and an IDE-shaped generation through the real gateway over loopback. These fixtures are not a real Windows/Antigravity/provider end-to-end run. The released v3.7.0 zip is unchanged and retains its earlier behavior.

## User-reported acceptance

The user subsequently reported having personally tested successful installation, model display in Antigravity, a real provider response, and uninstall/restoration. This is user-reported evidence, not an independently observed run; the version/artifact and environment were not specified. It must not be interpreted as proof that the newer main-only installer fixes were exercised. Part 2 is accepted on this basis; publishing a new installer remains a separate, unauthorized action. The v3.7.0 release findings above remain applicable to that old artifact.

## Subsequent first-run review on newer main

A targeted review reproduced three problems: Anthropic's connection-test endpoint was mistakenly given an OpenAI suffix; Google text replies were not recognized; and HTTP 200 with empty/invalid text was reported as success. Newer main fixes the endpoint, recognizes selected Google/Anthropic/OpenAI text shapes, and marks missing recognizable text as a failed/inconclusive test. Non-text-only outputs and unrecognized dialects may be valid upstream but cannot establish the requested text reply. Real loopback synthetic providers and mocked responses tested these cases. A successful provider test still does not verify native picker or user response.

Credential-bearing provider tests and model-list requests now reject redirects rather than forward to a second URL; selected cross-port 307 tests use real loopback sockets and synthetic credentials. Set the final provider endpoint directly. The existing ZIP does not include these changes.

## Follow-up: manually marked first-run milestones

On source after `1f58bed`, the first-run dashboard retains the existing explanatory guide and adds an optional EN/FA progress panel. Seven independent controls start as unknown: independent backup, install, provider test, saved model configuration, picker visibility, first reply and optional restoration. They are manually marked only; ARA does not validate them, trigger operations or requests, or persist the selection. Reload resets them. A reported check is not evidence of a working installation. The website demo uses the same panel with its simulated backend and no provider credential entry; this source UI is not present in the published ZIP.

The bilingual release guide now says to choose exactly one install command for the selected free port, rather than appearing to instruct a user to run the default installer first and then run another installer for an alternate port. Prior warnings, the distinction between release and main, and recovery instructions remain. No installer or user files were run or changed in this follow-up.

Regression evidence: the new progress assertion was added before implementation and failed for the missing panel, then passed; 78 focused tests covering first run, port safety/preflight, installer fixture and synthetic gateway passed. The local Chromium script exercised keyboard opening and selecting a status, default unknown, independence of other milestones, EN/FA, 320/768/1440 px, and the sandboxed demo; blocked external requests: 0. This is not a screen-reader, Firefox/WebKit, real-device, real Windows install, or real Antigravity/provider test.
