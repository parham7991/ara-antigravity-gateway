# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## Unreleased — v3.8.0 candidate (main source only, not published)

Changes below are not in the existing `v3.7.0` Windows ZIP. `package.json` says 3.8.0 so that a future tagged build is identifiable; that number alone does not mean a v3.8.0 release exists. Check the [releases page](https://github.com/parham7991/ara-antigravity-gateway/releases). Older entries are historical release notes and may contain claims superseded by current [trust](docs/TRUST.md) and [engine](docs/ENGINE-COMPATIBILITY.md) guidance. The 1,476-command and 262-pair datasets are not available here for independent reproduction. The 65,567 → 34,339 slim-prompt figure is characters, not measured tokens or cost. A name-based free-looking model is not proof of zero price, and its own per-model cap can still apply.

### Changed and fixed
- **Enterprise Gateway mode (experimental):** `ara start --enterprise-gateway` serves the documented Antigravity Enterprise Gateway `genai` protocol on loopback, requires the ARA unified key as a bearer token on every Gemini route (401 otherwise), never falls back to Google and does not forward the caller's key. `ara enterprise-config` writes `admin_settings.json` (no key, 0644), `gateway.env`/`gateway.cmd` (0600) and an `IMPORT-MODELS.md` guide. Verified only with the official `agy` 1.5.27 Linux CLI against a local fake provider; the Antigravity app/IDE, Windows and macOS are not verified. See [Enterprise Gateway](docs/ENTERPRISE-GATEWAY.md).
- **Keys at rest:** new Windows keyrings are DPAPI CurrentUser-protected by default (`ARA_KEYRING_PROTECTION=plain` opts out; unavailable DPAPI fails closed). New Unified API keys are stored encrypted (`ara1:`); existing plaintext values keep working. New Base64 `fallback:` values are never written (legacy values stay readable). `ara keyring status` reports storage formats without secrets; `ara keyring protect` (gateway stopped) re-encrypts legacy Base64 model credentials through the copy-verify-apply migration — creating a keyring first if none exists — then wraps a plaintext Windows keyring with DPAPI (plaintext recovery copy kept unless `--no-backup`) and encrypts a plaintext Unified key in place. Same-user malware remains out of scope. See [key protection](docs/KEY-PROTECTION.md).
- **Quota failover:** Google `RESOURCE_EXHAUSTED` / "Resource has been exhausted" bodies are now recognized as hard quota exhaustion (previously only "resource exhausted" with a space matched), so the chain switches immediately; a hard-quota failure also opens that model's breaker at once for Retry-After clamped to 30–300 s, so later requests skip it as a fallback. In-memory, per model; not quota accounting.
- Website: hero numbers now carry footnotes to a new benchmark/methodology page with downloadable synthetic results; a 90-second captioned fixture recording; version-specific warnings follow `site/release.json` (the latest published release) so they disappear when a fixed release is published.
- Add an experimental no-Google-fallback standalone option and local Gemini-shaped model discovery; it is not enterprise authentication, full protocol support, a tested Antigravity connection, or a security guarantee. Explicitly configured providers may still receive prompts.
- Answer standard `/v1|/v1beta` Gemini generation routes with the standard top-level `candidates` envelope instead of the Cloud Code `{"response":…}` wrapper, which google-genai SDK clients read as an empty reply and retry; `/v1internal` routes keep the wrapper. Verified with a real `agy` 1.5.27 binary in a loopback-only namespace against a fake local provider, not with Google or an enterprise gateway.
- Add Windows CurrentUser DPAPI protection for newly created AES keyrings (now the Windows default, see above). Fail closed if the requested protection is unavailable.
- Add an experimental source-built standalone CLI path for macOS/Linux and an npm-packaged local smoke test. It does not install or integrate Antigravity desktop; Windows-only install/uninstall/repair now reject non-Windows before target discovery. No npm package or macOS app is published by this change.
- Classic install/uninstall now require the app and language-server process names to be absent rather than force-killing by image name; process-query failure aborts. A same-named unrelated process may block. IDE restart no longer force-kills. These conservative checks cannot prevent processes restarting concurrently and do not change the existing v3.7.0 release.
- Release staging now includes files referenced by local documentation, checks selected relative links before and after extraction, and creates UTF-8 ZIP filenames; a local candidate still requires Windows installation, security, artifact and release gates before publication.
- Rejected non-origin-form HTTP request targets before and after legacy padding normalization; selected forwarding now double-checks the destination origin. This reduces a destination-confusion risk but is not local-process authentication or a complete SSRF audit.
- Disabled local and remote `fileData`/`file_data` references on selected custom/Auto generation paths and OpenAI/Anthropic translator entry points. Legitimate URI-based attachments and nested tool data with these keys are rejected; inline content is a different path. Google pass-through remains separate.
- Added hook matcher entries for the documented `write_file` and `edit_file` tool names while retaining legacy names, and stopped interpreting `edit_file.Target` (replacement input text) as a path. Synthetic tests exercise the handler, bridge and temporary-home sync; actual Antigravity App/IDE compatibility is not verified. Hook failure remains fail-open.
- Staged Unified API key creation/rotation and added failure handling that preserves selected unreadable/corrupt files; crash, ACL, same-user and noncooperating-writer limitations remain.
- Clarified the Unified API client/model limitations and that Anthropic image blocks become text placeholders; this is a disclosure, not multimodal support.
- Aligned the bootstrap and doctor Node.js minimum check with the declared stable Node 18.17 minimum; unknown/prerelease Node versions are not assumed supported. This does not prove Node 18 runtime or developer-dependency compatibility.
- Added optional manually marked first-run milestones; they start unknown, are not verified by ARA and reset on reload. The existing v3.7.0 ZIP does not include this panel.
- Updated first-run provider tests to require recognizable nonblank text, handle representative Google replies and use the configured Anthropic messages endpoint. Provider test and model-list redirects are rejected; configure the final URL directly.
- Corrected the Anthropic endpoint used for the ARA compaction judge and prevented judge redirects. Behavior is tested with synthetic fixtures, not all real providers.
- Added limited engine retry, timeout and stream handling, budget checks and compatibility guidance. Local token budgets are not billing caps; compatibility remains conditional.
- Added fail-closed credential writes, local request checks, selected remote file-reference restrictions, installer interruption markers and recovery/migration tooling. These measures are not a complete security audit or atomic multi-file recovery.
- Added contribution guidance, public-report templates and a roadmap; real newcomer PR acceptance remains unverified.
- Improved website and dashboard-preview claim wording and the command-rule simulation failure state, added no-JavaScript navigation and Persian submenu labels; browser coverage remains limited.

## [3.7.0] - 2026-12-06

### Added
- **Guards panel** on the dashboard (`/api/guards`, `~/.ara/gateway/guards.json`). Every guard is on by default, can be switched off on its own, and applies only to models you added; requests to Google's own models are passed through untouched.
- **Command brake.** `run_command` and file edits are checked against 25 built-in rules (force push, `push --delete`, `reset --hard`, `clean -f`, `rm -rf` / `Remove-Item -Recurse -Force` / `rd /s` outside build and cache folders, disk tools, shutdown, stopping services, `kubectl delete`, `helm uninstall`, `docker prune`, `DROP` / `TRUNCATE` / `DELETE` without `WHERE`, `FLUSHALL`, cloud `destroy` / `delete`, system package installs, `curl | sh`, `chmod -R 777 /`, package publishing, edits in `.ssh` / `.aws` / `.kube` / `.git` / system folders), your own rules from the dashboard and per-project rules from `.agents/ara-guard.txt` (`ask …`, `deny: … => reason`, `path: …`, `/regex/flags`).
  - Hook layer: with the hook bridge installed, PreToolUse answers `ask` (Antigravity's own Accept box, even in auto-run) or `deny` with your reason, for every model. `hooks.json` gets PreToolUse entries for `run_command`, `write_to_file`, `replace_file_content` and `multi_replace_file_content` while the brake is on.
  - Gateway layer (only when no hook was seen in the last 30 minutes): a risky tool call from a custom model is replaced, in streams and normal replies, by a short question; a "yes" in the next message («تایید», «بزن», "ok"…) lets that turn run it.
  - Replayed on 1,476 commands from real sessions: runner installs, `curl … | sudo bash`, `kubectl delete` and `git push --delete` stopped; `grep`, logs and status checks with words like "shutdown" in them left alone.
- **Language guard.** The expected language is read from the user's own words (`<USER_REQUEST>`; Antigravity's own summaries and system messages in the user role are skipped; Persian mixed with English tech words counts as Persian). An answer in the wrong script (Arabic for Persian or English, CJK, Cyrillic…) is dropped before the IDE sees it and asked again once with a language reminder, or handed to the next model. Streams hold only the first ~120 letters (24 with a tool call, at most 8 s). On 262 real question/answer pairs it flagged exactly the two real Arabic answers.
- **Slim prompt.** Skill, sub-agent and slash-command lists in Antigravity's system prompt keep every name and exact path but only the first sentence of each description; the featured-plugins block becomes one line. Real 2.38 prompt: 65,567 → 34,339 characters. User rules, user information, identity and tools are never changed; skipped when it would save under 2,000 characters.
- **Prompt cache hints.** Anthropic-format requests get `cache_control` breakpoints on system, tools and the stable history; OpenRouter only for Claude and Gemini models; OpenAI-style requests get a per-conversation `prompt_cache_key`. Cached input tokens (`cached_tokens`, `cache_read_input_tokens`, `cachedContentTokenCount`) are counted in usage.
- **Task routes** (Claude Code Router style): hard thinking (incl. «عمیق فکر کن»), long context over N tokens, sub-agents, small talk without tools, images. `@ara:model` in a message pins that turn; `<ARA-MODEL>name</ARA-MODEL>` in a custom agent's prompt pins that agent. Model names match by display name, id, upstream name or slug, ignoring case, spaces and punctuation. The picked model stays as the first fallback.
- **Daily budget**: total and per-model daily token limits, one alert per day at a chosen level (default 80%) on the dashboard and Telegram, then a chosen or any free-looking model, or a 429 with hard stop. Free models are never blocked by the total.
- Routing activity shows short notes per request (`think → …`, `@ara pin → …`, `language retry (Arabic)`, `brake: …`).
- README: Antigravity terms notice (December 1, 2026), feature overview, guards guide, request flow diagram.

### Fixed
- `findModelByName` could not match names with brackets, e.g. `@ara:gpt-oss-120b-free` for "gpt-oss-120b (free)".
- Cached tokens reported by providers were parsed but not saved with each request.
- Brake path rules written with `/` (`deny path: billing/`) now also match Windows paths with `\`.

### Tests
- 120+ new tests (820 in total), including guards end-to-end over real sockets: an Arabic answer replaced in streams and normal replies, a force push turned into a question and allowed after "yes", the slim prompt reaching the upstream, `@ara:` and sub-agent routes, the budget hand-over, cached tokens in usage and the `/api/guards` API.

## [3.6.0] - 2026-12-06

### Added
- **Sub-agent access** (default ON, dashboard switch): sub-agents get the same working tools as the main agent.
  - Antigravity gives a custom sub-agent without a `tools` list only read/search tools under the `sandbox` command policy, so it cannot run commands or write files - seen live: a `backend-k8s` agent read files and then sent the parent "please run these commands" or tried `call_mcp_tool`.
  - ARA learns the main agent's real tool names from its requests, finds sub-agent requests that lack `run_command`/`write_file`/`edit_file`, and fixes every agent file in the chat's project folders (from "Active Workspaces") and `~/.gemini/config/agents`: adds the main agent's working tools and `commandExecutionPolicy: auto` (risky commands still ask). Existing skills, body and other fields are kept, a `.ara-bak` backup is written, and agents with their own list are only completed, never cut down. Applies from the agent's next start.
  - A sub-agent that is already running gets a short note: hand complete commands to the main agent with `send_message` instead of trying tools it does not have.
  - *MCP · Skills · Agents*: a new "no working tools" check with a one-click **Give them full access**, and the project folders found are remembered (a folder you remove is never re-added).
  - Team kit: `worker` gets the main agent's working tools, `reviewer` the same without write tools, `team-lead` keeps the default set.
- **Loop guard** (default ON, dashboard switch): when the newest tool calls are the same tool with the same arguments and the same result three times in a row (timestamps ignored), the result gets a note telling the model to stop and change approach. For status polling (`manage_task`, `command_status`…) the polled tool is also hidden for that one turn. Live replay of a real chat that polled `manage_task status` every 5 s: with only a note the model kept polling (4/4); with the tool paused it moved on to real work (5/5). Normal work, progress that changes and two repeats are left alone.

## [3.5.0] - 2026-12-05

### Added
- **Phone control over Telegram** (`/dashboard/phone`, Antigravity hooks):
  - "Done" / "stopped: error" message with the chat's last answer when a chat finishes. User-cancelled chats never notify.
  - Away mode (`/away`, `/back`, or the dashboard switch): the Stop hook waits for the owner's reply and returns it to the agent as its next instruction (`decision: continue`); a "Done for now" button lets it stop; the wait time is configurable (1–240 min).
  - Optional command approval in away mode: `run_command` asks Allow / Deny with inline buttons (`auto_approve` / `deny`), a text reply denies with the note, a timeout denies, `/back` hands the decision back to the IDE.
  - Owner-only chat, pairing by `/start` while *Connect my Telegram* is on (5 minutes), `/status`, `/usage`, `/help`. The bot token is stored encrypted.
  - SOCKS5 / HTTP CONNECT proxy (with login) and a custom Bot API address for networks that block Telegram. A bot already read by another program (409) is detected and left alone.
  - One-click install into `~/.gemini/config/hooks.json` as entry `ara-tm` (other hooks untouched, `.ara-bak` backup); the bridge is kept in step with the gateway port and settings at start-up and answers safely at once when the gateway is not running (`PreToolUse` → allow, others → `{}`).
- **Chat memory**: every finished chat is backed up to `~/.ara/gateway/chats/<id>/` (`transcript.jsonl`, `chat.md`, `summary.md`), listed and downloadable on the dashboard. New chats get a short note about the last two chats of the same project through the SessionStart hook (switchable).
- **Token usage** per chat, model and day (`/api/usage`, dashboard panel, `usage.json`): provider numbers from OpenAI `usage`, Anthropic `message_start`/`message_delta` and Google `usageMetadata`, including streams; size-based estimates marked when a provider reports nothing.
- **Slim history** (default ON, dashboard switch): in chats over ~24k tokens, tool results older than the newest 8 and longer than 1,500 characters are shortened to their first 400 characters plus a note. Text, tool calls and the first message are never changed; the trimmed zone moves in steps of 4 so prompt caches stay valid; skipped when it saves under 1,000 tokens. Live test: ~43.5k → ~17.5k tokens with a correct answer.

## [3.4.1] - 2026-12-05

### Fixed
- Sub-agent names made up by the model (seen live with free models: `TypeName: "file_writer"`) were passed on, and Antigravity answered "subagent not found", losing the turn. A name that is not built in, not installed and not mentioned in the chat's system prompt or team tool descriptions now starts the general helper (`self`) with the same role and prompt. Names the chat lists are never changed.

### Checked
- Tested live against an OmniRoute server (combo and single models, streaming and not): three parallel `invoke_subagent` calls in one reply, history with a cancelled sub-agent, and six requests at once. OmniRoute queues requests over a combo's own concurrency, so the gateway's parallel limit can stay off with OmniRoute.

## [3.4.0] - 2026-12-05

### Added
- **Team work** for parallel sub-agents (`invoke_subagent`, `swarm`, `run_workflow`):
  - Team tool calls from non-Google models are fitted to Antigravity's schema: argument aliases (`agent_type`, `subagent_type`, `task`, `instructions`, `to`, `content`, `ids`…), a short `Role` from the prompt when missing, `TypeName` matched to installed agents (case, separators, unique prefix) or to `self`/`research`/`browser`, workspace words mapped to `inherit`/`branch`/`share`, swarm tasks given as objects or a JSON string turned into a list of strings, empty tasks removed, a mismatched `n` dropped, missing `action` inferred, `kill_all`/`stop all` and similar actions normalised.
  - Sub-agents stay on the chat's model: `Model` "flash"/"pro"/"flash_lite" (Google's own tiers, which skip the gateway) becomes `inherit`. Switchable on the dashboard.
  - Any optional tool argument outside its declared enum is dropped instead of failing the call.
  - Optional per-model parallel limit: requests over the limit wait in a queue (never longer than 3 minutes); retries and fallbacks of a request reuse its slot.
  - Dashboard **Team work** panel (`/api/team`): agents working now, requests, tool calls and handed-out work per agent, queued requests.
  - **Team kit** on *MCP · Skills · Agents*: `team-lead`, `worker` and `reviewer` agents plus the `parallel-team` skill, installed globally or per project without overwriting anything. Agents pin no tool list, so no tool name can make them hang.
  - Agent checks: a main agent with a fixed tool list but no `invoke_subagent` (with a one-click fix), and sub-agents that can start nested teams.

### Fixed
- Parallel streams on one model could mix their tool calls when a provider sent no chunk id or reused one id for every stream (Anthropic-format streams always shared one buffer per model). Every upstream stream now has its own key.
- Reasoning carried into the next turn was stored per model, so a parallel agent on the same model could receive another agent's reasoning. It is now stored per conversation; an assistant tool-call turn also keeps its own thought text.
- Text sent together with tool results (for example a finished sub-agent's report) was dropped for OpenAI- and Anthropic-format providers.
- A tool call without a result (a cancelled sub-agent) or a result without a call made OpenAI- and Anthropic-format providers reject the whole request. Missing results get a placeholder and stray results become plain text.

### Tests
- 32 new tests (655 in total), including three sub-agents streaming interleaved over real sockets with one shared chunk id, a lead launching three parallel `invoke_subagent` calls, a cancelled sub-agent and the parallel limit.

## [3.3.0] - 2026-12-05

### Added
- **MCP · Skills · Agents** page in the dashboard (`/dashboard/customize`, English and Persian). Built from the problems Antigravity users report most: a hidden MCP menu, a config path that moved, `npx` failing on Windows, servers starting in the Antigravity program folder, empty `mcp_config.json` files, VS Code/Claude formats, SSE-only servers, skills that never load and subagents that hang on a wrong tool name.
- MCP servers:
  - Paste a config from any client (`mcpServers`, VS Code `servers`/`mcp.servers`, Zed `context_servers`, a single server object), a command line (also multi-line and with `KEY=value` prefixes), a URL, or `claude|gemini|codex mcp add …` with its options. Comments and trailing commas are accepted.
  - Converted for Antigravity: `url`/`httpUrl` → `serverUrl`, VS Code-only fields dropped, `.cmd` shims such as `npx` run through `cmd /c` on Windows, old SSE servers bridged through `mcp-remote` (headers kept), and project servers get `cwd` set to the project.
  - 10 ready-made servers: Context7, Playwright, Chrome DevTools, GitHub, Filesystem, Memory, Sequential Thinking, Fetch, Brave Search and Firecrawl.
  - Checks with one-click fixes: empty file, invalid JSON (never overwritten), VS Code format, servers left in the old `~/.gemini/antigravity` file, `.cmd` shims, programs not installed (with install hints), relative paths, `${input:…}` placeholders, empty keys, SSE transport.
  - **Test** starts a stdio server or calls a remote one (Streamable HTTP, SSE replies, session id), runs `initialize` and `tools/list` (all pages) and shows the tools or the error with the server's own output.
  - Edit as JSON, rename, turn off/on, delete. Secrets are masked in the list.
- Skills:
  - Lists global, project and legacy skill folders (`.agent/skills`, `_agents/skills`, `~/.gemini/antigravity/skills`).
  - Install a skill folder from a GitHub link; a link to a repo with many skills offers a choice.
  - Write a new skill in a form.
  - Checks and fixes: `SKILL.md` one folder too deep, several skills packed in one folder, wrong file name case, missing or unclosed frontmatter, missing description, invalid names, name/folder mismatch, bodies over 500 lines, duplicates, legacy folders. Skills with scripts are marked.
- Custom agents and subagents:
  - Create and edit agents in a form: model tier, command policy, main agent/subagent roles, tools as checkboxes, MCP tools, skills, system prompt. Settings the form does not show are kept.
  - Checks and fixes: unknown tool names with "did you mean" (`run_comand → run_command`), model tiers that do not exist, agents saved outside `.agents/agents`, invalid names, both roles off, missing skills, unknown keys.
- Project folders are remembered, so project-level `.agents` settings can be managed next to the global ones.

### Security
- The new write routes require an `X-ARA-Control` header (no cross-site requests), accept only Antigravity's own config locations, write atomically with a `.ara-bak` backup and move deleted skills and agents to `~/.ara/gateway/trash`.

### Tests
- 28 new tests (623 in total), including a real stdio MCP server, a mocked GitHub install and the dashboard routes.

## [3.2.0] - 2026-12-05

### Added
- Everyday commands are fixed for Windows PowerShell 5.1 before they run. In real sessions most failed commands that were not ssh came from a handful of Linux habits:
  - `python -c "…"` (and `python3`, `py`, `node -e`) with quotes, `$` or several lines: PowerShell stripped the inner quotes and Python failed with `SyntaxError`. The script now runs from a temp file written byte for byte; pipes into it (`curl … | python -c …`) and the exit code are kept, and the file is removed afterwards.
  - `a && b`, `a || b`: "not a valid statement separator". They become PowerShell statements that track success, with the same left-to-right meaning and exit code.
  - `curl` (an alias of Invoke-WebRequest in PowerShell 5.1) becomes `curl.exe`.
  - `ls -la`, `rm -rf`, `mkdir -p`, `cp -r` and `export NAME=value` get their PowerShell forms. `rm -rf` of a missing path counts as success, as on Linux; `rm` on `/` or `*` is never rewritten.
  - `> /dev/null`, `2>/dev/null` and `&>/dev/null` become `$null`.
  - `| head -n N`, `| tail -n N`, `| grep`, `| wc -l`, `head -n N file`, `tail -n N file` and `which` use cmdlets when those programs are not on PATH.
  Anything unusual (background `&`, a trailing `# comment`, PowerShell code written on purpose) is left as written. The model sees its own command in the chat history, also after a gateway restart. `ARA_SHELL_FIX=0` turns this off; `ARA_SHELL_FIX=1` turns it on outside Windows.
- Provider presets for Groq, NVIDIA NIM, Cerebras, DeepSeek, Mistral, xAI, Together AI, Fireworks and LM Studio.
- *Load model list* in the Add model panel: asks the provider (OpenAI-compatible, Anthropic or Gemini) which models the key can use, marks free models, and fills the Model ID field as you type or click.
- *Find local models*: finds Ollama, LM Studio, llama.cpp/LocalAI, vLLM, Jan, KoboldCpp, text-generation-webui and LiteLLM on their default ports and lists their models; one click fills provider, endpoint and model.

### Compatibility
- Verified with Antigravity 2.38.0: the app patch and the language server patch both apply.

### Tests
- 33 new tests. 186 non-ssh commands from real sessions were replayed: 23 of the 27 that failed are now fixed (the other 4 called programs that are not installed or a wrong path), and every rewritten line passes the PowerShell parser. The tests also run the rewritten lines and check output and exit codes: in Windows PowerShell 5.1 on the Windows CI runners, and in `pwsh` elsewhere when it is installed.

## [3.1.7] - 2026-12-03

### Fixed
- ssh lines with several steps on Windows. A line such as `ssh host "journalctl -f" &` + `sleep 3` + `ssh host "…"`, or `scp file host:/tmp/ && ssh host "…"`, still failed in PowerShell 5.1 with `The ampersand (&) character is not allowed` or `The token '&&' is not a valid statement separator`. Steps that go to the same server are now joined into one script that runs there, keeping `&`, `&&`, `||` and `sleep`. Steps that run on different machines, or start with a local `scp`, become separate PowerShell statements, and `&&`/`||` are turned into exit-code checks. Windows paths in `scp` and in `ssh -i` stay as written.
- A job sent to the background inside such a line (for example `journalctl -f &`) is stopped when the last step finishes, so the command does not hang.
- Steps with their own `;` or `&` keep their grouping when they are joined.

### Tests
- 9 new tests. 650 ssh commands from real sessions were replayed: 145 of the 151 that failed with a PowerShell parse error are now fixed, and every generated remote script passes `bash -n`. Background-job cleanup was checked against a Linux server.

## [3.1.6] - 2026-12-02

### Fixed
- ssh commands on Windows. Models write remote commands with POSIX quoting (`\"` escapes, nested `ssh` hops, heredocs, `&` inside URLs, `$` variables meant for the server). Windows PowerShell 5.1 treats none of that as intended: backslash is not an escape, embedded quotes are stripped when arguments reach `ssh.exe`, and `&`/`$` are parsed locally. About half of such commands failed with `unexpected EOF`, `The ampersand (&) character is not allowed`, `At line:1 char:` or files written without their quotes, and the agent kept retrying variations. The gateway now reads the command with POSIX rules, takes the remote part and sends it base64-encoded inside a quote-free argument, so the server runs exactly what the model wrote. Inner quotes the model forgot to escape are read the way it meant them. Simple commands are left as they are.
- The chat history shows the model its own command, not the encoded form, so it does not start writing base64 itself. This also works after a gateway restart.

### Added
- `ARA_SSH_FIX=0` turns the ssh fix off; `ARA_SSH_FIX=1` turns it on outside Windows.

### Tests
- 18 new tests. 456 ssh commands from real sessions were replayed: every rewritten remote script passes `bash -n`, and the encoded form was run end to end against a Linux server.

## [3.1.5] - 2026-12-02

### Documentation
- README (English and Persian) describes the tool-call checking, streaming fixes, faster connections, instant model switch on rate limits and the clearer logs. Tested with Antigravity 2.37.0 and 2.36.0.
- New "Updating" section: install a new release over the old one; models, keys and open chats are kept.
- Troubleshooting covers an agent stuck on "Working" and slow replies.
- `docs/ARCHITECTURE.md` explains how tool calls are fitted to the tools Antigravity declares.

## [3.1.4] - 2026-12-02

### Fixed
- Every tool argument is now checked against the parameters Antigravity declares: names, types, enums, required fields and limits. Unknown keys are dropped, missing required fields (`toolSummary`, `WaitMsBeforeAsync`) get safe defaults, numbers and booleans sent as text are converted, and `Append` together with `Overwrite` no longer produces a conflicting `write_file` call.
- Tool calls are no longer lost when a provider ends the stream without a `finish_reason`; buffered calls are flushed when the stream closes.
- Anthropic-style providers (DeepSeek, Kimi, Z.ai, Fireworks...): streamed tool arguments (`input_json_delta`) are now read correctly, and every event of a message is matched to the same stream.
- OpenAI-style streams that repeat the function name in every chunk no longer produce names like `write_filewrite_file`.
- Tools without parameters (`list_plugin_accounts`) are no longer dropped.
- Tool results are sent back to the model with the id of the call they answer, so models that run several tools at once do not mix up the results.
- Shell commands are no longer rewritten into tools the current Antigravity build does not offer.
- Two Antigravity windows using the gateway at the same time no longer share one tool list.
- Google AI Studio: the dashboard preset URL (`.../v1beta`) built a broken endpoint (`v1betamodels/...`), streaming did not request SSE (`alt=sse`), and the request carried fields AI Studio rejects (`stream`, `session_id`).

### Tests
- The 23 tool schemas of Antigravity 2.37 are kept as a fixture; every tool is checked against six kinds of broken arguments, and 268 real tool calls from production logs replay as valid calls.

## [3.1.3] - 2026-12-02

### Fixed
- Agent stuck on "Working" with newer Antigravity builds. The new app names the file argument `Path` (`write_file`, `read_file`, `edit_file`), but the gateway renamed it to the old `AbsolutePath`. Antigravity rejected every file write with "invalid arguments", and the model kept retrying the same write forever. Tool arguments now follow the schema Antigravity declares in each request; the old name tables are only used when no schema is known.
- Shell commands (`ls`, `cat`, `grep`, `echo > file`) are only turned into native tools that the current Antigravity build actually offers. `cat` maps to `read_file` when `view_file` no longer exists.
- File content is never mistaken for the file path when the model uses unusual argument names.
- The "answered via upstream model" log line no longer shows `keepalive`.

## [3.1.2] - 2026-12-01

### Changed
- A rate-limited model (429) no longer freezes the agent. When the provider answers "retry after 300 s", the gateway used to wait the full five minutes before trying again. Now it switches to the next model in the chain at once, and when there is no other model it returns the error right away so you can retry or pick another model.
- Same-model retries never wait longer than 8 seconds.
- The log now shows which upstream model really answered each request, with time to first token and total time, for example `kilocode answered via upstream model "nvidia/nemotron-3-ultra-550b-a55b:free" (first token 2400 ms, total 18000 ms)`. Useful with combos and auto routers, where the name you pick is not the model that replies.

## [3.1.1] - 2026-12-01

### Changed
- Faster replies from custom models. Upstream connections are now kept alive and reused, so after the first message each turn skips the DNS and TLS handshake (about 0.5 s per request on distant providers, more on slow links).
- Transient upstream errors (5xx, dropped connections) are retried after 0.3 s instead of 1-2 s.
- A pooled connection the provider closed in the meantime is redialed silently instead of counting as a failure.

## [3.1.0] - 2026-12-01

### Added
- New dashboard. Live stats (models, requests, success rate, average latency with a mini chart), uptime and memory in the header, provider picker with one click, health dot per model, enable/disable switch on every card, and an add-model drawer.
- Persian UI with full right-to-left layout. Switch between EN and FA in the header; the choice is remembered.
- Keyboard shortcuts: `N` adds a model, `/` focuses search, and `Esc` closes the drawer.

### Changed
- The dashboard no longer loads Google Fonts or anything else from the internet, so it opens instantly offline and on restricted networks.
- Fixed a leftover favicon from the old project.

## [3.0.0] - 2026-12-01

First release under the ARA name. Version 3 because it continues the 2.x line
of the project it grew out of (see NOTICE).

### Added
- `ara` command line tool: `install`, `uninstall`, `repair`, `doctor`, `start`, `stop`, `status`, `dashboard`, `logs`.
- One-click `install.bat`, `uninstall.bat`, `doctor.bat`, `dashboard.bat`.
- Injection installer for the Antigravity desktop app. Only two files inside `app.asar` are touched; the rest of the app stays original, so new Antigravity UI builds keep working.
- Original files are backed up once (`*.ara-orig`) and restored on uninstall. Archive swaps are atomic with rollback.
- Auto-repair: optionally re-applies the patch at logon after Antigravity updates itself.
- `ara doctor` checks Node, the Antigravity version, patch state, backups, the gateway, the port, models and Google connectivity, and tells you what to do next.
- Gateway runtime is copied to `%LOCALAPPDATA%\ARA\gateway`, so you can delete or move the downloaded folder.
- First-run bootstrap picks the fastest npm registry automatically (npmjs plus several mirrors). Override with `ARA_NPM_REGISTRY`.
- Local request guard: the gateway refuses requests whose `Host` or `Origin` is not local. This blocks DNS rebinding and drive-by requests from web pages.
- `/ara/health` endpoint and a control-only `/ara/shutdown` endpoint.
- Gateway watchdog: it stops by itself when Antigravity closes. A second launch detects the running instance and exits.
- Antigravity IDE (2.5+) support (beta) through `jetski.cloudCodeUrl`.
- Log file with rotation at `~/.ara/gateway/logs/gateway.log`.
- Installer end-to-end tests that use real asar archives.

### Changed
- No more Electron app. The gateway is a plain Node.js process, about 50 MB of RAM.
- API keys are encrypted with AES-256-GCM and a per-user key file instead of Electron `safeStorage`. Older `fallback:` keys are still read.
- Data moved to `~/.ara/gateway`. Models from `~/.gemini/antigravity` are migrated automatically on first start.
- The binary patch of `language_server.exe` keeps the original URL length and works for any port.
- Dashboard restyled.

### Removed
- The Electron tray app, auto-updater, and the full replacement of Antigravity's `dist` folder. That replacement caused the black screen (`a.getState is not a function`) on Antigravity 2.36.

[3.6.0]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.6.0
[3.5.0]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.5.0
[3.4.1]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.4.1
[3.4.0]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.4.0
[3.3.0]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.3.0
[3.2.0]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.2.0
[3.1.0]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.1.0
[3.0.0]: https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.0.0
