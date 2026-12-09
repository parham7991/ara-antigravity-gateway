# Engine compatibility, limits and troubleshooting

[فارسی](ENGINE-COMPATIBILITY.fa.md) · [Quickstart](QUICKSTART.md) · [Evidence](plans/part-3-engine-baseline.md) · [Trust](TRUST.md)

This page distinguishes the **unreleased source on `main`** from the `v3.7.0` Windows ZIP. Main includes engine fixes described below; the existing ZIP does not. A number in `package.json` alone does not identify the behavior. No new installer or universal compatibility guarantee is implied.

## What has actually been checked

| Target | Evidence | What is not established |
|---|---|---|
| User's installation, gateway/Antigravity/Windows version unspecified | User reports successful install, picker selection, real provider response and uninstall | No independent reproduction, named provider, version or proof the main-only changes were tested. |
| Main `8e9be6f`, Linux sandbox, actual OmniRoute `ara-free` | Real HTTPS direct generation and IDE-shaped gateway non-stream, streaming and synthetic tool-call tests returned the expected content/call | Not the native Antigravity client or Windows; backing model and pricing are unverified; see [evidence](plans/part-3-engine-baseline.md). |
| Main, synthetic OpenAI-compatible upstream on loopback | Actual gateway/socket tests for generation, 400/401/402/403/404/413/422, 429, retries, interrupted stream, and selected tools | Mock protocol subsets, not the real Antigravity application or a vendor service. |
| Main, OpenAI and Anthropic translation | Unit fixtures for request/response/streaming and tools (`openai.test.ts`, `anthropic.test.ts`, `toolSchema.test.ts`) | Not all provider dialects, models or complex tools; fixture schema is not a live compatibility guarantee. |
| Main, Google and Ollama paths | Endpoint and selected translation/registry fixtures | Live service, credentials, streaming and specific versions not established by these fixtures. |
| Windows `v3.7.0` ZIP | Archive inspected, downloaded SHA-256 compared with release API; Windows CI fixture tests for main | Not proof of the release's behavior on a given Windows/Antigravity/provider version. The new fixes are not in the ZIP. |
| Main, Enterprise Gateway mode, official Antigravity CLI `agy` **1.5.27** (Linux x64, sha512-verified), loopback-only namespace, fake provider | Correct key → exit 0 `fixture-pong`; wrong key → exit 3 / 401; provider saw only its own key; `test/enterprise-gateway.e2e.test.ts` | App/IDE, Windows, macOS, real providers, tools. See [Enterprise Gateway](ENTERPRISE-GATEWAY.md). |

### Antigravity version matrix

A clean run on at least three Antigravity versions is the exit criterion for the Enterprise Gateway beta. Status:

| Antigravity build | Obtainable here | Enterprise Gateway mode | Patching installer path |
|---|---|---|---|
| `agy` CLI 1.5.27 (Linux x64) | Yes, from the official installer manifest | **Pass** (fixture, 2026-12-09) | n/a (CLI is not patched) |
| Older `agy` CLI builds | No: the release bucket listing returns 401 and the manifest only names the current build | Not tested | n/a |
| Antigravity App ≥ 2.15 (Windows/macOS/Linux) | Not in this sandbox (desktop, sign-in required) | Not tested | User report only (version unknown) |
| Antigravity IDE / ACP clients | Not in this sandbox | Not tested | Not tested |

Rows are added only from recorded runs. To contribute one, run the "Check" step of the [Enterprise Gateway guide](ENTERPRISE-GATEWAY.md) with a fake or low-cost provider and include the client version, OS, command, exit code and a redacted gateway log.

## Antigravity update: documented hook shapes and native API keys

In newer source, the optional hook configuration additionally matches the documented `write_file` and `edit_file` tool names and processes their `Path` argument. `edit_file.Target` is replacement input text, not a path. Earlier tool names remain configured. Synthetic tests cover the generated bridge and a temporary-home upgrade, not the actual Antigravity App or IDE. Sync of an already installed hook is attempted at gateway startup; it is not proof that Antigravity loaded it. Hook failures can allow tool calls; an `ask` can be affected by prior approvals. See [trust](TRUST.md) and [update plan](plans/antigravity-update-compatibility-plan.md).

