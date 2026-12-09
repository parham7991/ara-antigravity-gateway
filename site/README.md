# antigravity-gateway.aratm.tech

The project website. Static HTML, CSS and JavaScript with self-hosted fonts. Trust pages disclose that the separate Unified API key is plaintext and distinguish current main from the unchanged released ZIP.

- `index.html`: English page. `fa/index.html`: Persian page.
- `tools/build-pages.py`: the shared source of both HTML pages; run `python3 site/tools/build-pages.py` after editing it.
- `assets/site.css`, `assets/site.js`: page styles and behaviour.
- `assets/hero-3d.js`: the procedural Three.js route illustration. It pauses offscreen/in background, respects reduced motion and falls back to inline SVG when WebGL is unavailable.
- `assets/vendor/three/`: self-hosted Three.js r176 (MIT, licence included). No third-party runtime CDN is needed.
- `assets/kit/`: design system derived from Taste Skill, under the MIT licence in `assets/kit/LICENSE`.
- `assets/brake-rules.js`: generated from `src/gateway/commandGuard.ts` by `tools/export-rules.cjs`, so the brake demo uses the gateway's rules. The Pages workflow regenerates it.

Local preview:

```bash
python3 site/tools/build-pages.py
cd site && python3 -m http.server 8080
```

Deployed by `.github/workflows/pages.yml` to GitHub Pages; custom domain in `CNAME`.

## Optional browser smoke check

`python3 site/tools/qa-website.py` runs a local-only check using separately installed Python Playwright and a compatible browser; set `ARA_QA_BROWSER=firefox` or `webkit` for those engines (default `chromium`); these optional tools are not project npm dependencies or part of CI. If a Chromium executable is already available, set `CHROMIUM_PATH` to its path. The CI/container-specific environment variable `CHROMIUM_NO_SANDBOX=1` disables the browser sandbox and should only be used inside an appropriate isolated container, not on a normal workstation.

The script checks selected EN/FA responsive interactions, offline demo, manual first-run milestone controls (including independence and reset on reload), missing rules, no JavaScript, reduced-motion preference and 3D fallbacks. The milestone statuses are user-marked only; the demo cannot verify a real installation. It also enforces a **local cold-load budget** for the main document and its resource timing entries: <=1,600,000 decoded bytes and <=30 resources at 1440×900 before interacting with the lazily embedded demo. This is not a compressed transfer budget, real-world timing target, full accessibility/security audit or a substitute for other browsers and real devices. Browser cache, iframe loads, service worker behavior and production hosting can differ. See the [Part 5 evidence](../docs/plans/part-5-website-baseline.md).

Website deployment is separate from the Windows installer. If the Pages deploy step fails after a successful build/upload, the live site may still show an older version; check the workflow result and the served pages rather than assuming deployment succeeded.
