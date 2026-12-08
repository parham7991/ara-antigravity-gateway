# Architecture

[فارسی: نمای معماری](ARCHITECTURE.fa.md) · [Trust and limitations](TRUST.md) · [Engine compatibility](ENGINE-COMPATIBILITY.md) · [Recovery](plans/part-4-recovery-guide.md)

This page describes current main source, not the v3.7.0 ZIP. It is an overview, not a guarantee of safety, recovery or provider compatibility.

## Pieces

| Part | Where | Job |
|---|---|---|
| Gateway | `src/gateway/` | HTTP server on `127.0.0.1:<port>`. Serves the dashboard, answers Antigravity's model list, translates requests to OpenAI / Anthropic / Gemini / Ollama formats, and forwards other traffic to Google; some non-generation responses can be modified. |
| Launcher | `src/gateway/launcher.ts` | Process entry. Avoids double starts, writes `active_port` and `gateway.pid`, runs the watchdog. |
| Installer | `src/installer/` | Finds Antigravity, backs up, patches, packs, swaps, restores. |
| Platform | `src/platform/` | Data paths, logging, key store, version. |
| CLI | `src/cli.ts` | The `ara` command. |

## What gets patched (desktop app)

1. **`dist/languageServer.js`**. Right after the argument list (anchored on `--enable_sidecars`), the
   `--api_server_url` and `--cloud_code_endpoint` values are rewritten to the gateway, and
   `--inference_api_server_url` is added. Remote/SSH code paths are left alone.
   If that anchor isn't found (a future build), `dist/lsDefaults.js` is patched instead.
2. **`dist/main.js`**. A marked block (`/* ARA-GATEWAY-BEGIN … END */`) is inserted after `"use strict"`.
   It spawns `node <runtime>/bin/ara-gateway.js` detached, with `ARA_PORT`, `ARA_PARENT_PID` and `ARA_WATCH_PROCESS`.
   Setting `ARA_GATEWAY_DISABLED=1` skips it.
3. **`resources/bin/language_server.exe`**. The hard-coded `https://daily-cloudcode-pa.googleapis.com`
   is replaced in place by `http://localhost:<port>/v1internal/xxx…`. The replacement has the same length,
   so no offsets move. The gateway strips `/v1internal/x+` before routing.

Both JS files are compiled with `vm.Script` before packing. Syntax checks are one precondition, not a transactional guarantee: other operations or backups may already have changed files if installation later fails.

## Packing

`asarTools.packLike()` rebuilds the archive with the **same packed/unpacked layout** as the original.
Native modules and binaries stay in `app.asar.unpacked`, exactly where Electron expects them. A staged archive and its unpacked directory are published by separate renames; the previous pair is retained in a unique `.ara-history-*` directory. A `.ara-operation` marker records an in-progress Classic install/uninstall. Failures or interruption can leave stages, history or a mixed state that require manual review; the pair and binary are **not** one atomic transaction. Renames retry briefly. Preserve all recovery files and follow the [recovery guide](plans/part-4-recovery-guide.md); do not blindly retry or remove a marker. See `archiveRecovery.ts`, `binaryRecovery.ts` and `operationMarker.ts`.

## State detection

`detectState(main.js, languageServer.js)` returns:

- `pristine`: no recognized markers. The installer treats this as a candidate for backup, not proof the archive is original or unmodified.
- `ara`: our markers.
- `foreign`: markers from other community patches, or a replaced `dist`. Such an archive is never used as a backup. The installer falls back to `app.asar.ara-orig` or `app.asar.backup` if they're clean, and otherwise asks you to reinstall Antigravity.

After some Antigravity updates the live archive may appear pristine at a new version and be considered for backup/repair; updates and binary compatibility are not guaranteed. Unknown binaries and interrupted operations can block repair.

## Tool calls

