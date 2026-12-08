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

## Request, retry and streaming behavior on main

- HTTP 401/403 commonly means credentials or access, 402 billing, 413 request too large and 429 rate limit. These are general hints; the provider's documentation is authoritative. Generic HTTP 400 is normally returned rather than rotating; recognized context-size errors can enter a separate compaction/fallback path. Alternate models need not accept the same request.
- Same-model ordinary retries are configured per model (default 3, clamped to 0–5); an initial attempt is additional. Auto picks at most 12 chain entries; a pinned selection can have up to 12 fallback entries **in addition** to the selected model. Context compaction and one language retry are separate paths: there is no documented single global attempt/cost cap. A retry/fallback can incur another provider charge and is not guaranteed idempotent.
- Main parses `Retry-After` delta-seconds or HTTP-date and waits inline only up to eight seconds. For a 429 with a valid positive wait it skips fallback models using the same URL origin and identical configured key **for that request**. That is a conservative heuristic: different keys or origins can still share an account or limit, and a missing/invalid header is not covered. It does not retain a provider cooldown across requests. A model-specific limit may be more granular. Read provider policies, stop or wait when required; this is not complete rate-limit enforcement.
- If a stream times out or the upstream disconnects **after output is committed**, main does not append an alternative answer. It sends an SSE error event and closes; HTTP status is already committed, and clients may display that event differently. Before output, an eligible bounded retry or fallback may occur. A provider can already have processed or billed a failed/cancelled attempt. A clean, no-content upstream response with no usable fallback/retry produces HTTP 502 on main rather than a fabricated successful response. These behavior changes are not in `v3.7.0`.
- A user-initiated disconnect prevents scheduled retries from starting, but does not prove the provider cancelled work already received. Tool-call translation depends on provider dialect; incomplete buffered OpenAI-style calls are discarded on a timed-out stream in the tested path.

## Provider-test and compaction review on newer main

The Anthropic connection test and ARA compaction judge now use the configured Anthropic messages endpoint rather than appending an OpenAI chat-completions path. The connection test recognizes representative Google, Anthropic and OpenAI text response shapes and reports success only when it finds nonblank text; tool-only or unfamiliar responses are reported as inconclusive failures, not as proof the provider is broken. Test generation, provider model listing and the ARA judge no longer follow HTTP redirects, to avoid passing credentials or prompt data to a redirect target. Configure the final endpoint explicitly. Synthetic loopback and mock tests cover selected shapes; other dialects are not verified. These changes are not in v3.7.0.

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
