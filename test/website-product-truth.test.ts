import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('website first-impression claims', () => {
  it('avoids unconditional nav and metadata claims in both languages', () => {
    const en = readFileSync('site/index.html', 'utf8');
    const fa = readFileSync('site/fa/index.html', 'utf8');
    for (const phrase of ['Stops spend at your limit', '48% smaller instructions', 'Cached input up to 90% off', 'No Arabic answers to Persian']) expect(en).not.toContain(phrase);
    for (const phrase of ['مصرف را سر سقف نگه می‌دارد', 'دستورالعمل ۴۸٪ کوتاه‌تر', 'ورودی کش‌شده تا ۹۰٪ ارزان‌تر', 'جواب عربی به سؤال فارسی نه']) expect(fa).not.toContain(phrase);
    expect(en).toContain('Node.js 18.17 or newer');
    expect(fa).toContain('۱۸٫۱۷');
    // The node.exe warning concerns the v3.7.0 installer: required while that is
    // the latest published release (site/release.json), forbidden afterwards.
    const released = JSON.parse(readFileSync('site/release.json', 'utf8')).version;
    if (released === '3.7.0') {
      expect(en).toContain('installer can terminate an unrelated listener named node.exe');
      expect(fa).toContain('listener نامرتبط با نام node.exe');
    } else {
      expect(en).not.toContain('node.exe');
      expect(fa).not.toContain('node.exe');
      expect(en).toContain(`Latest release ${released}`);
    }
    expect(en).toContain('EXAMPLE OUTPUT');
    expect(fa).toContain('خروجی نمونه');
  });
});

it('localizes the generated navigation expansion control', () => {
  const nav = readFileSync('site/assets/kit/system.js', 'utf8');
  expect(nav).toContain("document.documentElement.lang === 'fa'");
  expect(nav).toContain('نمایش پیوندهای');
});

it('has a no-JavaScript navigation fallback in both languages', () => {
  for (const file of ['site/index.html', 'site/fa/index.html']) {
    const html = readFileSync(file, 'utf8');
    expect(html).toContain('class="nojs-nav"');
    expect(html).toContain('<noscript><nav');
  }
});

it('keeps the source dashboard preview conditional about routing, language and budget', () => {
  const demo = readFileSync('site/demo/index.html', 'utf8');
  for (const old of ['Failed requests move to the next good model', 'Language guard: no Arabic answers to Persian', 'over the limit, work moves to a free model', 'درخواست‌های ناموفق به مدل سالم بعدی می‌روند', 'محافظ زبان: جواب عربی به سؤال فارسی نه', 'بعد از سقف، کار به مدل رایگان می‌رود']) expect(demo).not.toContain(old);
  expect(demo).toContain('not a billing cap');
  expect(demo).toContain('تضمین سقف صورتحساب نیست');
});

it('does not present a recently seen hook event as a live health check', () => {
  for (const file of ['src/gateway/dashboardPage.ts', 'site/demo/index.html']) {
    const text = readFileSync(file, 'utf8');
    expect(text).toContain('Hook seen recently');
    expect(text).toContain('not a health check');
    expect(text).toContain('هوک اخیراً دیده شد');
    expect(text).toContain('بررسی سلامت نیست');
    expect(text).not.toContain("hookOn: 'hook live'");
    expect(text).not.toContain("hookOn: 'هوک فعال'");
  }
});

it('does not promise universal Unified API client or model compatibility', () => {
  for (const file of ['src/gateway/dashboardPage.ts', 'site/demo/index.html']) {
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain('Use all your models from Claude Code or any Anthropic-compatible tool');
    expect(text).not.toContain('نام مدل‌های Claude خودکار به بهترین مدل شما هدایت می‌شوند');
    expect(text).toContain('Images become text placeholders');
    expect(text).toContain('تصویرها به متن جایگزین تبدیل می‌شوند');
  }
});

it('does not report unified-key rotation success on an HTTP failure', () => {
  const text = readFileSync('src/gateway/dashboardPage.ts', 'utf8');
  expect(text).toContain("if (!r.ok) throw new Error('rotation failed')");
  expect(text).toContain("toast(t('keyStoreError'), 'bad')");
  expect(text).toContain("gwKey.value = ''; gwSnippet.value = ''");
});
