import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

describe('website routing examples', () => {
  it('switches one illustrated scenario at a time without a backend', () => {
    type Button = { attrs: Record<string,string>; selected: boolean; click?: () => void; getAttribute: (key: string) => string; setAttribute: (key: string, value: string) => void; addEventListener: (name: string, fn: () => void) => void; classList: { toggle: (key: string, value: boolean) => void } };
    const buttons: Button[] = ['pin', 'task', 'fallback'].map((route) => {
      const b = { attrs: { 'data-route': route, 'aria-pressed': String(route === 'pin') }, selected: route === 'pin' } as Button;
      b.getAttribute = (key) => b.attrs[key]; b.setAttribute = (key, value) => { b.attrs[key] = value; };
      b.addEventListener = (_name, fn) => { b.click = fn; }; b.classList = { toggle: (_key, value) => { b.selected = value; } };
      return b;
    });
    const panels = ['pin', 'task', 'fallback'].map((route) => ({ hidden: route !== 'pin', getAttribute: () => route }));
    const document = { querySelectorAll: (selector: string) => selector === '[data-route]' ? buttons : panels };
    runInNewContext(readFileSync('site/assets/experience.js', 'utf8'), { document });
    buttons[1].click?.();
    expect(buttons.map((b) => b.attrs['aria-pressed'])).toEqual(['false', 'true', 'false']);
    expect(buttons.map((b) => b.selected)).toEqual([false, true, false]);
    expect(panels.map((p) => p.hidden)).toEqual([true, false, true]);
    buttons[2].click?.();
    expect(panels.map((p) => p.hidden)).toEqual([true, true, false]);
  });
  it('keeps the true dashboard demo sandboxed on both pages', () => {
    for (const page of ['site/index.html', 'site/fa/index.html']) {
      const html = readFileSync(page, 'utf8');
      expect(html).toContain('id="workspace"');
      expect(html).toContain('id="route-lab"');
      expect(html).toContain('id="how-it-works"');
      expect(html).toContain('sandbox="allow-scripts allow-modals"');
      expect(html).not.toContain('allow-same-origin');
    }
  });
});
