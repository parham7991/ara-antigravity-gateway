# Starter task proposals

[فارسی](STARTER-TASKS.fa.md) · [Contributing](../CONTRIBUTING.md)

These are scoped ideas, **not GitHub issues, assignments or promises of review**. Check existing work and discuss scope before starting. Use synthetic data; make no public security report with exploit details.

1. **Add a provider-response fixture.** In `test/first-run.test.ts`, add one synthetic test for an unfamiliar or empty provider text shape and assert the existing result honestly reports an inconclusive failure. Do not add keys or hit a vendor. Run `npx vitest run test/first-run.test.ts` and `npm run typecheck`. If the expected behavior is ambiguous, propose a contract before changing code.
2. **Expand the safe reporting example.** Add a fictional, redacted non-security reproduction to the bug template and keep English/Persian equivalent. It must contain no actual paths, URLs with credentials or logs. Run `npx vitest run test/community-docs.test.ts` and `git diff --check`.
3. **Improve the architecture map.** Pick one source module in `src/gateway/` and add a concise, evidence-linked explanation to both `docs/ARCHITECTURE.md` and `docs/ARCHITECTURE.fa.md`; distinguish test coverage from a guarantee. Run `npx vitest run test/community-docs.test.ts` and `git diff --check`.

These tasks do not require running installers or modifying a real Antigravity installation. Confirm maintainers agree on scope before submitting a substantive PR.