Google's retrieved [models documentation](https://antigravity.google/docs/models/) describes personal Gemini API keys for local desktop conversations, not arbitrary third-party providers or custom endpoints in the App. Its [CLI authentication documentation](https://antigravity.google/docs/install/) describes a Gemini-compatible custom base URL for the CLI; this is a different client and does not demonstrate ARA interoperability or authorize use of another provider. No API key, Google account, app settings or real user installation was modified in this update. Documentation content carries a temporal caveat: some retrieved pages contain dates later than the session's stated date baseline; they are recorded as retrieved descriptions, not independently verified historical availability.

## URI attachments on custom routes

Newer main rejects `fileData` and `file_data` references on the selected custom/Auto generation paths and in the OpenAI/Anthropic translators. This includes legitimate local and remote URI attachments and nested tool data with those keys. Inline content follows a separate path and is not guaranteed to work with every translator. Google pass-through is separate. See [trust](TRUST.md).

## Node version checks on newer main

The declared runtime minimum is Node.js 18.17. Newer main checks the full stable major/minor version in both bootstrap and doctor; bootstrap rejects versions below that boundary and unrecognized/prerelease versions before setup. Doctor reports unrecognized/prerelease versions as a warning. A bounded Linux smoke run on official Node 18.17.0 exercised CLI version and a synthetic non-stream generation through a loopback gateway; it is not proof of complete runtime compatibility. CI currently tests Node 20 and 22, and developer dependencies may require newer Node versions. In particular, using the source bootstrap where dependencies or builds are missing may require a newer development Node; consult [CONTRIBUTING](../CONTRIBUTING.md). The existing ZIP still has its prior checks.

## Request, retry and streaming behavior on main

- HTTP 401/403 commonly means credentials or access, 402 billing, 413 request too large and 429 rate limit. These are general hints; the provider's documentation is authoritative. Generic HTTP 400 is normally returned rather than rotating; recognized context-size errors can enter a separate compaction/fallback path. Alternate models need not accept the same request.
- Same-model ordinary retries are configured per model (default 3, clamped to 0–5); an initial attempt is additional. Auto picks at most 12 chain entries; a pinned selection can have up to 12 fallback entries **in addition** to the selected model. Context compaction and one language retry are separate paths: there is no documented single global attempt/cost cap. A retry/fallback can incur another provider charge and is not guaranteed idempotent.
- Main parses `Retry-After` delta-seconds or HTTP-date and waits inline only up to eight seconds. For a 429 with a valid positive wait it skips fallback models using the same URL origin and identical configured key **for that request**. That is a conservative heuristic: different keys or origins can still share an account or limit, and a missing/invalid header is not covered. It does not retain a provider cooldown across requests. A model-specific limit may be more granular. Read provider policies, stop or wait when required; this is not complete rate-limit enforcement.
- If a stream times out or the upstream disconnects **after output is committed**, main does not append an alternative answer. It sends an SSE error event and closes; HTTP status is already committed, and clients may display that event differently. Before output, an eligible bounded retry or fallback may occur. A provider can already have processed or billed a failed/cancelled attempt. A clean, no-content upstream response with no usable fallback/retry produces HTTP 502 on main rather than a fabricated successful response. These behavior changes are not in `v3.7.0`.
- A user-initiated disconnect prevents scheduled retries from starting, but does not prove the provider cancelled work already received. Tool-call translation depends on provider dialect; incomplete buffered OpenAI-style calls are discarded on a timed-out stream in the tested path.

## 429 / RESOURCE_EXHAUSTED quota failover on main

- A body that clearly says the quota is gone counts as **hard quota exhaustion**: Google's `RESOURCE_EXHAUSTED` / "Resource has been exhausted", "quota exceeded", "insufficient credits", tokens/requests per minute, and similar. It skips same-model retries and switches to the next model in the chain at once. Previously the literal `RESOURCE_EXHAUSTED` was not recognized.
- That model's circuit breaker also opens **immediately**, for Retry-After clamped to 30–300 s (30 s when no header is sent). Later requests skip it as a fallback and the Auto router ranks it down until the cooldown ends or a request succeeds. An ordinary 429 still needs three failures before the breaker opens.
- If every remaining fallback is cooling down, they are dialled anyway rather than failing. A model you pinned as the primary is still tried first.
- The cooldown is in memory only (a restart forgets it). It is keyed per model, so another model on the same account can hit the same limit. This is not quota accounting: watch the provider dashboard. Tests: `test/smartHealth.test.ts`, `test/rotation.test.ts` ("quota failover across requests").

## Provider-test and compaction review on newer main

