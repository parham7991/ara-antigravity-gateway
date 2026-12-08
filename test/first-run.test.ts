import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildDashboardHtml, normalizeModelInput, testModelConnection } from '../src/gateway/dashboard';

const read = (file: string) => readFileSync(file, 'utf8');
afterEach(() => vi.unstubAllGlobals());

describe('first-run guidance and simulated provider tests', () => {
  it('provides equivalent risk, cost, rollback and milestone guidance', () => {
    const en = read('docs/QUICKSTART.md');
    const fa = read('docs/QUICKSTART.fa.md');
    for (const text of ['v3.7.0', 'node.exe', 'Base64', '50999', 'Test Connection', '401/403', '429', 'uninstall.bat', 'Antigravity', 'been validated end to end']) expect(en).toContain(text);
    for (const text of ['v3.7.0', 'node.exe', 'Base64', '50999', 'تست اتصال', '401/403', '429', 'uninstall.bat', 'Antigravity', 'آزمایش نشده‌اند']) expect(fa).toContain(text);
    expect(en).toContain('Choose **one** install command');
    expect(fa).toContain('**یکی** از دستورهای نصب');
    expect(read('README.md')).toContain('docs/QUICKSTART.md');
    expect(read('README.fa.md')).toContain('docs/QUICKSTART.fa.md');
    expect(read('site/index.html')).toContain('docs/QUICKSTART.md');
    expect(read('site/fa/index.html')).toContain('docs/QUICKSTART.fa.md');
  });
  it('keeps manual first-run milestones independent, unknown by default, and explicitly unverified', () => {
    const html = buildDashboardHtml();
    expect(html).toContain('id="firstRunProgress"');
    for (const step of ['backup', 'install', 'provider-test', 'save', 'picker', 'reply', 'restore']) {
      expect(html).toContain(`id="firstStatus-${step}"`);
      expect(html).toContain(`for="firstStatus-${step}"`);
    }
    expect(html).toContain('Manually marked only; not verified by ARA');
    expect(html).toContain('صرفاً ثبت دستی؛ بدون تأیید ARA');
    expect(html).toContain('value="unknown"');
    expect(html).toContain('value="done"');
    expect(html).toContain('value="problem"');
    expect(html).toContain("window.addEventListener('pageshow'");
    expect(html).toContain("select.value = 'unknown'");
  });
  it('renders an accessible checklist and warns before a user-triggered test', () => {
    const html = buildDashboardHtml();
    for (const id of ['firstRun', 'firstRunAdd', 'firstRunGuide', 'testBtn', 'testResult']) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('An HTTP success without reply text is not proof');
    expect(html).toContain('Base64');
    expect(html).toContain('هزینه');
    expect(html).not.toContain('It appears in Antigravity in a moment.');
    expect(html).toContain("$('firstRunAdd').addEventListener('click', function () { openAdd(); });");
  });
  it('distinguishes configuration validation from a provider test', () => {
    const { model, error } = normalizeModelInput({ provider: 'openai', id: 'demo-model', apiKey: 'synthetic-only', apiUrl: 'https://example.invalid/v1/chat/completions' });
    expect(error).toBeUndefined(); expect(model?.externalModelName).toBe('demo-model');
    expect(normalizeModelInput({ provider: 'openai', id: '', apiKey: '' }).error).toBeDefined();
  });
  it('sends exactly one small request when explicitly tested (fetch mocked)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'pong' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await testModelConnection({ provider: 'openai', apiKey: 'synthetic-only', apiUrl: 'https://example.invalid/v1/chat/completions', externalModelName: 'demo-model' });
    expect(result.ok).toBe(true); expect(result.message).toContain('pong');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.invalid/v1/chat/completions');
    expect(options.method).toBe('POST'); expect(JSON.stringify(options.body)).toContain('pong');
  });
  it.each([
    ['empty object', '{}'], ['malformed JSON', 'not-json'],
    ['empty content', '{"choices":[{"message":{"content":"  "}}]}'],
    ['tool-only response', '{"choices":[{"message":{"tool_calls":[]}}]}'],
  ])('does not treat HTTP 200 with %s as a verified model reply', async (_name, body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    const result = await testModelConnection({ provider: 'openai', apiKey: 'synthetic-only', apiUrl: 'https://example.invalid/v1/chat/completions', externalModelName: 'demo-model' });
    expect(result.ok).toBe(false); expect(result.status).toBe(200); expect(result.message).toContain('no recognizable');
  });
  it.each([
    ['anthropic', 'https://example.invalid/v1/messages', { content: [{ type: 'text', text: 'pong' }] }],
    ['google', 'https://example.invalid/v1beta/models/demo-model:generateContent', { candidates: [{ content: { parts: [{ text: 'pong' }] } }] }],
  ])('tests %s using the same endpoint and recognizes its reply format', async (provider, expectedUrl, body) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 })); vi.stubGlobal('fetch', fetchMock);
    const apiUrl = provider === 'anthropic' ? expectedUrl : 'https://example.invalid/v1beta';
    const result = await testModelConnection({ provider, apiKey: 'synthetic-only', apiUrl, externalModelName: 'demo-model' });
    expect(result.ok).toBe(true); expect(result.message).toContain('pong'); expect(fetchMock.mock.calls[0][0]).toBe(expectedUrl);
  });
  it.each([401, 429])('reports a provider HTTP %s failure without claiming success', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":{"message":"simulated failure"}}', { status })));
    const result = await testModelConnection({ provider: 'openai', apiKey: 'synthetic-only', apiUrl: 'https://example.invalid/v1/chat/completions', externalModelName: 'demo-model' });
    expect(result.ok).toBe(false); expect(result.status).toBe(status);
  });
  it('keeps demo results and warnings explicitly simulated', () => {
    const page = read('site/demo/index.html');
    expect(page).toContain("connect-src 'none'");
    expect(page).toContain('Demo only: no request is sent');
    expect(page).toContain('فقط دمو: درخواستی ارسال نمی‌شود');
    expect(page).toContain('Saved "{0}" in the demo only.');
  });
});
