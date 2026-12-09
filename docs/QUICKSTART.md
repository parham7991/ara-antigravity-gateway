# First steps: from download to a first reply

[فارسی](QUICKSTART.fa.md) · [Trust and limitations](TRUST.md) · [Releases](https://github.com/parham7991/ara-antigravity-gateway/releases)

**Scope:** this guide describes the released Windows `v3.7.0` desktop path as understood from the release artifact and source. The website demo and current `main` dashboard may look different. The steps have **not** been validated end to end on a clean Windows installation with a real Antigravity build and provider; compatibility and a first reply are not guaranteed. The IDE path is beta and changes settings instead of patching the desktop app.

## 1. Decide whether to proceed

The installer changes Antigravity runtime files. [Google's Antigravity terms](https://antigravity.google/terms/) prohibit modifying or bypassing the runtime and describe possible suspension of access with an appeal path. ARA is independent, not a Google product. Read the [trust page](TRUST.md) and terms before deciding.

ARA runs locally, but a hosted provider receives the prompt and relevant context; its data policy, availability and pricing apply. A local endpoint can keep model inference on your device, but does not necessarily keep other Antigravity interactions away from Google. A provider test is a real generation request and may incur charges. Budget limits are off by default and do not guarantee a billing cap.

Keys normally use AES-256-GCM, but if encryption is unavailable this release can store reversible Base64, which is not encryption. Its keyring is stored locally and is not protection against malware running as the same user. Do not share a key with anyone, put it in an issue, or enter it in the website demo. Avoid untrusted file references while their security handling is under review.

## 2. Prepare

- Windows 10 or 11, Antigravity installed, and Node.js 18.17 or newer. Check `node --version` in Command Prompt. The zip includes runtime dependencies but still needs Node.
- Pick an available provider and model ID. For a hosted provider, confirm the endpoint, key access, pricing and any usage limits directly with that provider. For a local server, it must already be running and have the chosen model available. Examples are not endorsements or compatibility guarantees.
- Save independent copies of important data and app/settings files you may need to restore. The installer attempts its own backups, but they can be missing or invalid. IDE uninstall may restore an older settings backup and overwrite later settings changes.
- Check that port 50999 is free before installation. **v3.7.0 installer risk:** on Windows, while attempting to free its selected port, it can terminate a listener named `node.exe` without proving it belongs to ARA. Do not run it on a port occupied by another service. If needed, use an unused port as shown below. The released installer also forcibly closes processes by app and language-server image name; save work first. Newer unreleased main instead requires these processes to be closed and does not force-kill them. A same-named unrelated process may conservatively block the operation; process enumeration failure also stops it. A later, unreleased main-source change avoids killing listeners by executable name and aborts when the port remains occupied; it is not in the v3.7.0 zip.

## 3. Download and install

1. Download `ara-antigravity-gateway-3.7.0-win.zip` from the [`v3.7.0` release](https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.7.0). Do not treat the old README bundled in this existing zip as an up-to-date trust disclosure; consult this guide and [trust page](TRUST.md).
2. Extract the archive and open Command Prompt in the extracted folder. Choose **one** install command: run `install.bat` for the default port, or `install.bat --port 51000` for an alternate port, **only after confirming the chosen port is unused**. Use the same port in the dashboard URL below. `--auto-repair` is optional; it reattempts patching after an app update and does not guarantee compatibility.
3. Read every step and warning. The app path attempts to close Antigravity, back up files, patch and start the app. If a step fails, stop and investigate; do not use `--force` to bypass backup checks.

Do not assume success based only on a final summary; review warnings and run `doctor.bat` for checks. `doctor` itself cannot establish every aspect of compatibility.

## 4. Add and test a model

1. With the gateway running, open `http://127.0.0.1:50999/dashboard` on the same machine, or use your chosen port. Choose **Add model / افزودن مدل**.
2. Choose the provider. Enter its exact **Model ID**, optional display name and endpoint; for hosted providers enter the provider key directly on your own dashboard. Never paste it into a GitHub issue or this conversation. For local providers follow that server's configuration; some may not require a key.
3. **Test Connection / تست اتصال** sends a small generation request to that endpoint, with the configured credentials when required. It can incur provider charges. Review the endpoint before pressing it. The current release can show connection success on a successful HTTP response even when no recognizable reply text is returned; check for an actual reply and investigate failures. Newer main instead reports an unrecognized or empty reply as a failed test, and no longer follows provider-test or model-list redirects; configure the final endpoint directly. Neither behavior change is in the ZIP.
4. Press **Save model / ذخیرهٔ مدل**. Saving only means the configuration was accepted; it does not prove the provider works or the model appears inside Antigravity. No background connection test is implied by saving.

## 5. Try the first reply

Open Antigravity, look for the enabled model in its model picker, select it if present, and send a short non-sensitive message such as `Say hello in one sentence.` If you receive an answer, check the dashboard's **Routing activity** or local logs as needed to understand which configured model handled the request. Provider responses may be wrong; verify important output.

Keep these milestones distinct: **saved configuration → provider test → model visible and selected → real answer in Antigravity**. A passing earlier step does not prove a later one. If the model is missing or no response arrives, stop and use the checks below rather than assuming success.

For detailed, version-scoped behavior, see [engine compatibility and troubleshooting](ENGINE-COMPATIBILITY.md).

## If something fails

| Symptom | Check / next step |
|---|---|
| Node not found | Install Node from the official source, open a new terminal and check `node --version`. |
| Antigravity not found / unsupported build | Confirm the desktop app and path; `doctor.bat` can provide clues. Compatibility with your app build is not guaranteed. |
| Port already occupied | Do not run the installer against an occupied port; choose a verified unused port. Do not stop unrelated processes just to proceed. |
| Backup, patch or restore warning | Stop and preserve independent backups; check the detailed output. Reinstalling Antigravity may be needed. Don't use `--purge` while backups are still needed. |
| Dashboard does not open | Confirm Antigravity/gateway is running and the correct port was chosen; run `doctor.bat`. Do not expose the dashboard to the internet. |
| 401/403 | Check provider, key permissions, endpoint and model access. Do not share the key. |
| 429 | Check provider rate limits and billing; wait or adjust within its policies. Do not bypass limits. |
| Provider test passes, but model is missing or no reply | Recheck the ID, endpoint, enabled state, app version and gateway status. A provider test does not prove Antigravity integration. |
| Need help | `doctor.bat` and `node bin/ara.js logs -n 60` can help. Paths, tokens, prompts, URLs and other sensitive data may appear: review and redact before sharing. GitHub issues are public. |

## Uninstall and verify

Save work and keep a separate backup first. Run `uninstall.bat` from the extracted folder, read **each step and warning**, and verify Antigravity afterward. A final “Original Antigravity restored” message is not proof that every restoration succeeded: the current CLI can print it even when a missing clean backup was reported, and the batch wrapper does not reliably propagate the inner exit code. If a clean backup is unavailable or restoration is uncertain, reinstalling Antigravity may be necessary. The IDE uninstall can restore an older settings backup, so preserve later changes before proceeding. Later unreleased main-source changes return a failure when the app backup is missing or mismatched, preserve backups/state on that failure and propagate the batch exit code; they are not in the v3.7.0 zip and still do not guarantee full recovery.

`uninstall.bat --purge` also removes installer backups and runtime; avoid it until restoration is verified and you no longer need those backups. Saved model data under `~/.ara` is retained; review it separately if you want to remove sensitive data. See [trust and limitations](TRUST.md) for the paths and caveats.