The Anthropic connection test and ARA compaction judge now use the configured Anthropic messages endpoint rather than appending an OpenAI chat-completions path. The connection test recognizes representative Google, Anthropic and OpenAI text response shapes and reports success only when it finds nonblank text; tool-only or unfamiliar responses are reported as inconclusive failures, not as proof the provider is broken. Test generation, provider model listing and the ARA judge no longer follow HTTP redirects, to avoid passing credentials or prompt data to a redirect target. Configure the final endpoint explicitly. Synthetic loopback and mock tests cover selected shapes; other dialects are not verified. These changes are not in v3.7.0.

## Unified Anthropic-style API boundaries on main

The local Unified API accepts a local key and exposes selected `/v1/messages`, token-counting and model-list behavior. For generation, a matching configured model is used; an unmatched name needs Auto Rotation enabled and an eligible model, otherwise the request errors. Routing does not prove the selected model is the best or that every Claude Code/client version, provider, streaming dialect or tool works. The Anthropic request translator currently converts image blocks to the text `[image attached]`, not image data; do not rely on this path to transmit images. Token counting is an estimate, not an authoritative provider count. `test/unifiedGateway.test.ts` covers selected translation fixtures, not a live Claude Code compatibility matrix. The unified key is sensitive; protect its local file and never expose the dashboard or key publicly. See `src/gateway/unifiedGateway.ts` and `src/gateway/server.ts`.

## Budget is not billing control

The token budget is off by default; `hardStop` defaults to false. Counts may be provider-reported or estimated and are not the invoice. Limits are evaluated on entry, not reserved for concurrent in-flight requests; attempts that fail can still be billed and not appear as successful usage. Budget evaluation can be skipped on internal errors. Names containing `free`, local-looking provider labels and an explicitly selected fallback do **not** establish zero cost. A free-looking model is exempt from the global cap in the current design, while its own per-model cap is checked. Configure provider-side spending limits where available and check the invoice.

## Troubleshooting

| Symptom | Safer next step |
|---|---|
| 401/403 | Verify provider, URL, model access and key permissions; never share the key in a report. |
| 402 | Check billing/credits with the provider; a different model may still cost money. |
| 413 or context error | Reduce input and attachments or choose a model that actually supports the context; check provider limits. |
| 429 | Stop/reduce requests, inspect the provider's wait/reset guidance and billing, and follow its policy. Different configured models or keys may share one account limit. |
| 502 or empty answer on main | The upstream may have returned no usable content or the connection failed. Check endpoint/model and sanitized logs; retry only if appropriate and be aware it may cost more. |
| Stream ends after partial output | Treat the answer as incomplete; a client may not visibly render the SSE error. Check the provider and connection before retrying. Do not assume any partial tool invocation completed. |
| Tool call rejected, malformed or incomplete | Check the declared tool schema, model/provider support and sanitized error; reduce the case to synthetic arguments. After an interrupted stream, do not assume an incomplete tool ran. Translators cover selected formats, not every vendor dialect. |
| Budget still exceeded | Check whether it was enabled, `hardStop`, model/global scopes, concurrent requests and provider invoice. The local token limit is not a guaranteed bill cap. |

Do not paste credentials, prompts, private code or raw unreviewed logs in public issues. Provider error bodies and configured URLs may contain sensitive information.

## Custom Gemini endpoint experiment (experimental, not Enterprise)

The documented CLI route — `modelProvider: "gemini"` in `~/.gemini/antigravity-cli/settings.json`, `GEMINI_API_KEY`, and `GOOGLE_GEMINI_BASE_URL` pointing at a custom Gemini-compatible endpoint — was exercised against this gateway's opt-in `start --no-google-fallback` mode using the official `agy` 1.5.27 Linux binary (manifest SHA-512 verified) inside a loopback-only network namespace with a disposable HOME and a fake local provider. One `streamGenerateContent?alt=sse` request was answered with standard top-level `candidates` SSE, the caller's `x-goog-api-key` was not forwarded to the provider, and the CLI exited 0 printing the synthetic reply. Standard `/v1|/v1beta` routes now use that standard envelope; `/v1internal` routes keep the Cloud Code wrapper.

This is not an Enterprise or Google integration: no real endpoint, bearer/service-account auth, TLS, telemetry, entitlement or billing was involved; no App/IDE was launched; `agy models` printed the CLI's built-in catalog instead of querying the base URL; tools, token counting, multi-turn sessions and non-Linux platforms were not exercised. Workspace evidence: `/home/user/ara-artifacts/cli-probe-evidence.md`. The mode is opt-in and experimental, not network isolation or a security certification.
