# Part 3 — Engine evidence and compatibility baseline

This is the initial baseline for the **execution** Part 3 (engine quality), corresponding to Part 2 in the original zero-based roadmap. Evidence is scoped to the test or source cited; this is not a certification of providers, model versions, legal compliance or cost.

## Compatibility evidence matrix

| Gateway | System / Antigravity | Provider / mode | Evidence | Limitation |
|---|---|---|---|---|
| User's tested version unspecified | User's environment/version unspecified | User reports real provider, model picker, install and uninstall | User's confirmation in the Part 2 plan | No version, provider, logs or independent reproduction supplied; cannot attribute the result to a specific release or main fix. |
| main, execution Part 3 | Linux, gateway and IDE-shaped HTTP client, not real Antigravity | Synthetic OpenAI-compatible HTTP provider on loopback; non-stream | `test/proxy.e2e.test.ts`: save, test and response; failures 400/401/402/403/404/413/422 and exhaustion | Mocks implement only small protocol subsets; no vendor cloud or billable request. |
| main, execution Part 3 | Linux test environment; mocked HTTP response | Synthetic OpenAI-style stream and errors | `test/rotation.test.ts`: bounded stale-socket retries, retry/fallback, Retry-After, empty stream and failure cases | Socket-reset fixture is simulated, not a real provider or real Antigravity run. Windows CI still must be checked for the new commit. |
| main, execution Part 3 | Windows CI | Synthetic installer/engine tests | New CI results to be checked after push | Windows tests are fixtures, not a clean-machine installation. |
| v3.7.0 release tag | Windows / Antigravity versions unspecified | Real providers unspecified | Release asset inspected and hash compared; Part 2 baseline | No model/version compatibility established by inspecting the ZIP; source fixes made after tag are absent. |
| Other versions, provider implementations, streaming/tools and production workloads | Any | Any | Not tested by this baseline | Unknown rather than unsupported or supported. See translator tests for narrower fixture coverage. |

## Code findings and open questions

- **Fixed locally for this work:** a reused socket reporting `ECONNRESET` or `EPIPE` was immediately retried without incrementing `retryCount`; repeated resets could exceed `maxRetries` indefinitely. The change counts that immediate redial against the existing 0–5 per-model retry budget. `maxRetries: 0` now does not redial a stale socket. The regression test first reproduced three calls to model A instead of the bounded two followed by B, then passed after the change. Requests may already have reached the provider before a connection failure; retries can still incur cost or duplicate work.
- Same-model retry is bounded per model on the ordinary paths, and Auto's chain has a cap of 12 (`autoRouter.ts`). This is not proof of a single global request cap across all special paths, configurations, language retry or context compaction. Assess those in subsequent work.
- `shouldSwitchBody` classifies 401/403/404, 402/413/422, 429, transient server errors and some error-body strings. Generic 400 fails fast; a recognizable context overflow can follow a separate compaction/fallback path. These are implementation policies, not guarantees an alternate model can fulfill the request.
- `Retry-After` is considered when retrying the same model; a 429 with a fallback normally moves on immediately. A different configured model can share the same provider/account or rate-limit bucket, and this implementation does not establish that it is independent or that fallback complies with every provider's policy. Long waits are not retained across client requests. Evaluate before stronger claims.
- Breaker logic skips open models unless all candidates are open, in which case they are attempted anyway. An open circuit is therefore a routing preference, not an absolute provider cooldown. No claim of full rate-limit enforcement is justified.
- An empty upstream stream with no fallback can be converted to an empty completion in the IDE-style path; downstream consumers may not treat this as an error. The Anthropic-compatible framing has a separate error event. This remains open for an explicit compatibility decision and regression tests.
- **Needs reproduction:** a timeout handler appears capable of scheduling a retry after streaming headers were already committed; request-destroy/error events may interact with that handler. Assess partial output, duplicate requests and termination using isolated sockets before drawing a final conclusion or changing behavior.
- Aggregated failure responses include an upstream body excerpt; logs, response bodies, provider messages and model URLs may contain sensitive data. Avoid publishing diagnostics without review. Redaction/auth/file URI risks belong to the later security phase and are not resolved here.
- Budget defaults are disabled (`dailyTokens: 0`, `hardStop: false`); tracking can use provider-reported tokens or estimates, not the provider invoice. Fallbacks and a name-based free heuristic do not prove a model has no cost. Tests for precise boundaries and interaction remain planned.

## Test scope for the initial increment

The newly added failure tests use loopback HTTP servers and a disposable test home. They verify one request per model for selected non-retryable statuses, generic 400 failure without fallback, and finite exhaustion for a three-model fixture. Existing tests exercise selected retries, stream fallback, error classification, empty responses and tool translations. None of these verifies the behavior of an actual provider, future version, picker, bill, full-size tool traffic or the user's specific installation. Full-suite and CI results belong in the delivery report after execution.
