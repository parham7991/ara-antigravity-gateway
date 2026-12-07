import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('public trust disclosures', () => {
  it('distinguishes a local gateway from hosted inference', () => {
    const readme = readFileSync('README.md', 'utf8');
    expect(readme).toContain('Hosted providers receive the prompts and context');
    expect(readme).not.toContain("Antigravity only talks to Google's models");
    const persian = readFileSync('README.fa.md', 'utf8');
    expect(persian).toContain('سرویس‌دهندهٔ ابری، پرامپت و محتوای ارسالی');
  });
  it('discloses the reversible key-store fallback on both website pages', () => {
    expect(readFileSync('src/platform/keystore.ts', 'utf8')).toContain("return 'fallback:'");
    expect(readFileSync('site/index.html', 'utf8')).toContain('reversible Base64');
    expect(readFileSync('site/fa/index.html', 'utf8')).toContain('Base64 برگشت‌پذیر');
  });
  it('links to the actual Antigravity terms in both languages', () => {
    for (const file of ['README.md', 'README.fa.md', 'site/index.html', 'site/fa/index.html']) {
      expect(readFileSync(file, 'utf8')).toContain('https://antigravity.google/terms/');
    }
  });
});
