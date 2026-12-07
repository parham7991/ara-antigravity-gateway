# ARA Gateway — visual identity

**Idea:** Your models. Your rules. Inside Antigravity. A local-first route between models and the developer, with the user in control.

## Visual language

- **Midnight** `#091621` — navigation, hero and closing; the calm technical foundation.
- **Signal** `#63E5DA` — primary action and the defining brand accent, on midnight or dark ink.
- **Deep teal** `#086E78` — actions on light surfaces.
- **Cloud** `#F5F8FA` — long-form reading surface.
- **Ink** `#112531` and **muted** `#4D626C` — text on Cloud.
- **Route panel** `#102C3C`, with blue/teal layers — a conceptual illustration, not a product screenshot.

Keep the existing ARA mark. Use the accent intentionally: calls to action, emphasis and route signals rather than every element. Pair a dark introductory canvas with readable light product sections. Show actual product screenshots when discussing functionality; the stack is a metaphor, not a live system diagram.

## Typography & interaction

Self-host Onest for Latin, Vazirmatn for Persian and JetBrains Mono for technical labels. Persian runs RTL and embedded Latin uses `bdi`. Use visible keyboard focus, minimum 44px controls, high-contrast text, reduced motion and a static illustration fallback. Pause the 3D scene when offscreen or the tab is hidden.

## Design research

UI/UX Pro Max (nextlevelbuilder/ui-ux-pro-max-skill, revision `c07c6f5`) informed the developer-tool dark palette and accessibility checklist. Its generated generic green/FAQ/brutalist recommendations were adapted to the existing ARA teal identity and the actual product; it is design guidance, not a runtime dependency.

## Maintenance

Edit page structure and palette in `tools/build-pages.py`, then run `python3 site/tools/build-pages.py`. The social card `assets/og.png` can be regenerated with `python3 site/tools/make-og.py` on a machine with Pillow and DejaVu Sans installed. Keep its text, domain and color choices aligned with the live page.
