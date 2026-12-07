import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');
describe('engine compatibility disclosures', () => {
  it('links bilingual guidance from quickstarts', () => {
    expect(read('docs/QUICKSTART.md')).toContain('ENGINE-COMPATIBILITY.md');
    expect(read('docs/QUICKSTART.fa.md')).toContain('ENGINE-COMPATIBILITY.fa.md');
  });
  it('distinguishes main fixes from the old release and explains rate-limit and budget boundaries', () => {
    const en = read('docs/ENGINE-COMPATIBILITY.md');
    const fa = read('docs/ENGINE-COMPATIBILITY.fa.md');
    for (const text of [en, fa]) {
      expect(text).toContain('v3.7.0');
      expect(text).toContain('main');
      expect(text).toContain('Retry-After');
      expect(text).toContain('hardStop');
      expect(text).toContain('429');
      expect(text).toContain('502');
    }
    expect(en).toContain('not a guaranteed bill cap');
    expect(fa).toContain('سقف قطعی هزینه نیست');
  });
});
