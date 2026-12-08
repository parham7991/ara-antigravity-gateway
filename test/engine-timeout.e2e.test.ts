/** Timeout regressions: actual loopback sockets, synthetic provider and disposable home. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AddressInfo } from 'node:net';

const h = vi.hoisted(() => ({ home: '' }));
vi.mock('../src/platform/paths', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  if (!h.home) h.home = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-timeout-'));
  const dataDir = () => { const d = path.join(h.home, '.ara', 'gateway'); fs.mkdirSync(d, { recursive: true }); return d; };
  return { homeDir: () => h.home, dataDir, dataFile: (name: string) => path.join(dataDir(), name), logDir: () => path.join(dataDir(), 'logs'), migrateLegacyData: () => [] };
});
vi.mock('../src/platform/log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../src/platform/keystore', () => ({ encryptModels: (m: unknown[]) => m, decryptModels: (m: unknown[]) => m, isDecryptionFailure: (v: unknown) => v === 'DECRYPTION_FAILED' || v === 'DECRYPTION_FAILED_STORAGE_UNAVAILABLE' }));

import { handleCustomModelRequest, type CustomModel } from '../src/gateway/server';
import { smartHealth } from '../src/gateway/smartHealth';
import log from '../src/platform/log';
import { activeStreamContexts, translatedToolCalls } from '../src/gateway/shared';

let provider: http.Server;
let gateway: http.Server;
let upstreamPort = 0;
let gatewayPort = 0;
let seen: string[] = [];
let partial = false;
let interrupt = false;
let pendingTool = false;
let rateLimit = false;
let notifyResponseClosed: (() => void) | null = null;
const text = 'partial response '.repeat(15);
const model = (name: string): CustomModel => ({
  name: 'models/' + name, displayName: name, description: 'fixture', provider: 'openai', apiKey: 'fixture',
  apiUrl: `http://127.0.0.1:${upstreamPort}/v1/chat/completions`, externalModelName: name, timeout: 120, maxRetries: 1,
});

beforeAll(async () => {
  provider = http.createServer((req, res) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      const name = JSON.parse(data).model as string;
      seen.push(name);
      if (name === 'model-a') {
        if (rateLimit) {
          res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '300' });
          res.end('{"error":{"message":"rate limit"}}');
          return;
        }
        if (partial) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          if (pendingTool) res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-pending', type: 'function', function: { name: 'fixture_tool', arguments: '{"partial":' } }] } }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
          if (interrupt) setTimeout(() => res.destroy(), 30);
        }
        return; // intentionally stall until the proxy times out
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end('data: {"choices":[{"delta":{"content":"fallback"}}]}\n\ndata: [DONE]\n\n');
    });
  });
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve));
  upstreamPort = (provider.address() as AddressInfo).port;
  gateway = http.createServer((_req, res) => {
    res.once('close', () => { if (notifyResponseClosed) notifyResponseClosed(); });
    const alternatives = [model('model-b')];
    if (rateLimit) alternatives.push({ ...model('model-c'), apiKey: 'different-fixture-key' });
    handleCustomModelRequest(res, model('model-a'), { contents: [] }, true, 0, alternatives);
  });
  await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));
  gatewayPort = (gateway.address() as AddressInfo).port;
});

afterAll(async () => {
  gateway.closeAllConnections();
  provider.closeAllConnections();
  await Promise.all([new Promise<void>((r) => gateway.close(() => r())), new Promise<void>((r) => provider.close(() => r()))]);
  fs.rmSync(h.home, { recursive: true, force: true });
});

beforeEach(() => { seen = []; partial = false; interrupt = false; pendingTool = false; rateLimit = false; smartHealth.clear(); });

function call(): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = http.get(`http://127.0.0.1:${gatewayPort}/`, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString(); });
      res.on('end', () => resolve(body));
      res.on('error', reject);
    });
    req.setTimeout(3000, () => req.destroy(new Error('fixture client timed out')));
    req.on('error', reject);
  });
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 800));

describe('timeout isolation over real sockets', () => {
  it('honors a 429 wait by skipping a fallback with the same origin and key', async () => {
    rateLimit = true;
    const result = await call();
    expect(result).toContain('fallback');
    expect(seen).toEqual(['model-a', 'model-c']);
  }, 6000);

  it('before headers, performs at most the configured retry then one fallback', async () => {
    const result = await call();
    await settle();
    expect(result).toContain('fallback');
    expect(seen).toEqual(['model-a', 'model-a', 'model-b']);
  }, 6000);

  it('does not send a scheduled retry after the client disconnects', async () => {
    // Synchronize on the actual timeout instead of assuming it happened in
    // 200ms on a busy CI runner, and wait for the server to observe close.
    let timeoutSeen!: () => void; let closeSeen!: () => void;
    const timedOut = new Promise<void>(resolve => { timeoutSeen = resolve; });
    const serverClosed = new Promise<void>(resolve => { closeSeen = resolve; });
    notifyResponseClosed = closeSeen;
    vi.mocked(log.warn).mockImplementation((...args: unknown[]) => { if (String(args[0]).includes('Timeout for models/model-a, retrying')) timeoutSeen(); });
    const req = http.get(`http://127.0.0.1:${gatewayPort}/`);
    req.on('error', () => undefined);
    try {
      await timedOut;
      req.destroy();
      await serverClosed;
      await settle();
      expect(seen).toEqual(['model-a']);
    } finally { notifyResponseClosed = null; vi.mocked(log.warn).mockReset(); req.destroy(); }
  }, 6000);

  it('reports an abrupt upstream disconnect after partial output without fallback', async () => {
    partial = true;
    interrupt = true;
    const result = await call();
    await settle();
    expect(result).toContain('partial response');
    expect(result).toContain('event: error');
    expect(result).toContain('interrupted');
    expect(seen).toEqual(['model-a']);
  }, 6000);

  it('discards incomplete tool-call buffers on timeout without emitting a tool call', async () => {
    partial = true;
    pendingTool = true;
    const contexts = activeStreamContexts.size;
    const translated = translatedToolCalls.size;
    const result = await call();
    await settle();
    expect(result).toContain('event: error');
    expect(result).not.toContain('fixture_tool');
    expect(activeStreamContexts.size).toBe(contexts);
    expect(translatedToolCalls.size).toBe(translated);
    expect(seen).toEqual(['model-a']);
  }, 6000);

  it('after streaming partial content, ends with an error and never redials or switches', async () => {
    partial = true;
    const result = await call();
    await settle();
    expect(result).toContain('partial response');
    expect(result).toContain('event: error');
    expect(result).toContain('timeout');
    expect(seen).toEqual(['model-a']);
  }, 6000);
});
