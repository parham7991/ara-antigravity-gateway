/** Synthetic secrets, real loopback only; ensure credential-bearing probes do not follow redirects. */
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { listProviderModels, testModelConnection } from '../src/gateway/dashboard';
let source: http.Server, target: http.Server, sourcePort: number, targetPort: number, redirected = 0;
beforeAll(async () => {
  target = http.createServer((req, res) => { redirected++; req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"content":[{"type":"text","text":"pong"}],"data":[{"id":"fixture"}]}'); });
  await new Promise<void>(resolve => target.listen(0, '127.0.0.1', resolve)); targetPort = (target.address() as AddressInfo).port;
  source = http.createServer((req, res) => { req.resume(); res.writeHead(307, { location: `http://127.0.0.1:${targetPort}/redirected` }); res.end(); });
  await new Promise<void>(resolve => source.listen(0, '127.0.0.1', resolve)); sourcePort = (source.address() as AddressInfo).port;
});
afterAll(async () => { source.closeAllConnections(); target.closeAllConnections(); await Promise.all([new Promise<void>(r => source.close(() => r())), new Promise<void>(r => target.close(() => r()))]); });
it.each(['anthropic', 'google'])('does not forward %s generation credentials through a redirect', async provider => {
  redirected = 0;
  const result = await testModelConnection({ provider, apiKey: 'synthetic-only', apiUrl: `http://127.0.0.1:${sourcePort}/v1`, externalModelName: 'fixture' });
  expect(result.ok).toBe(false); expect(result.status).toBe(307); expect(redirected).toBe(0);
});
it.each(['anthropic', 'google', 'openai'])('does not follow %s catalog redirects', async provider => {
  redirected = 0;
  const result = await listProviderModels({ provider, apiKey: 'synthetic-only', apiUrl: `http://127.0.0.1:${sourcePort}/v1` });
  expect(result.ok).toBe(false); expect(redirected).toBe(0);
});
it('does not send a compaction judge prompt or credential to a redirected endpoint', async () => {
  const { araCompact } = await import('../src/gateway/araMode');
  redirected = 0; const body = { contents: [
    { role: 'user', parts: [{ text: 'synthetic input' }] },
    { role: 'model', parts: [{ functionCall: { name: 'read_file', args: { path: '/fixture' } } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: { content: 'synthetic '.repeat(1000) } } }] },
    ...Array.from({ length: 12 }, () => ({ role: 'user', parts: [{ text: 'continue' }] })),
  ] };
  const judge = { name: 'models/judge', displayName: 'judge', description: '', provider: 'anthropic', apiKey: 'synthetic-only', apiUrl: `http://127.0.0.1:${sourcePort}/v1/messages`, externalModelName: 'judge' };
  expect(await araCompact([judge], body, 10)).toBeNull(); expect(redirected).toBe(0);
});
it.each(['anthropic', 'google'])('reaches the real loopback %s test endpoint and parses its reply', async provider => {
  let seenPath = ''; let tokenHeader = '';
  const fixture = http.createServer((req, res) => {
    seenPath = req.url || ''; tokenHeader = String(req.headers[provider === 'anthropic' ? 'x-api-key' : 'x-goog-api-key'] || ''); req.resume();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(provider === 'anthropic' ? { content: [{ type: 'text', text: 'pong' }] } : { candidates: [{ content: { parts: [{ text: 'pong' }] } }] }));
  });
  await new Promise<void>(resolve => fixture.listen(0, '127.0.0.1', resolve));
  const port = (fixture.address() as AddressInfo).port;
  try {
    const result = await testModelConnection({ provider, apiKey: 'synthetic-only', apiUrl: `http://127.0.0.1:${port}/${provider === 'anthropic' ? 'v1/messages' : 'v1beta'}`, externalModelName: 'fixture' });
    expect(result.ok).toBe(true); expect(result.message).toContain('pong'); expect(tokenHeader).toBe('synthetic-only');
    expect(seenPath).toBe(provider === 'anthropic' ? '/v1/messages' : '/v1beta/models/fixture:generateContent');
  } finally { fixture.closeAllConnections(); await new Promise<void>(resolve => fixture.close(() => resolve())); }
});
