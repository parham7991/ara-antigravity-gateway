import * as fs from 'node:fs'; import * as path from 'node:path'; import * as http from 'node:http'; import { once } from 'node:events';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ dir: '', googleAttempts: 0 }));
vi.mock('../src/platform/paths', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  h.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-enterprise-gw-'));
  return { homeDir: () => h.dir, dataDir: () => h.dir, dataFile: (n: string) => path.join(h.dir, n), logDir: () => h.dir, migrateLegacyData: () => [] };
});
vi.mock('../src/platform/log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('https', async () => {
  const real = await vi.importActual<typeof import('https')>('https');
  const { EventEmitter } = await import('node:events');
  return { ...real, request: () => { h.googleAttempts++; const req = new EventEmitter() as any; req.write = () => true; req.setTimeout = () => req; req.end = () => setImmediate(() => req.emit('error', new Error('blocked fake https'))); req.destroy = () => req; return req; } };
});
import { startProxy, stopProxy } from '../src/gateway/server';
import { getUnifiedKey } from '../src/gateway/unifiedGateway';
import { buildEnterpriseConfig, configuredModelIds, writeEnterpriseConfig } from '../src/gateway/enterpriseConfig';

let provider: http.Server, gatewayPort: number; let providerHeaders: http.IncomingHttpHeaders[] = []; let key = '';
function call(target: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: gatewayPort, path: target, method: data ? 'POST' : 'GET',
      headers: { ...(data ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(data)) } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (c) => text += c); res.on('end', () => resolve({ status: res.statusCode || 0, text }));
    }); req.on('error', reject); req.end(data);
  });
}
beforeAll(async () => {
  vi.stubEnv('ARA_EXPERIMENTAL_NO_GOOGLE_FALLBACK', '1'); vi.stubEnv('ARA_ENTERPRISE_GATEWAY', '1');
  vi.stubEnv('ARA_PORT', '0'); vi.stubEnv('ARA_UNIFIED_KEY_FILE', path.join(h.dir, 'unified.json'));
  provider = http.createServer((req, res) => { providerHeaders.push(req.headers); let raw = ''; req.on('data', (c) => raw += c); req.on('end', () => {
    if (JSON.parse(raw).stream) { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('data: ' + JSON.stringify({ choices: [{ delta: { content: 'fixture-pong' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n'); }
    else { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'fixture-pong' }, finish_reason: 'stop' }] })); }
  }); });
  provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
  const providerPort = (provider.address() as import('node:net').AddressInfo).port;
  fs.writeFileSync(path.join(h.dir, 'custom_models.json'), JSON.stringify({ models: [
    { name: 'models/smoke', displayName: 'smoke', provider: 'openai', apiKey: 'fake-provider', apiUrl: `http://127.0.0.1:${providerPort}/v1/chat/completions`, externalModelName: 'smoke', maxRetries: 0, timeout: 5000 },
    { name: 'models/off', displayName: 'off', provider: 'openai', apiKey: 'x', apiUrl: 'http://127.0.0.1:1/v1', disabled: true },
  ] }));
  key = getUnifiedKey();
  gatewayPort = await startProxy();
});
afterAll(async () => { await stopProxy(); if (provider?.listening) await new Promise<void>((r) => provider.close(() => r())); vi.unstubAllEnvs(); fs.rmSync(h.dir, { recursive: true, force: true }); });
const body = { contents: [{ role: 'user', parts: [{ text: 'hello fixture' }] }] };

describe('experimental Enterprise Gateway mode (AGY_LLM_GATEWAY_* client contract)', () => {
  it('rejects Gemini routes without, or with a wrong, bearer key before any provider dial', async () => {
    const before = providerHeaders.length;
    for (const headers of [{}, { authorization: 'Bearer wrong' }, { 'x-goog-api-key': key }]) {
      for (const [url, payload] of [['/v1beta/models', undefined], ['/v1beta/models/smoke:streamGenerateContent?alt=sse', body]] as const) {
        const r = await call(url, headers, payload);
        expect(r.status).toBe(401);
        expect(r.text).toContain('UNAUTHENTICATED');
        expect(r.text).not.toContain(key);
      }
    }
    expect(providerHeaders.length).toBe(before);
    expect(h.googleAttempts).toBe(0);
  });
  it('serves the bearer-authenticated stream exactly as agy sends it, without forwarding the gateway key', async () => {
    const r = await call('/v1beta/models/smoke:streamGenerateContent?alt=sse', { authorization: `Bearer ${key}`, 'x-cost-center': 'fixture-cc' }, body);
    expect(r.status).toBe(200);
    const first = JSON.parse(r.text.split('\n\n')[0]!.slice(6)) as { candidates?: unknown[] };
    expect(Array.isArray(first.candidates)).toBe(true);
    expect(r.text).toContain('fixture-pong');
    const last = providerHeaders[providerHeaders.length - 1]!;
    expect(last.authorization).toBe('Bearer fake-provider');
    expect(JSON.stringify(last)).not.toContain(key);
    expect(h.googleAttempts).toBe(0);
  });
  it('lists configured models to an authenticated client', async () => {
    const r = await call('/v1beta/models', { authorization: `Bearer ${key}` });
    expect(r.status).toBe(200); expect(r.text).toContain('models/smoke');
  });
  it('keeps the local dashboard and health routes outside the bearer gate', async () => {
    const r = await call('/ara/health', {});
    expect(r.status).toBe(200);
  });
});

describe('enterprise-config generator', () => {
  it('lists enabled configured models as request ids', () => {
    expect(configuredModelIds(path.join(h.dir, 'custom_models.json'))).toEqual(['smoke']);
    expect(configuredModelIds(path.join(h.dir, 'missing.json'))).toEqual([]);
  });
  it('writes documented field names, keeps the key out of admin_settings.json, and restricts gateway.env', () => {
    const out = path.join(h.dir, 'out');
    const r = writeEnterpriseConfig({ outDir: out, port: 50999, models: ['smoke', 'gemini-3.8-flash'], unifiedKey: 'sk-ara-fixture' });
    expect(r.files).toEqual(['admin_settings.json', 'gateway.env', 'gateway.cmd', 'IMPORT-MODELS.md']);
    const admin = JSON.parse(fs.readFileSync(path.join(out, 'admin_settings.json'), 'utf8'));
    expect(admin.gateway).toMatchObject({ enabled: true, url: 'http://127.0.0.1:50999', wireProtocol: 'genai' });
    expect(admin.gateway.apiKey).toBeUndefined();
    expect(admin.models).toEqual({ defaultModelId: 'smoke', list: [{ modelId: 'smoke' }, { modelId: 'gemini-3.8-flash' }] });
    expect(fs.readFileSync(path.join(out, 'admin_settings.json'), 'utf8')).not.toContain('sk-ara-fixture');
    const env = fs.readFileSync(path.join(out, 'gateway.env'), 'utf8');
    expect(env).toContain('export AGY_LLM_GATEWAY_API_KEY="sk-ara-fixture"');
    expect(env).toContain('export AGY_LLM_GATEWAY_MODELS="smoke,gemini-3.8-flash"');
    if (process.platform !== 'win32') expect(fs.statSync(path.join(out, 'gateway.env')).mode & 0o077).toBe(0);
  });
  it('rejects unsafe ids, ports, values and an empty model list', () => {
    expect(() => buildEnterpriseConfig(50999, ['bad id'], 'k')).toThrow(/Invalid model id/);
    expect(() => buildEnterpriseConfig(70000, ['smoke'], 'k')).toThrow(/Invalid port/);
    expect(() => buildEnterpriseConfig(50999, [], 'k')).toThrow(/No models/);
    expect(() => buildEnterpriseConfig(50999, ['smoke'], 'k"$(x)')).toThrow(/safely/);
  });
});
