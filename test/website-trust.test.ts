import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('public trust disclosures', () => {
  it('distinguishes a local gateway from hosted inference', () => {
    expect(read('README.md')).toContain('hosted providers receive the prompts and context');
    expect(read('README.fa.md')).toContain('سرویس‌دهندهٔ ابری، پرامپت و محتوای ارسالی');
    for (const file of ['docs/TRUST.md', 'docs/TRUST.fa.md']) {
      expect(read(file)).toContain('https://antigravity.google/terms/');
      expect(read(file)).toContain('v3.7.0');
      expect(read(file)).toContain('127.0.0.1');
    }
  });
  it('keeps both trust pages linked and the release/preview distinction visible', () => {
    expect(read('README.md')).toContain('docs/TRUST.md');
    expect(read('README.fa.md')).toContain('docs/TRUST.fa.md');
    expect(read('site/index.html')).toContain('href="trust/"');
    expect(read('site/fa/index.html')).toContain('href="trust/"');
    expect(read('site/index.html')).toContain('downloadable release may look different');
    expect(read('site/fa/index.html')).toContain('نسخهٔ قابل دانلود ممکن است متفاوت باشد');
  });
  it('discloses current key limitations without requiring the implementation to remain vulnerable', () => {
    // README and trust pages keep the v3.7.0 history; the landing pages show it
    // only while v3.7.0 is the latest published release (site/release.json).
    const legacy = JSON.parse(read('site/release.json')).version === '3.7.0';
    for (const file of ['README.md', 'docs/TRUST.md', 'site/trust/index.html']) expect(read(file)).toContain('reversible Base64');
    for (const file of ['README.fa.md', 'docs/TRUST.fa.md', 'site/fa/trust/index.html']) expect(read(file)).toContain('Base64 برگشت‌پذیر');
    if (legacy) {
      expect(read('site/index.html')).toContain('reversible Base64');
      expect(read('site/fa/index.html')).toContain('Base64 برگشت‌پذیر');
    } else {
      expect(read('site/index.html')).not.toContain('reversible Base64');
      expect(read('site/index.html')).toContain('never writes Base64 fallback');
    }
  });
  it('warns about modification and optional budget limitations in both languages', () => {
    expect(read('README.md')).toContain('Disabled by default');
    expect(read('README.fa.md')).toContain('به‌صورت پیش‌فرض خاموش');
    expect(read('site/trust/index.html')).toContain('off by default');
    expect(read('site/fa/trust/index.html')).toContain('پیش‌فرض خاموش');
    for (const file of ['README.md', 'README.fa.md', 'site/index.html', 'site/fa/index.html']) {
      expect(read(file)).toContain('https://antigravity.google/terms/');
    }
  });
  it('distinguishes released IDE settings changes from source manual configuration', () => {
    for (const file of ['README.md', 'docs/TRUST.md', 'site/trust/index.html']) {
      expect(read(file)).toContain('v3.7.0'); expect(read(file)).toContain('manually'); expect(read(file)).toContain('jetski.cloudCodeUrl');
    }
    for (const file of ['README.fa.md', 'docs/TRUST.fa.md', 'site/fa/trust/index.html']) {
      expect(read(file)).toContain('v3.7.0'); expect(read(file)).toContain('دستی'); expect(read(file)).toContain('jetski.cloudCodeUrl');
    }
  });
  it('discloses the hook failure policy and proxy suppression in both languages', () => {
    for (const file of ['docs/TRUST.md', 'site/trust/index.html']) {
      const text = read(file);
      expect(text).toContain('fail-open');
      expect(text).toContain('30 minutes');
      expect(text).toContain('not a health check');
    }
    for (const file of ['docs/TRUST.fa.md', 'site/fa/trust/index.html']) {
      const text = read(file);
      expect(text).toContain('fail-open');
      expect(text).toContain('۳۰ دقیقه');
      expect(text).toContain('بررسی سلامت');
    }
  });
  it('does not reintroduce high-impact unsupported guarantees', () => {
    const en = read('README.md') + read('site/index.html');
    const fa = read('README.fa.md') + read('site/fa/index.html');
    for (const claim of ['Any model inside', '800+ tests', 'passes through unchanged', 'never makes things worse', '1,476 commands']) expect(en).not.toContain(claim);
    for (const claim of ['هر مدلی داخل', 'بدون تغییر عبور می‌کند', 'در چند ثانیه فایل‌های اصلی را برمی‌گرداند']) expect(fa).not.toContain(claim);
  });
});
