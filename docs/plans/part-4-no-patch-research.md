# No-patch path — research, not a replacement (2026-12-01)

Google documents `agy acp` as an ACP server launched by an editor, communicating via JSON-RPC over stdin/stdout, using the official Antigravity CLI's own agent, tools, sign-in and settings: <https://antigravity.google/docs/cli/acp/>. It is a way to use the official agent in an ACP-compatible editor; it does **not** establish that a user can select arbitrary BYO model endpoints for that agent, or that it is a drop-in replacement for ARA's existing gateway.

Google's current additional terms distinguish use of the unmodified harness through supported interfaces from modifying/bypassing the runtime, reusing Antigravity credentials outside it, and repurposing the harness as a raw model proxy: <https://antigravity.google/terms/>. Product terms can change; this is not legal advice or an approval of the current ARA patch architecture.

## Conservative architecture to investigate

Keep two explicit products separate: (1) an ACP-compatible client launching the official unmodified agent for its own supported models and credentials; (2) a separate BYO-provider client/gateway using provider-issued API keys, its own agent loop and its own editor integration. Do not forward, extract or share Antigravity credentials and do not present one path as implementing the other. No code, connectivity or compliance claim follows from this sketch.

Before calling it a supported migration path, verify actual product and installed version; protocol initialization, streaming, tool-call permission and cancellation behavior; deployment and UX on Windows; exact provider billing, privacy and terms; and whether a BYO-agent client meets the user's workflow. Test in a disposable fixture first; never alter a real IDE or log credentials without consent. No ACP prototype or end-to-end Antigravity test has been performed in this Part 4 investigation.
