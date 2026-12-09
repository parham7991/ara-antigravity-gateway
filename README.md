<p align="center"><img src="assets/branding/gateway.svg" width="96" alt="Antigravity Gateway by ARA" /></p>
<h1 align="center">ARA Antigravity Gateway</h1>
<p align="center"><img src="assets/branding/ara-team.svg" width="22" alt="ARA Team" /> &nbsp; <b>by ARA TM</b></p>
<p align="center"><b>Build beyond gravity. Bring your own models.</b><br/>A local gateway for configuring additional models in Antigravity.</p>
<p align="center">
  <a href="https://github.com/parham7991/ara-antigravity-gateway/actions/workflows/ci.yml"><img src="https://github.com/parham7991/ara-antigravity-gateway/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/parham7991/ara-antigravity-gateway/releases/latest"><img src="https://img.shields.io/github/v/release/parham7991/ara-antigravity-gateway?color=0e7490" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/license-Apache--2.0-555" alt="License">
</p>
<p align="center"><a href="https://antigravity-gateway.aratm.tech">Website</a> · <b>English</b> · <a href="README.fa.md">فارسی</a> · <a href="https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.md">Trust &amp; limitations</a> · <a href="https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/QUICKSTART.md">Quickstart</a> · <a href="#install">Install</a> · <a href="https://github.com/parham7991/ara-antigravity-gateway/blob/main/CHANGELOG.md">Changelog</a></p>

