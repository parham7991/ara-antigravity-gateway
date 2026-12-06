# Architecture

## Pieces

| Part | Where | Job |
|---|---|---|
| Gateway | `src/gateway/` | HTTP server on `127.0.0.1:<port>`. Serves the dashboard, answers Antigravity's model list, translates requests to OpenAI / Anthropic / Gemini / Ollama formats, and forwards everything else to Google untouched. |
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

Both JS files are compiled with `vm.Script` before packing. A syntax error aborts the install, and nothing on disk changes.

## Packing

`asarTools.packLike()` rebuilds the archive with the **same packed/unpacked layout** as the original.
Native modules and binaries stay in `app.asar.unpacked`, exactly where Electron expects them. The new archive is written as
`app.asar.ara-new`, verified, and then swapped in:

```
app.asar      -> app.asar.ara-prev
app.asar.ara-new -> app.asar
(delete .ara-prev)
```

If any rename fails, the previous archive is put back. Renames retry for a few seconds, because Windows keeps
file handles open briefly after a process exits.

## State detection

`detectState(main.js, languageServer.js)` returns:

- `pristine`: no markers. This copy is safe to use as the backup.
- `ara`: our markers.
- `foreign`: markers from other community patches, or a replaced `dist`. Such an archive is never used as a backup. The installer falls back to `app.asar.ara-orig` or `app.asar.backup` if they're clean, and otherwise asks you to reinstall Antigravity.

After an Antigravity update the live archive is pristine again, at a new version, so it becomes the new backup.
That's what `repair` (and the auto-repair startup entry) relies on.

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

Streams are buffered per call and emitted when the provider signals the end of the tool call. A stream that
closes without a finish signal is flushed, so the call still reaches the IDE. Tool results go back to the model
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

Every request is checked before routing. `Host` must be `127.0.0.1`, `localhost` or `[::1]` (any port),
and `Origin`, if present, must be local too. Anything else gets `403`. This stops a web page from using DNS
rebinding to reach your API keys through the gateway.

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

Encryption keeps keys out of plain sight in backups and screenshots. It can't protect against malware running
as your own user, and nothing local can.
