# gateway.aratm.tech

The project website. Plain HTML, CSS and JS, no build step and no external requests (fonts are self-hosted).

- `index.html`: the page, English and Persian in one file (`.en` / `.fa`).
- `assets/site.css`, `assets/site.js`: styles and behaviour.
- `assets/brake-rules.js`: generated from `src/gateway/commandGuard.ts` by `tools/export-rules.cjs`, so the "try the brake" box runs the gateway's real rules. The Pages workflow regenerates it on every deploy.

Local preview:

```bash
npm run build && node site/tools/export-rules.cjs
cd site && python3 -m http.server 8080
```

Deployed by `.github/workflows/pages.yml` to GitHub Pages, custom domain in `CNAME`.
