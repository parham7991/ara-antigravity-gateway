import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function tester(lang: 'en' | 'fa', brake?: object, input = 'git push --force origin main') {
  const elements: Record<string, any> = {};
  for (const id of ['cmdIn', 'chips', 'verdict', 'vTitle', 'vWhy', 'vRule', 'prompt', 'cmdLabel']) {
    elements[id] = { value: '', textContent: '', className: '', innerHTML: '', dataset: {}, addEventListener() {}, classList: { toggle() {} }, setAttribute() {} };
  }
  elements.cmdIn.value = input;
  const document = { documentElement: { lang }, querySelector: (s: string) => elements[s.slice(1)] || null, querySelectorAll: () => [] };
  const window = brake ? { ARA_BRAKE: brake } : {};
  runInNewContext(readFileSync('site/assets/site.js', 'utf8'), { document, window, navigator: {}, setTimeout });
  return elements;
}
const rule = { id: 'fixture', kind: 'cmd', re: 'git push', flags: 'i', why: 'fixture rule', safeWipe: false };

describe('website brake simulation fails safely', () => {
  it.each(['en', 'fa'] as const)('shows unavailable, not a safe/allowed verdict, without rules in %s', lang => {
    const ui = tester(lang);
    expect(ui.verdict.className).not.toContain('is-ok');
    expect(ui.vTitle.textContent).toMatch(lang === 'fa' ? /در دسترس نیست/ : /unavailable/i);
    expect(ui.vWhy.textContent).toMatch(lang === 'fa' ? /نتیجه/ : /result/i);
  });
  it('shows unavailable with an empty rule set', () => {
    const ui = tester('en', { rules: [] });
    expect(ui.vTitle.textContent).toMatch(/unavailable/i);
  });
  it('describes no match without claiming the input is safe', () => {
    const ui = tester('en', { rules: [rule] }, 'synthetic-input');
    expect(ui.vTitle.textContent).toBe('No built-in rule matched');
    expect(ui.vWhy.textContent).toMatch(/does not guarantee safety/i);
  });
  it('shows unavailable when a rule cannot be parsed, rather than checking only a subset', () => {
    const ui = tester('en', { rules: [rule, { ...rule, id: 'bad', re: '[' }] });
    expect(ui.verdict.className).not.toContain('is-ok');
    expect(ui.vTitle.textContent).toMatch(/unavailable/i);
  });
  it('describes a matched rule as a simulation rather than a guaranteed prompt', () => {
    const ui = tester('en', { rules: [rule] });
    expect(ui.vTitle.textContent).toMatch(/match/i);
    expect(ui.vTitle.textContent).not.toMatch(/asks you first/i);
  });
});
