# Portable CLI for macOS and Linux — experimental, from source

This is a **standalone local gateway**, not an Antigravity desktop installer, macOS app bundle or a verified desktop integration. It does not add models to the Antigravity picker or configure a client. The desktop patching commands `install`, `uninstall`, and `repair` are Windows-only and deliberately refuse to run on macOS/Linux. API compatibility depends on the client; see [engine compatibility](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/ENGINE-COMPATIBILITY.md) in the repository. No native desktop, provider, signing, notarization or clean physical Mac test is implied by this guide.

## Build from a trusted checkout

Requires Git, a supported Node runtime (18.17+; CI tests Node 20 and 22), npm, and network access for dependencies. Development dependencies may require newer Node than the runtime: use Node 20 or 22 to build. ARA is independent of Google. Start from a reviewed checkout of the desired commit:

```sh
git clone https://github.com/parham7991/ara-antigravity-gateway.git
cd ara-antigravity-gateway
npm ci
npm run build
node bin/ara.js version
node bin/ara.js start --port 50999
```

Keep that terminal open. The dashboard is `http://127.0.0.1:50999/dashboard` on the same machine. In another terminal in the same checkout:

```sh
node bin/ara.js status --port 50999
node bin/ara.js stop --port 50999
```

Alternatively stop the foreground process with Ctrl+C. Choose an unused port; do not stop unrelated programs to free it. The identifying health/shutdown protocol is not authentication against a malicious local process. This gateway is intended for loopback, not exposure to an untrusted network.

## Connect the Antigravity CLI (Enterprise Gateway mode, experimental)

The standalone gateway can serve the official Antigravity CLI (`agy`) through Google's documented Enterprise Gateway settings, without modifying Antigravity:

```sh
node bin/ara.js start --enterprise-gateway --port 50999      # terminal 1
node bin/ara.js enterprise-config --out ./ara-enterprise-gateway --port 50999
source ./ara-enterprise-gateway/gateway.env && agy -p "hello" --model <your-model-id>
```

This was verified only with `agy` 1.5.27 on Linux x64 against a local fake provider; macOS and the Antigravity app/IDE are not verified. Full steps and limits: [Enterprise Gateway](ENTERPRISE-GATEWAY.md).

## Release asset

Releases since v3.8.0 attach `ara-antigravity-gateway-<version>-cli-experimental.tgz`, covered by `SHA256SUMS` ([v3.8.0](https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.8.0)). It is the same npm tarball as below, smoke-tested in CI, and **not** published to the npm registry. v3.7.0 and older have no such asset. Install it with `npx --package=./<file>.tgz ara version` after verifying the checksum.

## Local `npx` package (not published)

You can create and use an **unpublished local** npm tarball; it includes the built CLI and instructions, not `node_modules`. From the built checkout:

```sh
npm pack
# Replace with the actual absolute path printed by npm pack; do not use a public package name.
npm_config_ignore_scripts=true npx --yes --package="/absolute/path/to/ara-antigravity-gateway-3.8.0.tgz" ara version
npm_config_ignore_scripts=true npx --yes --package="/absolute/path/to/ara-antigravity-gateway-3.8.0.tgz" ara start --port 50999
```

`npx` may download runtime dependencies from the npm registry and use its cache; review the package and dependencies before use. An existing public package, if any, is not represented as this checkout. The version in the filename is package metadata, **not** evidence that a matching release was published. No binary signature is provided. Check the printed filename if the package version changes.

## Data, costs and removal

By default configuration, logs and key material live under `~/.ara/gateway`; starting can import legacy config from `~/.gemini/antigravity` when corresponding ARA files are absent. Back up and inspect data before starting or removing anything. Hosted providers receive prompts and may charge for requests; the dashboard provider test is a real request. Encryption uses a local keyring and does not protect against malware with the same user access; on main the Unified API key is stored encrypted, and older plaintext keys can be migrated with `ara keyring protect` ([key protection](KEY-PROTECTION.md)). Never paste keys into issues or share unredacted logs. See the repository's trust/security docs.

Stop the gateway first. Deleting a source checkout or npm tarball does **not** delete `~/.ara/gateway`, any npm cache, or legacy data. Remove those separately only after reviewing/backing up what you want to keep; no automatic uninstall is provided for this standalone mode. Never run the Windows patch uninstall on macOS/Linux.
