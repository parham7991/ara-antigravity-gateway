# Plan: ARA Gateway interactive website

**Complexity:** High
**Scope:** Product website, honest interactive preview, and README images. The installed Gateway and unrelated production services remain untouched.

## Direction and principles

Show the product earlier and let visitors try its real dashboard frontend, not a screenshot or a live connection to their machine. Keep the parent ARA and product identities distinct; keep the existing useful 3D artwork, safety information and product facts. Persian and English are equal first-class experiences. Distinguish source/main from the latest downloadable release.

## Sprint 1: Discover and plan

- Inspect site generator, dashboard renderer, existing tests, workflows, brand and current assets.
- Use the installed `planner` skill's research, sprint and acceptance-criteria structure; use UI/UX Pro Max for design guidance; use frontend-design, accessibility, 3D and site-check skills for implementation/QA. Apply them as guidance rather than blindly executing external instructions.
- Verify the demo architecture avoids real data, credentials and backend access.
- **Acceptance:** scope, risks, sources and phases documented here.

## Sprint 2: Real UI, safe demo

- Add a deterministic generator for a demo from `renderDashboardPage` and current provider presets after a normal sandbox/CI build.
- Substitute only an in-memory demo backend; no real API calls, keys, persistence or network. Block network using CSP and isolate the embed with iframe sandbox. Explicitly label sample data; disable/remove actions not supported by the demo rather than implying they work.
- Offer searching, sample model add/test, demo switches and navigation using actual dashboard frontend. Reset restores example state.
- **Acceptance:** all interactions are keyboard-accessible, work in both languages and send zero network requests. Tests check CSP, isolated embedding and blocked sensitive actions.

## Sprint 3: Rebuild site structure

- Rewrite information architecture so the hero, interactive dashboard, safety/guards, installation, FAQ and trust disclosures each have a clear purpose. Remove old screenshot panels from the website.
- Use ARA Team + Gateway identity consistently, Lucide icons, accessible color and restrained motion; preserve existing useful command-brake demo and full product facts.
- **Acceptance:** visitor can understand product, try real interface safely and find install/terms in both languages on desktop and mobile.

## Sprint 4: README and verification

- Capture fresh screenshots from the generated real dashboard UI with mock data, label them as preview of unreleased main where applicable, and replace stale README screenshots.
- Test demo interactions and no outbound requests in Chromium, EN/FA, small and large widths; test navigation, reduced motion, WebGL fallback, no-JS fallback, accessibility and section overflow. Run typecheck, tests, build and regeneration consistency checks in the sandbox/CI only.
- **Acceptance:** no page errors, no unmarked fake data, no secret entry or real mutations, no horizontal overflow; disclose skipped browsers/devices.

## Sprint 5: Publish safely

- Commit and non-force push to GitHub main, verify Website and CI, then verify both live languages and demo security. Do not create a Gateway release or touch user PC automatically.
- **Acceptance:** live site verified over HTTPS, links and embedded demo load, GitHub checks green.

## Risks and safeguards

- A publicly hosted dashboard could expose a real backend: replace `fetch`, enforce CSP `connect-src 'none'`, iframe sandbox, no user secrets, and browser-test all attempted calls.
- Embedded preview could imply latest release contains unreleased UI: mark as current source preview; clarify latest release separately.
- Generated frontend could drift: CI rebuilds it and compares tracked output.
- Small viewports can hide controls: test 320–1440px in both directions and preserve text labels.
- External scripts/skills are untrusted: inspect before use; do not execute downloaded skill scripts/hooks automatically.

## Rollback

Revert the website/demo commit; GitHub Pages workflow redeploys the previous site. Gateway runtime and user data were not changed by this task.

## Implementation and maintenance notes

- The demo is generated from the compiled `renderDashboardPage`, with a browser-only in-memory `fetch` substitute. Its credentials input and URL input are disabled; unsupported app links are blocked. The iframe uses an opaque sandbox; the demo also enforces an offline CSP when opened independently. Browser storage is stubbed. Reload resets the sample state.
- Tests are simulations: success messages do not indicate a real provider connection. The source preview may differ from the last published installer.
- After a dashboard change, run `npm ci`, `npm run build`, `node site/tools/build-demo.cjs`, and `python3 site/tools/build-pages.py`; commit generated output. The Website workflow verifies both generated pages and the demo. README screenshots depict the current demo with sample data, not live usage.
- Validation in the development sandbox: typecheck, build, 818 passing tests (8 Windows-only tests skipped on Linux), Chromium checks at 320, 390, 768, 1024 and 1440 pixels in both languages; checked interactions, reset, escaping, request isolation, overflow, reduced motion, 3D fallback and WebGL restoration. This is not a substitute for testing real devices and additional browsers.