Antigravity declares its tools (`functionDeclarations`) in every request, and the declared parameters change
between builds (2.37 uses `Path` where 2.36 used `AbsolutePath`, and `run_command` has no `Cwd`). The schema
layer in `src/gateway/translators/utils.ts` keeps the declarations of the current request and fits every tool
call coming back from a model to them:

1. **Name.** Exact match first, then known aliases (`view_file` → `read_file`, `bash` → `run_command`...), only
   towards tools that are declared.
2. **Arguments.** The raw arguments are parsed with repair for truncated or double-encoded JSON. Keys are
   matched by exact name, case-insensitive name, then aliases. Values are coerced to the declared type
   (`"true"` → `true`, `"40"` → `40`) and enums are matched case-insensitively.
3. **Required fields.** Missing ones get a safe default (a short `toolSummary` built from the command, `WaitMsBeforeAsync: 5000`...).
4. **Unknown keys** are dropped, because Antigravity rejects calls with undeclared parameters.

The declarations are stored per request with `AsyncLocalStorage`, so two Antigravity windows on one gateway
never see each other's tools. When a request has no declarations (old builds), the legacy name tables are used.

Streams are buffered per call and emitted when the provider signals the end of the tool call. The normal OpenAI stream close path may flush a buffered call without a finish signal; in the tested timeout path incomplete buffered calls are discarded. Other clients and failure modes are not universally verified. Tool results go back to the model
paired with the id of the call they answer.

`test/fixtures/antigravity-app-tools.json` holds the real 2.37 declarations. The tests fuzz every tool with
broken arguments and check that the result is accepted by the declared schema.

## Gateway lifecycle

- Started by Antigravity's main process at launch.
- If the port already answers `/ara/health` with `service: ara-gateway`, the new process exits quietly.
- The watchdog polls every 5 s. Once the parent PID is gone, it waits a 30 s grace period and checks whether any
  `Antigravity.exe` is still running. Then it shuts down.
- `POST /ara/shutdown` with `X-ARA-Control: 1` stops it. The installer uses this before replacing files.

## Local guard

Requests are checked before routing. If `Host` is present it must be a valid loopback authority. If `Origin` is present it must be HTTP and match the Host hostname and port exactly; absent Origin is permitted. Rejected requests get `403`. These checks reduce certain browser-origin risks but are not local-process authentication, and are not a complete security guarantee. See `localGuard.ts` and its tests.

## Guards (3.7)

Order inside `handleCustomModelRequest` for a custom model (Google models never enter it):

1. `routeOnEntry`: `taskRouter.pickTaskRoute` (pin `@ara:` → `<ARA-MODEL>` → image → long context → sub-agent → think → background), then `budget.checkBudget` (alert once per day, hand over to a free model, or 429 with hard stop).
2. Sub-agent access, `slimPrompt.slimPromptBody` (never mutates the input), slim history, loop guard, language nudge on a retry.
3. `registry.translateRequest`, then `promptCache.applyCacheHints` per provider family.
4. On the way back: the language guard holds the start of a stream (`langGuard.judgeAnswer`) and retries once, the brake (`commandGuard.brakeCandidate`) replaces risky `functionCall` parts unless the user approved or the hook layer is live (`hookSeenRecently`), then tool-call repair and Windows command fixes.

The hook layer of the brake lives in `phone/hub.ts` (`onPreToolUse`), so it also covers Google models. Settings: `guardSettings.ts` (`guards.json`, cleaned and clamped on every read, cached for 1 s).

## Data

`~/.ara/gateway/` (override with `ARA_DATA_DIR`):

- `custom_models.json`: models, keys encrypted as `ara1:<iv>.<tag>.<ciphertext>` (AES-256-GCM)
- `keyring.key`: 32-byte data key, owner-only
- `unified_key.json`, `active_port`, `gateway.pid`, `logs/`

New key writes on main fail when encryption is unavailable, while old reversible Base64 values can still be read; existing plaintext can remain plaintext. The v3.7.0 release can create new Base64 fallback values. Keyring, backups and logs are sensitive; encryption does not protect against malware running as the same user. See [trust](TRUST.md).
