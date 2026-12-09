import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const files = [
  'CONTRIBUTING.md', 'CONTRIBUTING.fa.md', 'ROADMAP.md',
  'docs/STARTER-TASKS.md', 'docs/STARTER-TASKS.fa.md',
  'docs/ARCHITECTURE.md', 'docs/ARCHITECTURE.fa.md', 'docs/BENCHMARK.md', 'docs/BENCHMARK.fa.md',
  '.github/ISSUE_TEMPLATE/bug_report.md', '.github/ISSUE_TEMPLATE/feature_request.md',
  '.github/pull_request_template.md',
  'docs/plans/برنامه-پارت-۶-جامعه-مستندات-و-مشارکت.md',
  'docs/plans/part-6-community-baseline.md',
];
const read = (file: string) => fs.readFileSync(file, 'utf8');

describe('community documentation', () => {
  it('resolves relative document links from each document', () => {
    for (const file of files) {
      const text = read(file);
      for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
        const href = match[1].split('#')[0];
        if (!href || /^(?:https?:|mailto:)/i.test(href)) continue;
        expect(fs.existsSync(path.resolve(path.dirname(file), decodeURIComponent(href))), `${file}: ${href}`).toBe(true);
      }
    }
  });
  it('keeps the two developer guides safe and distinguishes release from main', () => {
    for (const file of ['CONTRIBUTING.md', 'CONTRIBUTING.fa.md']) {
      const text = read(file);
      for (const item of ['npm ci', 'npm run typecheck', 'npm test', 'npm run build', 'install.bat', '3.7.0', 'Security']) expect(text, `${file}: ${item}`).toContain(item);
      expect(text).toMatch(/20 (?:and|و) 22/);
      expect(text).toContain('test/engine-compatibility.test.ts');
    }
  });
  it('does not demand raw logs in the public bug template', () => {
    const bug = read('.github/ISSUE_TEMPLATE/bug_report.md');
    expect(bug).toContain('redacted');
    expect(bug).toContain('Do not paste full doctor output or logs');
    expect(bug).toContain('Gateway: release/tag or main commit');
    expect(bug).not.toContain('paste the output here');
  });
  it('preserves release history while marking current changes unreleased', () => {
    const history = read('CHANGELOG.md');
    expect(history.indexOf('## Unreleased')).toBeGreaterThan(-1);
    expect(history.indexOf('## Unreleased')).toBeLessThan(history.indexOf('## [3.7.0]'));
    expect(history).toContain('not in the existing `v3.7.0` Windows ZIP');
  });
  it('keeps the architecture conservative about recovery and browser origin', () => {
    const arch = read('docs/ARCHITECTURE.md');
    expect(arch).toContain('not** one atomic transaction');
    expect(arch).toContain('absent Origin is permitted');
    expect(arch).not.toContain('If any rename fails, the previous archive is put back');
  });
});