> [!WARNING]
> **Read before installing.** The desktop installer modifies Antigravity runtime files. [Google's Antigravity terms](https://antigravity.google/terms/) prohibit modifying or bypassing that runtime; violations may result in suspension of Antigravity access, with an appeal path. The v3.7.0 beta IDE installer modifies settings; since v3.8.0 you configure `jetski.cloudCodeUrl` manually instead. Review the terms and [trust page](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.md) before deciding. ARA is independent and not affiliated with Google.
>
> The gateway is local, but hosted providers receive the prompts and context you send. A local model does not necessarily keep all Antigravity interactions away from Google. API keys normally use AES-256-GCM; the older `v3.7.0` ZIP can store reversible Base64 if encryption fails. Since **v3.8.0**, ARA rejects new writes on encryption failure, protects new Windows keyrings and the Unified key with DPAPI/AES by default, and `ara keyring protect` migrates legacy Base64 values ([key protection](docs/KEY-PROTECTION.md)). The local keyring does not protect against malware running as the same user.

> **macOS/Linux:** An experimental standalone CLI can be built from source; it does not install or integrate the Antigravity desktop app. See [portable CLI](docs/PORTABLE-CLI.md). No public npm release is implied.

<p align="center"><a href="site/assets/video/first-reply-90s.webm"><img src="assets/first-reply-poster.png" width="720" alt="90-second captioned recording: from source build to the first reply through the Antigravity CLI in Enterprise Gateway mode"/></a><br/><sub><b>From download to first reply, 90 s</b> (silent, captioned WebM). Fixture run: official <code>agy</code> 1.5.27 Linux CLI → ARA main <code>--enterprise-gateway</code> → local fake provider; not the app/IDE, Windows or a real provider. <a href="docs/ENTERPRISE-GATEWAY.md">Enterprise Gateway guide</a>.</sub></p>

## What it does

Antigravity already has built-in model choices. ARA attempts to add providers you configure to its model picker, including OpenAI- and Anthropic-style APIs and local servers such as Ollama. Model availability, tool calling, images and streaming vary by provider, model, version and configuration; not every model or API is guaranteed to work.

- **Models and routes:** configure providers, pin models, set task routes, or try the automatic router and failover when applicable.
- **Command brake:** pattern-based rules can ask about selected risky commands or edits. An optional Antigravity hook acts at the tool layer, including for Google models. It is not a sandbox or complete protection.
- **Language and prompt controls:** optional language retry, prompt compaction and cache hints; results and savings vary.
- **Token budget:** optional daily and per-model token limits. Disabled by default; counts can be estimated. If no suitable fallback is available, requests may continue unless hard stop is enabled. This is not a billing guarantee.
- **Dashboard and phone:** local dashboard, model configuration, and optional hooks, chat backup and Telegram integration. Review sensitive data before sharing logs or backups.
- **Doctor:** checks some common setup problems, not every possible failure.

[Trust and limitations](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.md) explains data flows, backups, security boundaries, release differences and the evidence behind these statements. Provider prices and policies are separate from the open-source gateway. See the [synthetic benchmark example](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/BENCHMARK.md); it is not a real-world token or cost measurement.

<p align="center"><img src="assets/dashboard.png" alt="Dashboard preview with simulated sample models" width="900"/><br/><sub>Main-source preview with simulated data, not a real installation; the released zip can look different. <a href="https://antigravity-gateway.aratm.tech/#demo">Try the interactive demo</a>.</sub></p>

## Requirements

The downloadable installer targets Windows 10 or 11, an Antigravity desktop application and Node.js 18.17 or newer. The IDE path is beta. Compatibility varies across Antigravity updates; historical version claims are not independently verified for a clean machine here. Check the [latest release](https://github.com/parham7991/ara-antigravity-gateway/releases/latest) and [trust page](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.md).

<a id="install"></a>
## Install

For the full [step-by-step quickstart](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/QUICKSTART.md), including backup, testing, troubleshooting and rollback, read the guide before proceeding.

After reviewing the warning above:

1. Download and extract the Windows zip from [Releases](https://github.com/parham7991/ara-antigravity-gateway/releases).
2. Run `install.bat`; read the output and any errors. The published v3.7.0 desktop path attempts to close Antigravity, back up and patch its files, and restart it. Since v3.8.0, ARA requires the app and language server to be closed manually and refuses to kill processes by name; a same-named unrelated process may conservatively block it. The v3.7.0 IDE path modifies settings. Since v3.8.0 you must manually set `jetski.cloudCodeUrl` before installation.
3. If installation succeeds, open `http://127.0.0.1:50999/dashboard`, configure a provider and test the model. Hosted provider charges may apply.

Alternatively clone this repository and run `install.bat` from the source folder. Source bootstrap may probe and install dependencies from npm or third-party mirrors; `ARA_NPM_REGISTRY` selects a registry. Inspect the scripts before running them.

```bat
install.bat --auto-repair
install.bat --port 51000
install.bat --no-launch
install.bat --target ide
```

Auto-repair attempts to reapply the patch after updates; compatibility is not guaranteed. Read the [installer source](https://github.com/parham7991/ara-antigravity-gateway/blob/main/src/installer/) and [architecture](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/ARCHITECTURE.md) for details.

## Uninstall and troubleshooting

Run `uninstall.bat` to attempt restoration of original files. Backups can be missing, invalid or from another version, so check output and verify the app afterward; reinstalling Antigravity may be necessary. `--purge` also removes runtime and backups; models under `~/.ara` are retained. The v3.7.0 IDE uninstall may restore an earlier settings backup and overwrite subsequent changes. Since v3.8.0, uninstall leaves settings and backups intact and requires manually restoring only `jetski.cloudCodeUrl`. Preserve a separate backup first; see the [recovery guide](docs/plans/part-4-recovery-guide.md).

Run `doctor.bat` for diagnostics or `node bin/ara.js logs -n 60` for recent logs. **Review and redact** paths, conversation content, identifiers and secrets before sharing. The [issue tracker](https://github.com/parham7991/ara-antigravity-gateway/issues) is public; don't publish keys, tokens or sensitive security details there.

| Command | Purpose |
|---|---|
| `install` / `uninstall [--purge]` | Install or attempt restoration |
| `repair` / `doctor [--json]` | Reapply if appropriate / diagnose |
| `start` / `stop` / `status` | Manage gateway |
| `dashboard` / `logs [-n 100]` | Open dashboard / recent logs |

## Data locations

Runtime: `%LOCALAPPDATA%\ARA\gateway`; state: `%LOCALAPPDATA%\ARA\state.json`; model settings and keys: `~/.ara/gateway/custom_models.json`; logs: `~/.ara/gateway/logs/`; optional chat copies: `~/.ara/gateway/chats/`; optional hook: `~/.gemini/config/hooks.json`. These files may contain sensitive information. See [trust and limitations](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.md) for the key storage fallback and external data flows.

## Development

For a safe development checkout, PR process and starter tasks, see [Contributing](CONTRIBUTING.md) and the [roadmap](ROADMAP.md). Do not run the installer as development setup.


```bash
npm ci
npm run typecheck
npm test
npm run build
python3 site/tools/build-pages.py
```

The [release workflow](https://github.com/parham7991/ara-antigravity-gateway/blob/main/.github/workflows/release.yml) packages tagged source. Main can differ from the latest release even if the package version is unchanged. Tests do not establish compatibility with every device, provider or Antigravity build. [Architecture](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/ARCHITECTURE.md) · [Changelog](https://github.com/parham7991/ara-antigravity-gateway/blob/main/CHANGELOG.md) · [License](LICENSE).
