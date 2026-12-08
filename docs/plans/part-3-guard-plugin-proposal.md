# Guard extensions — design proposal, not implemented

## Scope and decision

The existing rule-based command brake is not a sandbox and does not intercept every action; hook failure can be fail-open, and a recently seen hook suppresses the gateway response brake for 30 minutes. See `docs/TRUST.md`. There is no supported third-party plugin execution or marketplace in this proposal. A plugin API must not be marketed as a security boundary before independent isolation and threat-model testing.

## Threat model and required properties

Third-party plugins, their dependencies, configuration and inputs are untrusted. Risks include access to provider/API keys or private prompts, filesystem/network exfiltration, tampered package updates, denial of service, malicious policy decisions, tool name spoofing and unsafe parse/Unicode handling. In-process Node modules have the gateway's authority and are **not isolated**; signatures alone establish provenance, not safety. A local same-user attacker remains outside the protective boundary of basic file permissions.

A candidate system must provide, before loading untrusted code:

1. An explicit trust and permission model; no automatic plugin downloads or remote policy updates. Install, update and removal require explicit user action, version pinning, checksum, origin and auditable rollback.
2. A demonstrably isolated execution boundary on each supported OS (dedicated restricted process/OS sandbox where available) with denied-by-default filesystem, network and environment access, documented resource/timeout limits and a minimal structured IPC protocol. If isolation is unavailable, do not run untrusted plugins; a mock worker is not proof of isolation.
3. A versioned, schema-validated input and response contract containing only the minimum action metadata required for evaluation. Do not send credentials, raw conversation or file content by default. Define explicit consent for each additional field.
4. Policy composition where `deny` dominates `ask`, `ask` dominates `allow`, no extension can weaken an existing deny, and an invalid/crashed/timed-out plugin is reported as unavailable rather than silently advertised as protection. Actual failure policy for the product must be chosen per threat and availability context; avoid asserting fail-closed coverage for paths outside the engine.
5. A transparent offline rule simulator; timeout, malformed responses, conflicting results, concurrent evaluation, cancellation, version mismatch, rollback, crash and malicious input test fixtures. Logs redact payloads and secrets, and monitoring shows when protection is degraded without claiming security certification.

## Candidate contract (illustrative, not an API promise)

`evaluate({protocolVersion, requestId, toolName, actionMetadata}) -> {requestId, decision: allow|ask|deny, reasonCode}`. Output must not include arbitrary executable code. Limits, path normalization, identity, ordering, trust and disclosure need review before implementation. An integration test suite would use fake child processes and synthetic secrets, verify denied network/filesystem at the OS level, and test real platform-specific process isolation; unit mocks alone do not establish confinement.

## Release gates

External security review, platform threat models, reproducible sandbox tests, consent UX, migration/rollback, privacy documentation, support ownership, and a release-specific compatibility matrix. Until these gates are met, retain the built-in rule configuration and treat community contributions as reviewed source/fixtures, not dynamically loaded executable plugins.
