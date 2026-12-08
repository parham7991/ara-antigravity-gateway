# Part 7 — release and launch plan (pre-execution gate)

This plan predates the increment below. A website deploy or main commit is not a new installer release. No tag, ZIP, public post, contact or financial transaction is authorized by a local draft.

1. Identify exact source commit, release version and CI; compare release archive contents to docs, license, installer and security requirements. Fix reproducible gaps with automated checks, not claims.
2. Build a candidate only under the applicable permission; compute SHA-256 on the exact artifacts and verify after upload. A checksum alone is not an independent signature. Verify signatures separately if adopted.
3. On disposable Windows VMs, test install, permissions, upgrade, fault recovery, unrelated listeners, uninstall and rollback with synthetic data. Review and log cleanup; never use a user's actual PC.
4. Review security, secret handling, known limitations, dependencies, provenance and any private vulnerability channel. List open issues as blockers or explicitly accepted scoped risks.
5. Draft release notes, FAQ, 90-second and longer video scripts, and channel-specific copy. Do not record private information, imply official vendor affiliation, guarantee compatibility, or publish automatically.
6. Define opt-in research and KPIs with sources and baseline, not invented outcomes. Evaluate support/hosted service privacy, budget and operational capability before promising anything.
7. Record an explicit release decision and owner, valid approvals, artifact identity, verification, rollback and stop criteria. An unverified gate prevents a readiness claim.
