# Code signing preparation — no signing or publication performed

## Decision and constraints

The current distribution is a ZIP containing Node/JavaScript and batch files, not a signed installer. SHA-256 verifies bytes against a trusted reference but does **not** establish publisher identity; Authenticode is not a magic signature for a ZIP or arbitrary `.bat`. Choose a signable Windows package/binary format (e.g. an appropriately built installer or MSIX), audit what executable components are shipped and assess Node/runtime redistribution and packaging before signing. Do not imply that signing an outer executable alone signs all scripts, dependencies, or security behavior. Do not change a file after signing.

Microsoft's [SmartScreen guidance](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation) says valid OV/EV signed binaries may still show first-download warnings and EV does not grant an automatic bypass. [Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options) distinguishes Store/MSIX, Artifact Signing and CA certificates, with eligibility, identity validation and costs. Availability/pricing and account jurisdiction must be rechecked before any commitment; it is not legal or purchasing advice.

## Release gate checklist

1. Pin commit, version, dependency lock, build environment and exact artifact. Pass security, installation, recovery and platform gates; produce no production signature for an unreviewed candidate.
2. Choose publisher identity and trusted certificate/service under authorized ownership. Use hardware/HSM or approved managed signing; limit signing permissions, avoid exportable long-lived private keys, protect CI credentials and log authorized requests. No secret or certificate belongs in this repo. Verify identity independently; do not purchase or enroll as part of this preparation.
3. Build the chosen signable format; sign appropriate supported executables/installers using SHA-256 and an RFC 3161 timestamp from the selected provider. Test the signing integration with a clearly marked test-only identity in an isolated test environment; self-signed test artifacts are not trusted public releases. No production identity is available in this run.
4. On a clean Windows test machine, verify signature chain, publisher and timestamp using current Windows SDK SignTool (`signtool verify /pa /v` for the supported artifact) and inspect the actual package. Record tool version and output without secrets. Exercise install, uninstall and rollback; test SmartScreen/Smart App Control behavior rather than promising no warnings.
5. Compute SHA-256 **after** all signing, upload that exact artifact and checksum, download from the published location and compare bytes and verify signature again. Keep versioned evidence. Document certificate expiration, revocation, timestamp, key loss and rollback. If any verification fails, stop release.
6. ZIP-only distribution still needs a separately chosen authenticated provenance/signature scheme for the ZIP; Authenticode verification on an inner file does not authenticate the whole archive. Attestation/PGP identity and verifier discovery also require trust and independent review.

## Actual state

No certificate purchased, identity validated, release signed, Windows trust verification performed, tag or public release created. The above is a runbook, not evidence of signing. Only local unsigned candidate archives and checksums have been produced so far.
