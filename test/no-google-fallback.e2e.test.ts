import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path'; import * as http from 'node:http'; import { once } from 'node:events';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ dir: '', googleAttempts: 0 }));
vi.mock('../src/platform/paths', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  h.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-local-gemini-'));
  return { homeDir: () => h.dir, dataDir: () => h.dir, dataFile: (n: string) => path.join(h.dir,n), logDir: () => h.dir, migrateLegacyData: () => [] };
});
vi.mock('../src/platform/log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('https', async () => {
  const real = await vi.importActual<typeof import('https')>('https');
  const { EventEmitter } = await import('node:events');
  return { ...real, request: () => { h.googleAttempts++; const req = new EventEmitter() as any; req.write = () => true; req.setTimeout = () => req; req.end = () => setImmediate(() => req.emit('error', new Error('blocked fake https'))); req.destroy = () => req; return req; } };
});
import { startProxy, stopProxy } from '../src/gateway/server';
let provider: http.Server, gatewayPort: number, providerPort: number; let dials = 0; let lastProviderHeaders: http.IncomingHttpHeaders = {};
function call(target: string, body?: unknown): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({ host:'127.0.0.1', port:gatewayPort, path:target, method:data ? 'POST' : 'GET', headers:data ? { 'content-type':'application/json','content-length':Buffer.byteLength(data), 'x-goog-api-key':'fixture-key-never-forward' } : { 'x-goog-api-key':'fixture-key-never-forward' } }, res => {
      let text='';res.on('data', c => text += c);res.on('end', () => resolve({ status:res.statusCode || 0,text }));
    });req.on('error',reject);req.end(data);
  });
}
beforeAll(async () => {
  vi.stubEnv('ARA_EXPERIMENTAL_NO_GOOGLE_FALLBACK', '1'); vi.stubEnv('ARA_PORT', '0'); vi.stubEnv('ARA_UNIFIED_KEY_FILE', path.join(h.dir,'unified.json'));
  provider = http.createServer((req,res) => { dials++; lastProviderHeaders = req.headers; let raw = ''; req.on('data', c => raw += c); req.on('end', () => { if (JSON.parse(raw).stream) { res.writeHead(200, {'content-type':'text/event-stream'}); res.end('data: '+JSON.stringify({choices:[{delta:{content:'fixture-pong'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'); } else { res.writeHead(200, {'content-type':'application/json'});res.end(JSON.stringify({choices:[{message:{content:'fixture-pong'},finish_reason:'stop'}]})); } }); });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening'); providerPort=(provider.address() as import('node:net').AddressInfo).port;
  fs.writeFileSync(path.join(h.dir,'custom_models.json'),JSON.stringify({models:[{name:'models/smoke',displayName:'smoke',description:'synthetic',provider:'openai',apiKey:'fake-provider',apiUrl:`http://127.0.0.1:${providerPort}/v1/chat/completions`,externalModelName:'smoke',maxRetries:0,timeout:5000}]}));
  gatewayPort=await startProxy();
});
afterAll(async () => { await stopProxy(); if (provider?.listening) await new Promise<void>(r => provider.close(() => r())); vi.unstubAllEnvs(); fs.rmSync(h.dir,{recursive:true,force:true}); });
const body={contents:[{role:'user',parts:[{text:'hello fixture'}]}]};
describe('opt-in no-Google-fallback experiment on real loopback', () => {
  it('lists configured models without a Google discovery request', async () => {
    const response=await call('/v1beta/models');expect(response.status).toBe(200);expect(response.text).toContain('smoke');expect(h.googleAttempts).toBe(0);
  });
  it('routes a configured model to its explicit local provider', async () => {
    const response=await call('/v1beta/models/smoke:generateContent',body);expect(response.status).toBe(200);expect(response.text).toContain('fixture-pong');expect(dials).toBeGreaterThan(0);expect(lastProviderHeaders['x-goog-api-key']).toBeUndefined();expect(h.googleAttempts).toBe(0);
  });
  it('streams a configured model through a local fake provider', async () => {
    const response=await call('/v1beta/models/smoke:streamGenerateContent?alt=sse',body); expect(response.status).toBe(200); expect(response.text).toContain('fixture-pong'); expect(response.text).toContain('data:'); expect(lastProviderHeaders['x-goog-api-key']).toBeUndefined(); expect(h.googleAttempts).toBe(0);
  });
  it('answers standard Gemini routes with the standard top-level candidates envelope', async () => {
    const unary = await call('/v1beta/models/smoke:generateContent', body);
    expect(unary.status).toBe(200);
    const parsed = JSON.parse(unary.text) as { candidates?: unknown[]; response?: unknown };
    expect(Array.isArray(parsed.candidates)).toBe(true);
    expect(parsed.response).toBeUndefined();
    const stream = await call('/v1beta/models/smoke:streamGenerateContent?alt=sse', body);
    expect(stream.status).toBe(200);
    const events = stream.text.split('\n\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)) as { candidates?: unknown[]; response?: unknown });
    expect(events.length).toBeGreaterThan(0);
    expect(Array.isArray(events[0]!.candidates)).toBe(true);
    expect(events[0]!.response).toBeUndefined();
    expect(stream.text).toContain('fixture-pong');
  });
  it('rejects unknown models and the passthrough discovery paths without forwarding credentials', async () => {
    for (const [url, payload] of [['/v1beta/models/unknown:generateContent',body],['/v1beta/models/unknown:streamGenerateContent?alt=sse',body],['/v1internal:fetchAvailableModels',{}],['/prefix/v1internal:fetchAvailableModels',{}],['/GetAvailableModelsExtra?ls=http://127.0.0.1:1',undefined],['/GetAvailableModels?ls=http://127.0.0.1:1',undefined],['/v1beta/unknown',undefined]] as const) {
      const response=await call(url,payload);expect(response.status).toBe(404);expect(response.text).not.toContain('fixture-key-never-forward');
    }
    expect(h.googleAttempts).toBe(0);
  });
});
