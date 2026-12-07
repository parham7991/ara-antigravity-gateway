import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const demoScript = readFileSync('site/tools/demo-backend.js', 'utf8');
function demo() {
  const location = { href: 'https://example.test/demo/?lang=en', origin: 'https://example.test', search: '?lang=en' };
  const window: Record<string, unknown> = {};
  runInNewContext(demoScript, { window, location, URL, URLSearchParams, Response, document: { addEventListener() {} } });
  return window.fetch as (url: string, options?: object) => Promise<Response>;
}
const post = (data: object) => ({ method: 'POST', body: JSON.stringify(data) });

describe('isolated website dashboard preview', () => {
  it('handles sample models and switches only in memory', async () => {
    const fetch = demo();
    expect((await (await fetch('/api/models')).json()).models).toHaveLength(3);
    await fetch('/api/models', post({ id: 'demo-model', apiKey: 'must-not-be-kept' }));
    const models = (await (await fetch('/api/models')).json()).models;
    expect(models).toHaveLength(4);
    expect(JSON.stringify(models)).not.toContain('must-not-be-kept');
    await fetch('/api/router/toggle', post({ enabled: false }));
    expect((await (await fetch('/api/router/status')).json()).autoRouter).toBe(false);
    await fetch('/api/guards', post({ commandBrake: false }));
    expect((await (await fetch('/api/guards')).json()).settings.commandBrake).toBe(false);
    expect((await (await demo()('/api/models')).json()).models).toHaveLength(3);
  });
  it('refuses unknown and external endpoints', async () => {
    const fetch = demo();
    expect((await fetch('https://outside.test/api/models')).status).toBe(403);
    expect((await fetch('/api/not-supported', post({}))).status).toBe(403);
  });
  it('embeds an isolated frame with a restrictive offline policy', () => {
    const page = readFileSync('site/index.html', 'utf8');
    const dashboard = readFileSync('site/demo/index.html', 'utf8');
    expect(page).toContain('sandbox="allow-scripts allow-modals"');
    expect(page).not.toContain('allow-same-origin');
    expect(dashboard).toContain("connect-src 'none'");
    expect(dashboard).toContain("form-action 'none'");
    expect(dashboard).toContain("default-src 'none'");
  });
});
