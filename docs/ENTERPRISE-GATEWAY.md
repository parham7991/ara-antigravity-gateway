# Enterprise Gateway mode (experimental) — Antigravity without patching

[فارسی](ENTERPRISE-GATEWAY.fa.md) · [Trust](TRUST.md) · [Portable CLI](PORTABLE-CLI.md)

Google documents an **Enterprise Gateway** setting for Antigravity: the client sends its model requests to an organisation-controlled endpoint instead of Google's backend ([connect guide](https://docs.cloud.google.com/gemini/enterprise/docs/ai-developer-tools/connect-enterprise-gateway), [deploy guide](https://docs.cloud.google.com/gemini/enterprise/docs/ai-developer-tools/deploy-enterprise-gateway)). ARA main can act as that endpoint on your own machine. **No Antigravity file is modified** — this is the long-term alternative to the patching desktop installer.

> **Status: experimental, in main source only (not in the published v3.7.0 ZIP).** Verified only with the official Antigravity CLI `agy` 1.5.27 on Linux x64 against a local fake provider. The Antigravity app, the IDE, Windows and macOS have **not** been verified. Gateway mode is a Gemini Enterprise feature; check your organisation's licence and the provider terms before using it.

## What ARA does in this mode

| Piece | Behaviour |
|---|---|
| `ara start --enterprise-gateway` | Serves the Gemini (`genai`) wire protocol: `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` and `generateContent`, plus `GET /v1beta/models`. |
| Authentication | Every Gemini route requires `Authorization: Bearer <your ARA unified key>`. Missing or wrong key → `401 UNAUTHENTICATED`. |
| No Google fallback | Implies `--no-google-fallback`: unknown routes return 404 and are never proxied to Google. |
| Key isolation | The caller's bearer key is **not** forwarded; the configured provider only receives its own API key. |
| `ara enterprise-config` | Writes the client configuration (below). |

## 1. Start the gateway

```sh
git clone https://github.com/parham7991/ara-antigravity-gateway
cd ara-antigravity-gateway && npm ci && npm run build
node bin/ara.js start --enterprise-gateway --port 50999
```

Add at least one model on the dashboard (`http://127.0.0.1:50999/dashboard`) first. The model ids in step 2 are taken from that list.

## 2. Generate the client files

```sh
node bin/ara.js enterprise-config --out ./ara-enterprise-gateway --port 50999
```

| File | Permissions | Contents |
|---|---|---|
| `admin_settings.json` | 0644 | `gateway.enabled/url/wireProtocol/customHeaders` and `models.defaultModelId/list`. **No key.** |
| `gateway.env` | 0600 | `AGY_LLM_GATEWAY_URL`, `AGY_LLM_GATEWAY_API_KEY` (your unified key), `AGY_LLM_GATEWAY_WIRE_PROTOCOL=genai`, `AGY_LLM_GATEWAY_MODELS`. |
| `gateway.cmd` | 0600 | The same variables for Windows `cmd`. |
| `IMPORT-MODELS.md` | 0644 | The "Import Gateway Models" steps below, filled in for your port and models. |

`gateway.env` and `gateway.cmd` contain a secret: do not commit, share or paste them.

## 3. Import Gateway Models into Antigravity

Choose **one** method:

- **Per shell or CI:** `source ara-enterprise-gateway/gateway.env` (Windows: `call gateway.cmd`), then run `agy`.
- **Whole machine (administrator):** install `admin_settings.json` *readable by users* and still supply the key with `AGY_LLM_GATEWAY_API_KEY`, because the admin file deliberately holds no key.
  - Linux: `sudo install -d -m 755 /etc/antigravity && sudo install -m 644 admin_settings.json /etc/antigravity/`
  - macOS: `/Library/Application Support/Antigravity/admin_settings.json`
  - Windows: `%ProgramData%\Antigravity\admin_settings.json`

Per Google's documentation, `admin_settings.json` takes precedence over environment variables, which take precedence over user settings. A file readable only by root is reported to make the client silently fall back to its normal model list — use mode 644.

Check: `agy -p "hello" --model <id>` should answer through your model and the ARA log shows `Routing models/<id> to …`. To undo, remove the file or unset the variables; Antigravity returns to normal sign-in.

## Troubleshooting

| Symptom | Cause |
|---|---|
| `UNAUTHENTICATED (code 401)` | Wrong or missing `AGY_LLM_GATEWAY_API_KEY`; regenerate with `enterprise-config`. |
| 404 / model not recognized | The model id is not configured in ARA or missing from `AGY_LLM_GATEWAY_MODELS`. |
| Sign-in prompt | `AGY_LLM_GATEWAY_URL` is not set in that process, or the admin file is unreadable. |
| x509 errors | Only relevant for an HTTPS gateway; set `AGY_LLM_GATEWAY_CA_CERT`. |

Google's guide describes an HTTPS URL. In the recorded test, `agy` 1.5.27 accepted `http://127.0.0.1` on loopback; other versions may not. ARA does not ship TLS: if you need HTTPS, put a reverse proxy you control in front and never expose the gateway beyond loopback without one.

## Evidence (2026-12-09, fixture)

The official `agy` 1.5.27 Linux binary was downloaded from Google's installer manifest and verified with its `sha512`. The whole run used a loopback-only network namespace and a temporary `HOME`. Chain: `agy --print 'hello fixture' --model smoke` → ARA main `--enterprise-gateway` → local fake OpenAI-style provider.

- Correct key: exit code 0, printed `fixture-pong`. ARA log: `Routing models/smoke to openai (isStream: true)`, `first token 18 ms`.
- Wrong key: exit code 3, `UNAUTHENTICATED (code 401): Invalid or missing ARA gateway API key.`
- The provider received only `Bearer fake-provider`; the gateway key was not forwarded.
- Automated: `test/enterprise-gateway.e2e.test.ts` (7 tests). The auth test was verified to fail when the gate is disabled.

A [90-second captioned recording](../site/assets/video/first-reply-90s.webm) of this run is on the website.

**Not proven:** the Antigravity app or IDE ("Connected: Enterprise Gateway"), ACP clients, Windows, macOS, real providers, tools/agent loops, token counting, TLS, telemetry, licensing or billing. Leaving beta and making this the default installer path requires those clean-machine checks first; the matrix is in [ENGINE-COMPATIBILITY.md](ENGINE-COMPATIBILITY.md).
