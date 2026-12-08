# Part 5 — site and brand baseline

The user-facing numbering is Part 5 for website/brand and Part 6 for community. The existing `interactive-website-plan.md` is historical work, not proof of current release compatibility. Existing brand identity, generated site and interactive demo are already implemented; the current increment assesses and improves them rather than starting from a blank page.

## Initial findings

- `site/tools/build-pages.py` generates both languages and trust pages; `site/tools/build-demo.cjs` builds an isolated dashboard preview from main; `.github/workflows/pages.yml` verifies generated pages and demo before deploy. Existing tests inspect selected trust claims and CSP/sandbox, not every interaction or browser.
- The desktop guard menu still promised a spending stop, specific prompt/cache savings and a guaranteed language outcome, contradicting the more cautious budget and guard documentation. Metadata named providers as though compatibility were certain, and the install summary said Node 18 rather than the declared 18.17 minimum. The FAQ also promised an answer would be added for each issue. The terminal illustration was not labelled as sample output.
- The browser brake tester `site/assets/site.js` uses an empty array if its exported rule script is missing, which can report that the command runs without a stop even though no rule was checked. Its normal verdicts also imply real runtime execution rather than a limited simulation. Test the failed-data condition and correct the interface without treating the result as a safety guarantee.
- Brand identity, palette, fonts and image disclosures are documented in `site/BRAND.md`. Design, browser, real device, network/performance and accessibility claims require fresh scoped evidence; trademark clearance is not established.

## Known gates

New acceptance results will be recorded with the tool, scope and limitations. A synthetic browser run is not a real user study, live provider verification or complete accessibility/security audit. The published ZIP remains v3.7.0; website deployment is not a new installer release.

## First implemented increment

- Risky navigation and search/social metadata claims are now conditional; navigation no longer suggests a guaranteed cost cap or fixed savings. Node minimum is correctly stated as 18.17, and the v3.7.0 port/listener hazard is called out at the install steps. The terminal illustration is explicitly example output; the FAQ no longer promises issue responses. Neither text nor demo proves actual vendor/model support.
- With a missing, empty or malformed exported rule set, the tester now reports unavailable rather than an unexamined "safe" result. A match or non-match is labelled as a simulation, not proof of actual execution or safety. Unit tests were observed failing first and passing after the correction. A valid-looking but incomplete or maliciously modified rule set is not detected by these checks; deployment derives rules from source and the simulation is not a security control.
- Added a no-JavaScript navigation fallback and localized the dynamic Persian submenu control. The static 3D fallback was checked by blocking the 3D module and separately by denying WebGL. The demo is the already-existing source preview with synthetic backend, sandbox and CSP; no change to actual gateway or a release was made.
- Optional reproducible smoke script: `site/tools/qa-website.py` (Python Playwright and compatible Chromium installed separately). In headless Chromium on Linux, EN/FA at 320, 768 and 1440 px passed selected route-keyboard, mobile navigation, rule tester, demo add-panel and overflow checks. On 390 px, both languages passed missing rules, no-JavaScript fallback, reduced-motion preference, blocked 3D module and WebGL-unavailable fallback. External requests were blocked; zero attempts were observed in these specific flows. This is not exhaustive browser, network or security verification.

## Initial performance and accessibility measurements

- Working budget for the **top-level document and its resource timing entries** at 1440×900 before intentionally loading the lazy demo: at most 1,600,000 decoded bytes and 30 resources. One cold-cache, unthrottled localhost Chromium run: EN 1,352,885 resource bytes + 34,825 document bytes, 27 resources; FA 1,352,885 + 40,625 bytes, 27 resources. Navigation timings in that run were EN DOMContentLoaded 338 ms / load 359 ms and FA 349 / 367 ms. These local observations exclude iframe resource timing, are not compressed transfer size or real-world performance, and are not stable performance guarantees. Budget and reproducible script are documented in `site/README.md`.
- A mathematical check of selected design token pairs only (foreground/background) gives `#112531/#f5f8fa` 14.77:1, `#4d626c/#f5f8fa` 6.00:1, `#ffffff/#086e78` 5.98:1, `#63e5da/#091621` 11.97:1 and `#072b30/#63e5da` 9.84:1. Actual components may use opacity, gradients, other colors or states and have **not** all been audited.
- Lighthouse, Firefox, WebKit/Safari, actual mobile devices, screen readers, full keyboard traversal and comprehensive WCAG/contrast review remain **open**. The current check does not establish interoperability, legal compliance, site security or a real-user acceptance outcome.

- Full workspace suite after initial changes: 1087 tests passed and 9 skipped; typecheck, build and generated-site/demo/rule determinism succeeded. Later install-copy changes passed the focused 20-test suite and browser smoke; CI checks the final commit.

## Follow-up: source dashboard in the demo

Live-site review found that the actual embedded main-source dashboard still described language detection, fallback and the daily budget in overly definite terms. The underlying dashboard text and regenerated demo were updated in both languages, without changing engine behavior; budget wording explicitly says it is off by default and not a billing cap, and free-looking model labels do not promise price. A new test failed on the old demo and passed after regeneration. This only addresses selected statements, not every claim in the dashboard. The published v3.7.0 ZIP remains unchanged.

After this follow-up, the complete local suite passed **1088 tests, 9 skipped**; typecheck/build, generator determinism and the scoped Chromium smoke passed. The previous local timing sample remains an example, not an invariant or internet benchmark.

## Follow-up: cross-engine checks and Firefox form restoration

The reproducible `site/tools/qa-website.py` now accepts `ARA_QA_BROWSER=chromium|firefox|webkit`. Linux headless Chromium 159.0.8154.6, Playwright Firefox 159.0 and Playwright WebKit 27.2 each passed the same scoped EN/FA checks at 320, 768 and 1440 px: keyboard-selected routing, menu, simulated brake, sandboxed demo, manual milestone independence/reset and no top-level horizontal overflow. Both languages also passed the missing-rule, no-JS, reduced-motion and selected WebGL/3D fallback scenarios at 390 px. External requests were blocked; none occurred in these tests. Firefox's normal run used the 3D fallback in this headless environment. WebKit here is Playwright's Linux engine, not macOS Safari or an actual mobile device.

The first Firefox run exposed that a browser can restore a form selection on reload despite no app persistence, contradicting the progress panel's reset claim; the new fail-first assertion and browser rerun verify reset on `pageshow`. An attempt to run three full browser instances in parallel exceeded the container's resources/time limit; each was rerun serially and passed. Lighthouse installation did not complete within its time limit, so no Lighthouse score is claimed. Real screen readers, full WCAG audit, physical mobile devices and production performance are still open. Browser installation required sandbox-only system libraries and is not part of the project or the user's PC.
