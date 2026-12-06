<p align="center">
  <img src="assets/logo.svg" width="96" alt="ARA" />
</p>

<h1 align="center">ARA Antigravity Gateway</h1>

<p align="center">
  Use any model in Google Antigravity: OpenAI, Claude, DeepSeek, OpenRouter, Ollama, or anything OpenAI-compatible.<br/>
  A small local gateway with a smart router, automatic failover, and a web dashboard.
</p>

<p align="center">
  <a href="https://github.com/parham7991/ara-antigravity-gateway/actions/workflows/ci.yml"><img src="https://github.com/parham7991/ara-antigravity-gateway/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Antigravity-2.36%20%7C%202.37%20%7C%202.38-14b8a6" alt="Antigravity 2.36 | 2.37 | 2.38">
  <a href="https://github.com/parham7991/ara-antigravity-gateway/releases/latest"><img src="https://img.shields.io/github/v/release/parham7991/ara-antigravity-gateway?color=0e7490" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D18-0e7490" alt="Node 18+">
  <img src="https://img.shields.io/badge/license-Apache--2.0-555" alt="License">
</p>

<p align="center">
  <b>English</b> · <a href="README.fa.md">فارسی</a>
</p>

---

## Why

Antigravity only talks to Google's models. ARA puts a gateway on `127.0.0.1` between Antigravity and the internet. Your own models show up in the model picker next to Gemini. Google traffic still goes to Google, untouched.

Unlike older mods, ARA **does not replace Antigravity's code**. It changes two small spots inside `app.asar` and one URL in `language_server.exe`, and keeps the original files for a clean uninstall. That's why it keeps working when the Antigravity UI changes, and why there's no black screen.

<p align="center">
  <img src="assets/dashboard.png" alt="ARA Gateway dashboard" width="900" />
</p>

## Features

