import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

it('includes portable documentation in the npm package and tests a packaged CLI on macOS', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(pkg.files).toContain('docs/PORTABLE-CLI.md');
  expect(pkg.files).toContain('docs/PORTABLE-CLI.fa.md');
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  expect(ci).toContain('macos-latest');
  expect(ci).toContain('npm pack');
  expect(ci).toContain('portable-cli-smoke.cjs');
  expect(ci).toContain('npx --offline');
});
