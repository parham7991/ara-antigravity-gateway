/** Local mock protocol checks only; no actual Antigravity or enterprise account. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as http from 'node:http';
import type * as net from 'node:net';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createFixtureServer, FIXTURE_KEY } = require('./fixtures/mock-enterprise-gateway.cjs') as { createFixtureServer: () => http.Server; FIXTURE_KEY: string };
let server: http.Server; let port: number;
beforeAll(async () => {
  server = createFixtureServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as net.AddressInfo).port;
});
afterAll(async () => { await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve())); });
function request(path: string, body: string, key = FIXTURE_KEY): Promise<{ status: number; text: string; type: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', path, headers: { authorization: `Bearer ${key}` } }, (res) => {
      let text = ''; res.on('data', c => { text += c; }); res.on('end', () => resolve({ status: res.statusCode || 0, text, type: String(res.headers['content-type']) }));
    });
    req.on('error', reject); req.end(body);
  });
}
describe('synthetic enterprise-style loopback protocol fixture', () => {
  it('rejects bad auth and bad JSON without echoing the request or key', async () => {
    const unauth = await request('/v1beta/models/fixture-model:generateContent', '{"input":"SYNTHETIC_PRIVATE"}', 'wrong-synthetic');
    expect(unauth.status).toBe(401); expect(unauth.text).not.toContain('SYNTHETIC_PRIVATE'); expect(unauth.text).not.toContain('wrong-synthetic');
    expect((await request('/v1/chat/completions', '{bad')).status).toBe(400);
    expect((await request('/v1/chat/completions', 'x'.repeat(16385))).status).toBe(413);
  });
  it('returns fixed fixture-only unary and SSE shapes for the two paths', async () => {
    const gemini = await request('/v1beta/models/fixture-model:generateContent', '{}');
    const openai = await request('/v1/chat/completions', '{}');
    expect(gemini.status).toBe(200); expect(gemini.text).toContain('fixture-pong');
    expect(openai.status).toBe(200); expect(openai.text).toContain('fixture-pong');
    for (const [path, body] of [['/v1beta/models/fixture-model:streamGenerateContent?alt=sse', '{}'], ['/v1/chat/completions', '{"stream":true}']]) {
      const r = await request(path, body); expect(r.status).toBe(200); expect(r.type).toContain('text/event-stream'); expect(r.text).toContain('fixture-pong');
    }
  });
  it('accepts only its named telemetry path and rejects other routes', async () => {
    expect((await request('/v1beta:recordTelemetry', '{}')).status).toBe(200);
    expect((await request('/v1beta/models/other:generateContent', '{}')).status).toBe(404);
  });
});
