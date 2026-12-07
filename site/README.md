# gateway.aratm.tech

The project website. Static HTML, CSS and JavaScript with self-hosted fonts.

- `index.html`: English page. `fa/index.html`: Persian page.
- `tools/build-pages.py`: the shared source of both HTML pages; run `python3 site/tools/build-pages.py` after editing it.
- `assets/site.css`, `assets/site.js`: page styles and behaviour.
- `assets/kit/`: design system derived from Taste Skill, under the MIT licence in `assets/kit/LICENSE`.
- `assets/brake-rules.js`: generated from `src/gateway/commandGuard.ts` by `tools/export-rules.cjs`, so the brake demo uses the gateway's rules. The Pages workflow regenerates it.

Local preview:

```bash
python3 site/tools/build-pages.py
cd site && python3 -m http.server 8080
```

Deployed by `.github/workflows/pages.yml` to GitHub Pages; custom domain in `CNAME`.