- **Bring your own models.** One-click presets for OpenAI, Anthropic, Google AI Studio, OpenRouter, Groq, NVIDIA NIM, Cerebras, DeepSeek, Mistral, xAI, Together, Fireworks, Ollama and LM Studio, plus any OpenAI-compatible endpoint (Kimi, Z.ai, llama.cpp, vLLM, self-hosted routers...).
- **No more typing model IDs.** *Load model list* asks the provider which models your key can use and marks the free ones; type to search, click to fill. *Find local models* finds Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp, text-generation-webui and LiteLLM running on your PC and lists their models.
- **Tool calls that just work.** Antigravity sends the exact parameters of every tool with each request. ARA checks each tool call from your model against them: wrong or old parameter names are mapped, types are converted, missing required fields get safe defaults and unknown keys are dropped. The agent edits files and runs commands with models that were never trained on Antigravity, and no longer loops on "invalid arguments". Verified against all 23 tools of Antigravity 2.37 and hundreds of real tool calls.
- **ssh commands that run on Windows.** Models write remote commands with Linux quoting: `\"` escapes, nested `ssh` hops, heredocs, `&` in URLs. Windows PowerShell breaks all of these. ARA reads the command the way the model meant it and sends the remote part base64-encoded, so it reaches the server byte for byte. Lines with several steps (`&`, `&&`, `||`, `scp … && ssh …`) work too. The model still sees its own command in the chat history. Turn it off with `ARA_SSH_FIX=0`.
- **Everyday commands that run on Windows.** Models write Linux habits that PowerShell 5.1 rejects. ARA fixes them before they run: `python -c "…"` with quotes runs from a temp file (no more `SyntaxError`), `&&` and `||` keep their meaning and exit codes, `curl` becomes `curl.exe`, `ls -la`, `rm -rf`, `mkdir -p`, `cp -r` and `export` get their PowerShell forms, `> /dev/null` becomes `$null`, and `| head`, `| tail`, `| grep`, `| wc -l` use cmdlets when those tools are not installed. Replaying real sessions, 23 of 27 failed commands now run (the rest called programs that are not installed). Anything unusual is left as written, and the model still sees its own command. Turn it off with `ARA_SHELL_FIX=0`.
- **Streaming done right.** Tool calls survive streams that end without a finish signal, providers that repeat the tool name in every chunk, Anthropic-style `input_json_delta` events, and parallel tool calls (each result goes back with the id of its call).
- **Team work: one chat, several sub-agents in parallel.** Ask a chat to split a job between sub-agents (Antigravity's `invoke_subagent`, `swarm`, `run_workflow`) and every agent keeps its own clean conversation through the gateway.
  - Parallel streams never mix: each upstream stream has its own buffer, even when a provider reuses one chunk id for every stream.
  - Reasoning carried between turns is kept per conversation, so one agent never sees another agent's thoughts.
  - Team tool calls from non-Google models are fitted to Antigravity's schema: `agent_type`/`task` → `TypeName`/`Prompt`, a short `Role` when missing, invented agent names mapped to installed agents or `self`/`research`/`browser`, workspace words (`current`, `isolated`) mapped to `inherit`/`branch`, swarm tasks given as objects turned into text and empty tasks removed.
  - Sub-agents stay on your gateway model (`inherit`) even when a chat asks for a "flash" or "pro" helper (switchable).
  - A cancelled sub-agent no longer breaks the next request: missing tool results get a placeholder, and a finished sub-agent's report sent next to tool results is kept.
  - Optional **parallel limit per model**: extra requests wait for a free lane instead of flooding a provider into 429s.
  - **Team work** panel on the dashboard: which agents are working now, who handed out work, requests and tool calls per agent.
  - **Team kit** (one click on *MCP · Skills · Agents*): a `team-lead` main agent, `worker` and `reviewer` sub-agents and the `parallel-team` skill — plan by file ownership, launch workers together, do not poll, merge and verify.
- **Your agent on your phone (Telegram).** Open *Phone · Memory · Tokens* in the dashboard (`/dashboard/phone`), paste a bot token from @BotFather, press *Connect my Telegram* and send `/start`, then *Install in Antigravity*.
  - A message when a chat finishes (with its last answer) or stops with an error.
  - **Away mode** (`/away`, `/back` in Telegram or a switch on the page): a finished chat waits for your reply, and your reply becomes its next task — keep a long job going from your phone. "Done for now" lets it stop. Nothing ever waits while away mode is off.
  - Optional: in away mode, terminal commands ask for **Allow / Deny** on the phone; a text reply denies with your note, no answer in time means the command is not run.
  - Owner-only: messages from any other chat are ignored. `/status` shows what is waiting, `/usage` today's tokens.
  - Works where Telegram is blocked: a `socks5://` or `http://` proxy (v2rayN, Clash, `ssh -D`) or another Bot API address.
  - Built on Antigravity's own hooks (`~/.gemini/config/hooks.json`, entry `ara-tm`). Other hooks are left alone, and when the gateway is off the bridge answers at once, so the agent is never blocked.
- **Chat memory.** Every finished chat is copied to `~/.ara/gateway/chats/<id>/` with the full log, a readable `chat.md` and a short `summary.md` (asks, changed files, last commands, last answer) — download them from the dashboard. A new chat in the same folder is told what the last two chats there did, so it does not start from zero. No model calls: instant and free.
- **Token usage per chat, model and day.** Real numbers from the provider when it sends them, estimates (marked ~) when it does not.
- **Slim history.** Long agent chats re-send every old file read and command log on each turn. ARA keeps the newest 8 tool results whole and shortens older big ones to their first lines plus a note ("run the tool again if you need it") — the method that cut agent costs by about half with no loss in JetBrains' study *The Complexity Trap* (NeurIPS DL4Code 2025), like Anthropic's tool-result clearing. The trimmed zone grows in steps so provider prompt caches keep working. In a live test a 43k-token chat went out as 17k tokens and the model still answered correctly. Switch on the dashboard.
- **Sub-agents can work like the main agent.** Antigravity starts a custom sub-agent with no `tools` list in a read-only sandbox: it can read and search but not run a command or write a file, so it ends up asking the main agent to do the work or calling the wrong tool. ARA notices this on the first such request, gives every agent in your project the main agent's working tools plus `commandExecutionPolicy: auto` (risky commands still ask you), and keeps a `.ara-bak` backup. A sub-agent that is already running is told to hand its commands to the main agent. One click in *MCP · Skills · Agents* does the same; a switch on the dashboard turns it off.
- **Loop guard.** Weaker models sometimes check a task's status every few seconds, or run the same failing command again and again. When the same call gives the same answer three times in a row, ARA tells the model to stop and change approach — and for status checks it hides that tool for one turn, which in a replay of a real looping chat was what finally made the model move on. Switch on the dashboard.
- **MCP servers, skills and subagents without the guesswork.** Open *MCP · Skills · Agents* in the dashboard (`/dashboard/customize`).
  - **MCP:** paste anything — the JSON from a README (Claude, Cursor, VS Code, Windsurf), `npx -y …`, a URL or `claude mcp add …` — or pick one of 10 ready-made servers. ARA converts it to Antigravity's `mcp_config.json` format, runs `npx`/`uvx` through `cmd /c` on Windows, bridges old SSE servers through `mcp-remote`, sets the working folder for project servers, and can **test** a server for real (starts it, lists its tools). One-click fixes for empty config files, the VS Code `servers` format, the old `~/.gemini/antigravity` location, missing programs and `${input:…}` placeholders. Every server can be edited, turned off or deleted.
  - **Skills:** install a skill folder straight from a GitHub link, or write one in a form. ARA finds skills in the wrong folder, `SKILL.md` one level too deep, missing descriptions, unclosed frontmatter and bad names, and fixes them.
  - **Agents:** create and edit custom agents in a form (model, command policy, tools as checkboxes, skills, system prompt). A misspelled tool name can make a subagent hang; ARA catches it (`run_comand → run_command`) and fixes it, along with agent files saved outside `.agents/agents`.
  - Files are written atomically with a `.ara-bak` backup, deleted skills and agents go to a trash folder, and only Antigravity's own config locations can be changed.
- **Auto (Smart Router).** A virtual model that looks at each request (images, code, stack traces, tool calls, length) and picks the best model you've configured.
- **Failover that doesn't stall.** Rate limits, timeouts, 402/413/422, and "prompt is too long" all move to the next suitable model. A 429 with "retry after 300 s" switches models at once instead of freezing the agent. A circuit breaker keeps broken providers out of rotation for a while.
- **Fast.** Upstream connections are kept alive and reused, so each turn after the first skips DNS and TLS. Transient errors are retried after 0.3 s.
- **ARA Mode context compaction.** When a chat outgrows a model's window, a judge model decides which old tool results can go. Everything that stays is kept word for word.
- **Dashboard** at `http://127.0.0.1:50999/dashboard`: live stats (requests, success rate, latency), one-click provider picker, per-model health, bulk test/disable, live routing feed. English and Persian (RTL). Works offline; no external fonts or scripts.
- **Unified API key.** An Anthropic-compatible `/v1/messages` endpoint, so Claude Code and similar tools can use all your models too.
- **Safe by default.** Listens on localhost only and rejects foreign `Host`/`Origin` headers, which blocks DNS rebinding and drive-by requests from web pages. API keys are encrypted at rest (AES-256-GCM).
- **Survives updates.** Optional auto-repair re-applies the patch after Antigravity updates itself.
- **Clear logs.** Every reply shows which upstream model really answered, with time to first token and total time. Handy with combos and auto routers.
- **`ara doctor`** finds out what's wrong and tells you how to fix it.

See [CHANGELOG.md](CHANGELOG.md) for what changed in each release.

## Requirements

- Windows 10 or 11
- [Antigravity](https://antigravity.google) desktop app (tested with **2.38.0**, **2.37.0** and **2.36.0**). The Antigravity IDE 2.5+ is supported in beta.
- [Node.js](https://nodejs.org) 18 or newer (20 LTS recommended)

## Install

**Option A: release zip (no npm needed)**

1. Download `ara-antigravity-gateway-<version>-win.zip` from [Releases](https://github.com/parham7991/ara-antigravity-gateway/releases) and extract it anywhere.
2. Double-click **`install.bat`**.

**Option B: from source**

```bat
git clone https://github.com/parham7991/ara-antigravity-gateway.git
cd ara-antigravity-gateway
install.bat
```

On first run `install.bat` checks which npm registry answers fastest from your network (the official one plus several mirrors), installs dependencies, builds, and then installs.

The installer will:

1. copy the gateway runtime to `%LOCALAPPDATA%\ARA\gateway` (you can delete the downloaded folder afterwards),
2. close Antigravity,
3. back up the original `app.asar` and `language_server.exe` (`*.ara-orig`),
4. patch them and verify the result before swapping it in,
5. start Antigravity again.

Then open **http://127.0.0.1:50999/dashboard**, add a model, and choose it (or **Auto (Smart Router)**) in Antigravity's model picker.

### Updating

Download the new release zip, extract it, close Antigravity and run `install.bat` again. Your models, keys and settings in `~/.ara` are kept, and open chats continue where they stopped: just send "continue" in the same chat.

### Options

```bat
install.bat --auto-repair      :: re-apply automatically after Antigravity updates
install.bat --port 51000       :: use another port
install.bat --no-launch        :: don't start Antigravity at the end
install.bat --target ide       :: force the Antigravity IDE installer
```

## Uninstall

Double-click **`uninstall.bat`**. The original files are put back. Add `--purge` to also delete backups and the runtime. Your models in `~/.ara` are always kept.

## Commands

`install.bat` and friends are wrappers around the `ara` CLI. You can also run it directly with `node bin/ara.js <command>`:

| Command | What it does |
|---|---|
| `install` | Patch Antigravity and install the gateway |
| `uninstall [--purge]` | Restore original files |
| `repair` | Re-apply after an Antigravity update (no-op if not needed) |
| `doctor [--json]` | Diagnose the setup |
| `start` / `stop` / `status` | Run, stop, or check the gateway by hand |
| `dashboard` | Open the dashboard |
| `logs [-n 100]` | Show the gateway log |

## Using the router

Pick **Auto (Smart Router)** in the model picker and ARA chooses per request. To force a choice for a single prompt:

```
#model:deepseek-chat      use this model
#:code                    prefer coding models
#:vision                  prefer vision models
```

## How it works

```
Antigravity (Electron)
  ├─ main.js          ── starts ──►  ARA gateway (node, 127.0.0.1:50999)
  └─ language_server  ── API calls ─►        │
                                             ├─ your models  → OpenAI / Anthropic / OpenRouter / Ollama / …
                                             └─ everything else → Google (passthrough)
```

- In `dist/languageServer.js`, the language server's API and Cloud Code endpoint flags are pointed at the gateway.
- `dist/main.js` gets a small block at the top that starts the gateway with Node and passes Antigravity's PID. The gateway exits when Antigravity closes.
- `language_server.exe` has one hard-coded Cloud Code URL. It's replaced with a same-length local URL, and the gateway removes the padding.

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Files and folders

| Path | What |
|---|---|
| `%LOCALAPPDATA%\ARA\gateway` | Installed runtime |
| `%LOCALAPPDATA%\ARA\state.json` | Install state (port, version, options) |
| `~/.ara/gateway/custom_models.json` | Your models (keys encrypted) |
| `~/.ara/gateway/logs/gateway.log` | Log (rotates at 5 MB) |
| `…\antigravity\resources\app.asar.ara-orig` | Original archive backup |
| `~/.gemini/config/mcp_config.json`, `skills/`, `agents/` | Antigravity's global MCP servers, skills and agents (managed on the *MCP · Skills · Agents* page) |
| `<project>/.agents/` | The same, for one project |
| `~/.ara/gateway/customize.json`, `trash/` | Remembered project folders; deleted skills and agents |
| `~/.ara/gateway/chats/<id>/` | Chat backups: `transcript.jsonl`, `chat.md`, `summary.md` |
| `~/.ara/gateway/phone.json`, `usage.json` | Telegram settings (token encrypted); token counts |
| `~/.gemini/config/hooks.json` (entry `ara-tm`), `~/.gemini/config/ara/` | Hook bridge for phone control and chat memory |

Environment variables: `ARA_PORT`, `ARA_DATA_DIR`, `ARA_LOG_LEVEL` (`debug`, `info`, `warn`, `error`, `silent`), `ARA_GATEWAY_DISABLED=1` (start Antigravity without the gateway), `ARA_SSH_FIX=0` / `ARA_SHELL_FIX=0` (turn off the Windows command fixes), `AGY_INSTALL_DIR` (custom Antigravity folder), `ARA_NPM_REGISTRY`.

## Troubleshooting

Run **`doctor.bat`** first. It catches almost everything.

| Symptom | Fix |
|---|---|
| Agent stays on "Working", or tools fail with "invalid arguments" | Update to the [latest release](https://github.com/parham7991/ara-antigravity-gateway/releases/latest), then send "continue" in the same chat |
| Commands fail with `unexpected EOF`, `The ampersand (&) character is not allowed`, `is not a valid statement separator`, `A parameter cannot be found` or a Python `SyntaxError` | Update to 3.2.0 or newer; these commands are fixed automatically. If you use RTK, add `ssh` and `scp` to `exclude_commands` in `%APPDATA%\rtk\config.toml` |
| Replies are slow | `logs` shows the upstream model and timings for each reply; free models behind routers are often the slow part |
| An MCP server, skill or subagent does not show up, or a subagent hangs | Open *MCP · Skills · Agents* in the dashboard, add your project folder and press **Fix** on each red line. Then refresh MCP servers in Antigravity or start a new chat |
| Parallel sub-agents hit rate limits (429) or fall back to weaker models | Dashboard → *Team work* → set *Max parallel requests per model* to what your provider allows (for example 3). Not needed with OmniRoute, which queues requests itself |
| Models disappeared after an Antigravity update | Run `install.bat` again, or install with `--auto-repair` |
| `EPERM` / `EBUSY` during install | Close Antigravity, including the tray icon. Antivirus may be scanning the folder; wait a moment and retry |
| `Port 50999 is used by …` | Close that program or use `install.bat --port 51000` |
| `npm install` hangs | Use the release zip, or set `ARA_NPM_REGISTRY` to a registry that works for you |
| Antigravity sign-in or Gemini fails | That's Google connectivity, not ARA. `doctor` shows whether Google is reachable |
| Want to compare with stock Antigravity | `set ARA_GATEWAY_DISABLED=1` before starting it, or run `uninstall.bat` |

## Development

```bash
npm install
npm run typecheck
npm test          # ~590 tests: installer end-to-end with real asar archives, proxy end-to-end over real sockets, every Antigravity 2.37 tool schema, and rewritten Windows commands executed in PowerShell when `pwsh` is installed
npm run build
node bin/ara.js start     # run the gateway in the foreground
```

Layout:

```
src/
  gateway/     HTTP gateway, router, translators, dashboard
  installer/   asar tools, patches, binary patch, doctor, CLI backends
  platform/    paths, logging, key store, version
  cli.ts       `ara` command
bin/           entry points
scripts/       bootstrap (registry picker, first-run build)
test/          vitest
```

## Credits

ARA started from [Jev AnityG-Mode](https://github.com/trytotest13/Jev-AnityG-Mode-Antigravity-Custom-Model) by trytotest13 (Apache-2.0) and has been largely rewritten. See [NOTICE](NOTICE).

## License

[Apache-2.0](LICENSE) © 2026 ARA TM

Not affiliated with Google. "Antigravity" and "Gemini" are trademarks of Google LLC.
