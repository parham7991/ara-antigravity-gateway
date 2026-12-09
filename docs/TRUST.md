# Trust and limitations

[فارسی](TRUST.fa.md) · [README](../README.md) · [Releases](https://github.com/parham7991/ara-antigravity-gateway/releases)

This page describes what the repository code is designed to do and its known limitations. It is not a security audit, legal advice, or proof that every installation or provider works. Check the version you are actually using.

## What ARA is

ARA Antigravity Gateway is an independent Apache-2.0 project by ARA TM, not a Google product. It runs a local gateway and attempts to add user-configured model providers to Antigravity's workflow. Availability and behavior depend on your Antigravity version, provider, model, settings, and network. The released installer is for Windows; other platforms are not claimed as supported.

The Antigravity app already has its own model choices. ARA adds the ability to configure additional providers; it does not guarantee compatibility with every model or API. Tool calling, streaming and multimodal features depend on the provider and model.

## Before installing: terms and changes

The desktop installer modifies Antigravity runtime files. The v3.7.0 beta IDE installer modifies settings; newer main leaves settings intact and requires manually configuring `jetski.cloudCodeUrl`. The released IDE uninstall may overwrite later changes from an old backup, while newer main requires a targeted manual restore; see the [recovery guide](plans/part-4-recovery-guide.md). Google's [Antigravity terms](https://antigravity.google/terms/) prohibit modifying or bypassing the Antigravity runtime and describe possible suspension of Antigravity access with an appeal path. Read the applicable terms and understand this risk before installing. The terms also describe certain supported interfaces for the **unmodified** harness; that does not establish that ARA's current installation is compliant.

The installer attempts to back up original files and restore them during uninstall. A missing or invalid backup, an incompatible application update, interrupted installation, or other failure can prevent restoration. Read the output; `doctor.bat` can help identify some issues, not every issue. Reinstalling Antigravity may be necessary. Do not assume that removal succeeds without checking. See [classic installer](../src/installer/classic.ts), [IDE installer](../src/installer/ide.ts), and [installer tests](../test/installer.e2e.test.ts).

## Where data goes

- **Local gateway:** the listener binds to `127.0.0.1`. Host and Origin checks help restrict certain cross-site requests, but do not protect against a compromised local account, malware, or every possible local attack. See [server](../src/gateway/server.ts) and [local request guard](../src/gateway/localGuard.ts).
- **Hosted models:** prompts and the relevant context sent to a hosted model go to the selected provider. The provider's own terms and data practices apply. Running the gateway locally does not make cloud inference local or private.
- **Local models:** a genuinely local endpoint can run inference on the device, subject to that model server's configuration. Gateway features such as updates, provider catalog discovery, Telegram and Google services may still use the network when used.
- **Google requests:** the gateway forwards Google traffic to Google and may modify some non-generation responses, including endpoints and model lists. It is inaccurate to promise all Google traffic is byte-for-byte untouched. The optional hook can affect tool actions regardless of model. See [server](../src/gateway/server.ts) and [hook bridge](../src/gateway/phone/install.ts).
- **Optional chat backup and Telegram:** when enabled and the hook is installed, chat files can be copied to `~/.ara/gateway/chats/`; connected Telegram features send selected notifications or content to Telegram. Treat chat backups, logs, bot tokens and diagnostic output as sensitive. Do not post them publicly without review and redaction.
- **Google's own data practices:** using a local model for inference does not mean all Antigravity interactions stay away from Google. Google's [terms](https://antigravity.google/terms/) describe collection and use of interactions; review the applicable settings and terms.
- **External file references:** release `v3.7.0` can retrieve an HTTPS reference with incoming Authorization; this code-review finding is not proof of an actual leak in a user's installation. Newer main source rejects both local and remote `fileData`/`file_data` references on selected custom-model generation routes before provider contact, including legitimate URI-based attachments; OpenAI/Anthropic translators also reject these keys instead of reading local files. Nested keys in tool data can be rejected too. This does not establish safety of Google pass-through or other file paths. The existing ZIP does not include this fix. File access and credential handling still need security review. Avoid untrusted file references. [Source](../src/gateway/server.ts) · [Part 4 baseline](plans/part-4-security-baseline.md).

## Keys at rest

Release `v3.7.0` can store new keys as **reversible Base64** when encryption fails. Newer main instead rejects those new writes and still reads legacy fallback data; these changes are **not** in the published ZIP. Existing plaintext model files are no longer automatically rewritten on read and therefore remain plaintext until a separate write. The keyring is local and does not protect against malware running as the same user.

The separate Unified API key is stored in `~/.ara/gateway/unified_key.json` as a plaintext local key, not in the model credential keyring; anyone who can read it can use the Unified API. On newer main, creation is staged and rotation retains the old file on selected failures; corrupt or unreadable files are not intentionally overwritten, and key endpoints report a storage error. A crash may leave a temporary key or lock, existing file permissions are not repaired automatically, and local processes or the same user are not contained. These changes are not in the published ZIP. See [security baseline](plans/part-4-security-baseline.md).

The new guards do not provide a complete recovery or migration system. Model and phone file corruption, concurrency, interrupted writes and backup/rollback still need work; some edits fail if an existing credential cannot be decrypted. Treat keyrings, settings, backups and diagnostics as sensitive and do not publish them. [Implementation](../src/platform/keystore.ts) · [Tests](../test/keystore.test.ts) · [Open issues](plans/part-4-security-baseline.md).

## Guards, budgets and costs

- The command brake uses matching rules; it is not a sandbox and cannot guarantee interception of every dangerous action. Its exact behavior depends on configuration and whether the optional Antigravity hook is installed. Review actions before approval. See [command rules](../src/gateway/commandGuard.ts) and [hook handling](../src/gateway/phone/hub.ts).
- **Hook failure and proxy gap:** In the current main source, when the optional hook bridge cannot reach the gateway or receives a non-200 response, malformed JSON or a JSON value that is not an object, an explicitly invoked `PreToolUse` event falls back to `allow` (fail-open), not a denial. JSON objects are not validated as hook decisions (and JavaScript treats JSON null as an object here); not every failure is guaranteed to return promptly. Separately, after the gateway receives any `PreToolUse` event, it suppresses its model-response brake for 30 minutes to avoid duplicate prompts. That timestamp is not a health check: the hook can stop working during the window. The proxy brake is rule-based and does not cover all actions or traffic. Do not rely on either layer as a security boundary. See [bridge](../src/gateway/phone/install.ts), [hook handler](../src/gateway/phone/hub.ts), [timestamp](../src/gateway/commandGuard.ts) and [proxy](../src/gateway/server.ts). This describes main, not a verification of every released version.
- The daily limit counts **tokens**, not a provider's authoritative bill. It is **off by default** (`dailyTokens: 0`). If the limit is reached and no eligible fallback is available, requests can continue unless hard stop is enabled. Telegram alerts require setup. A name-based guess that a model is free is not proof of its current price. Check the provider's own billing and limits. See [defaults](../src/gateway/guardSettings.ts), [budget logic](../src/gateway/budget.ts) and [tests](../test/budget.test.ts).
- Automatic routing, fallback, cache savings and model output are conditional; they are not guarantees of uninterrupted service, zero charges or correct answers. The models and their providers have separate pricing and availability.

## Release, main and demo

At this review, the latest release was `v3.7.0` (tag commit `179211ec7b4aaba9e0354b09ea17cfd7780123b9`). The project currently also reports version `3.7.0` on main, but the dashboard UI and website have changed since that tag. The website's interactive preview and README images show the **main frontend with simulated sample data**, not a live installation, and may differ from the release zip.

The website demo blocks actual provider connections and credential entry. Its simulated tests and switches do not prove provider connectivity or a setting on your machine. The downloadable release is built from its tag by [the release workflow](../.github/workflows/release.yml); no newer installer is implied by a website update.

## Evidence and gaps

Automated tests exercise installer fixtures, the local guard, key storage, model translation, budgets and other behavior. They do not constitute an independent audit or cover every Windows/Antigravity/provider combination. Historical compatibility and replay figures in project history are reports, not a current certification; external reproduction material for the recorded 1,476-command and 262-pair samples is not available in this repository. Check [the changelog](../CHANGELOG.md) and the tests for scope. A clean-device run against each current supported version and a full security review are still needed.
