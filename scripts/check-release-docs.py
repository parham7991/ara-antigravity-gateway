#!/usr/bin/env python3
"""Heuristic offline check of relative Markdown links in a staged release."""
import re
import sys
from pathlib import Path
from urllib.parse import unquote


def main(root: Path) -> int:
    root = root.resolve(strict=True)
    files = [root / f for f in ('README.md', 'README.fa.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CONTRIBUTING.fa.md', 'ROADMAP.md')]
    files += sorted((root / 'docs').rglob('*.md')) if (root / 'docs').is_dir() else []
    failures = []
    checked = 0
    for file in files:
        if not file.is_file():
            failures.append(f'Missing expected document: {file.relative_to(root)}')
            continue
        text = file.read_text(encoding='utf-8')
        for match in re.finditer(r'\]\(([^)]+)\)', text):
            raw = match.group(1).split()[0].strip('<>')
            href = unquote(raw.split('#', 1)[0])
            if not href or re.match(r'^[a-z][a-z0-9+.-]*:', href, re.I):
                continue
            if href.startswith('/') or '{' in href:
                continue  # site-root and template references need separate review
            checked += 1
            dest = (file.parent / href).resolve()
            if not dest.is_relative_to(root) or not dest.exists():
                failures.append(f'{file.relative_to(root)} -> {href}')
    for error in failures:
        print('MISSING', error)
    print(f'Relative links checked: {checked}; missing: {len(failures)} (heuristic, anchors/external links not verified).')
    return int(bool(failures))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: check-release-docs.py STAGED_ROOT')
    raise SystemExit(main(Path(sys.argv[1])))
