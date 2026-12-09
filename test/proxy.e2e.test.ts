/**
 * End-to-end rotation test over REAL sockets (no http-module mocks).
 *
 * Starts the actual gateway server with logging silenced and the
 * home directory pointed at a throwaway temp dir, plus three real mock
 * upstream servers. IDE-shaped requests then go through the whole path:
 * server -> model match -> rotation chain -> upstream dial -> client response.
 * Nothing here touches the user's real ~/.ara/gateway config.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import * as http from 'http';
import * as net from 'net';
import * as fs from 'fs';
import * as path from 'path';

const h = vi.hoisted(() => ({ home: '' }));

vi.mock('../src/platform/paths', async () => {
  const fsMod = await import('fs');
  const osMod = await import('os');
  const pathMod = await import('path');
  if (!h.home) h.home = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'ara-e2e-'));
  process.env.ARA_UNIFIED_KEY_FILE = pathMod.join(h.home, 'unified_key.json');
  const dataDir = () => {
    const d = pathMod.join(h.home, '.ara', 'gateway');
    fsMod.mkdirSync(d, { recursive: true });
    return d;
  };
  return {
    homeDir: () => h.home,
    dataDir,
    dataFile: (n: string) => pathMod.join(dataDir(), n),
    logDir: () => pathMod.join(dataDir(), 'logs'),
    migrateLegacyData: () => [],
  };
});
vi.mock('../src/platform/log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
// Keep the test independent of the machine keyring. Plain (non-encrypted)
// keys pass through unchanged in the real implementation too, so a
// passthrough mock is faithful.
vi.mock('../src/platform/keystore', () => ({
  keyringProtectionMode: () => 'plain',
  encryptModels: (m: unknown[]) => m,
  decryptModels: (m: unknown[]) => m,
  isDecryptionFailure: (v: unknown) => v === 'DECRYPTION_FAILED' || v === 'DECRYPTION_FAILED_STORAGE_UNAVAILABLE',
  backupFile: () => {},
  encryptString: (s: string) => s,
  decryptString: (s: string) => s,
}));

import { startProxy, stopProxy, getProxyPort, generateModelPlaceholderId } from '../src/gateway/server';
import { smartHealth } from '../src/gateway/smartHealth';
import log from '../src/platform/log';
import type { CustomModel } from '../src/gateway/server';
import * as crypto from 'crypto';
import { pathToFileURL } from 'node:url';

// ─── Mock upstreams ───────────────────────────────────────────────────────

type Handler = (res: http.ServerResponse) => void;

interface Upstream {
  name: string;
  port: number;
  state: { dials: number; conns: number; handler: Handler };
  server: http.Server;
}

const okJson = (name: string): Handler => (res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { content: 'pong-' + name } }] }));
};
const sse = (name: string): Handler => (res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: 'pong-' + name } }] }) + '\n\n');
  res.end();
};
const status = (code: number): Handler => (res) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: { message: 'upstream ' + code } }));
};
const sseEmpty: Handler = (res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.end();
};

function makeUpstream(name: string, handler: Handler): Upstream {
  const state = { dials: 0, conns: 0, handler };
  const server = http.createServer((req, res) => {
    state.dials++;
    // Drain the request body, then answer.
    req.resume();
    req.on('end', () => state.handler(res));
  });
  server.on('connection', () => state.conns++);
  return { name, port: 0, state, server };
}

const upA = makeUpstream('model-a', okJson('model-a'));
const upB = makeUpstream('model-b', okJson('model-b'));
const upC = makeUpstream('model-c', okJson('model-c'));
// model-d is configured but DISABLED (Off Model): it must never be listed in
// the IDE, never routed to by Auto, and a stale picker pick of it must
// redirect to an enabled model instead of erroring.
const upD = makeUpstream('model-d', okJson('model-d'));
const upstreams = [upA, upB, upC, upD];

function modelCfg(name: string, port: number) {
  return {
    name: 'models/' + name,
    displayName: name,
    description: 'e2e test model',
    provider: 'openai',
    apiKey: 'test-key-' + name,
    apiUrl: `http://127.0.0.1:${port}/v1/chat/completions`,
    externalModelName: name,
    maxRetries: 0,
    timeout: 5000,
  };
}

beforeAll(async () => {
  await Promise.all(
    upstreams.map(
      (u) =>
        new Promise<void>((resolve) => {
          u.server.listen(0, '127.0.0.1', () => {
            u.port = (u.server.address() as import('net').AddressInfo).port;
            resolve();
          });
        }),
    ),
  );

  const geminiDir = path.join(h.home, '.ara', 'gateway');
  fs.mkdirSync(geminiDir, { recursive: true });
  fs.writeFileSync(
    path.join(geminiDir, 'custom_models.json'),
    JSON.stringify({
      models: [
        modelCfg('model-a', upA.port),
        modelCfg('model-b', upB.port),
        modelCfg('model-c', upC.port),
        { ...modelCfg('model-d', upD.port), disabled: true },
      ],
    }),
    'utf-8',
  );

  await startProxy();
}, 15_000);

afterAll(async () => {
  await stopProxy();
  await Promise.all(
    upstreams.map(
      (u) =>
        new Promise<void>((r) => {
          u.server.close(() => r());
          u.server.closeAllConnections();
        }),
    ),
  );
  fs.rmSync(h.home, { recursive: true, force: true });
});

beforeEach(() => {
  smartHealth.clear();
  upstreams.forEach((u) => {
    u.state.dials = 0;
    u.state.conns = 0;
    u.state.handler = okJson(u.name);
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────

function post(urlPath: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const req = http.request(
      {
        host: '127.0.0.1',
        port: getProxyPort(),
        path: urlPath,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': data.length, ...headers },
      },
      (res) => {
        let out = '';
        res.on('data', (c: Buffer) => (out += c.toString('utf-8')));
        res.on('end', () => resolve({ status: res.statusCode || 0, text: out }));
      },
    );
    req.on('error', reject);
    req.end(data);
  });
}

function get(urlPath: string, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    http.get(
      { host: '127.0.0.1', port: getProxyPort(), path: urlPath, headers },
      (res) => {
        let out = '';
        res.on('data', (c: Buffer) => (out += c.toString('utf-8')));
        res.on('end', () => resolve({ status: res.statusCode || 0, text: out }));
      },
    ).on('error', reject);
  });
}

function gatewayKey(): string {
  return JSON.parse(fs.readFileSync(path.join(h.home, 'unified_key.json'), 'utf-8')).key;
}

const chatBody = { contents: [{ role: 'user', parts: [{ text: 'hello there' }] }] };

// ─── Tests ────────────────────────────────────────────────────────────────

// The real IDE dials /v1internal:*generateContent (lowercase g, as the proxy
// matches it) with the model named in the JSON body: { model, request }.
function cloudPost(model: string, stream: boolean, body: unknown): Promise<{ status: number; text: string }> {
  const action = stream ? 'streamGenerateContent' : 'generateContent';
  return post(`/v1internal:${action}`, { model, request: body });
}


describe('model reads preserve existing storage (synthetic fixture)', () => {
  it('does not automatically rewrite plaintext model storage while listing models', async () => {
    const file = path.join(h.home, '.ara', 'gateway', 'custom_models.json');
    const saved = fs.readFileSync(file);
    const fixture = JSON.stringify({ metadata: { preserve: true }, models: [modelCfg('model-a', upA.port)] }, null, 3) + '\n';
    try {
      fs.writeFileSync(file, fixture);
      const response = await get('/api/models');
      expect(response.status).toBe(200);
      expect(response.text).toContain('model-a');
      expect(fs.readFileSync(file, 'utf8')).toBe(fixture);
    } finally { fs.writeFileSync(file, saved); }
  });
});

describe('request-target destination boundary over loopback', () => {
  it('rejects absolute and authority-like targets before any outbound socket, including padding prefixes', async () => {
    let connections = 0;
    const sink = net.createServer(socket => { connections++; socket.destroy(); });
    await new Promise<void>(resolve => sink.listen(0, '127.0.0.1', resolve));
    try {
      const port = (sink.address() as net.AddressInfo).port;
      for (const target of [`https://127.0.0.1:${port}/probe`, `//127.0.0.1:${port}/probe`, `https://127.0.0.1:${port}/dummy_path_padding/probe`, `/dummy_path_padding//127.0.0.1:${port}/probe`, `/\\127.0.0.1:${port}/probe`]) {
        const result = await post(target, { synthetic: true }, { Authorization: 'Bearer synthetic-test-only' });
        expect(result.status, target).toBe(400);
        expect(result.text).not.toContain('synthetic-test-only');
      }
      expect(connections).toBe(0);
      expect((await get('/health')).status).toBe(200);
      expect((await get('/dummy_path_padding/health')).status).toBe(200);
    } finally { await new Promise<void>(resolve => sink.close(() => resolve())); }
  }, 10000);
});

describe('browser origin isolation over real loopback', () => {
  it('allows same-origin and no-origin clients, rejects a different local port', async () => {
    const port = getProxyPort();
    expect((await get('/dashboard', { origin: `http://127.0.0.1:${port}` })).status).toBe(200);
    expect((await get('/dashboard')).status).toBe(200);
    const other = port === 65535 ? port - 1 : port + 1;
    expect((await get('/dashboard', { origin: `http://127.0.0.1:${other}` })).status).toBe(403);
  });
});

describe('request logging privacy (synthetic values, real loopback)', () => {
  it('does not log a configured provider URL containing a synthetic query secret', async () => {
    const id = 'privacy-fixture'; const marker = 'SYNTHETIC-URL-SECRET-4983';
    vi.mocked(log.info).mockClear(); vi.mocked(log.warn).mockClear(); vi.mocked(log.error).mockClear();
    const form = { provider: 'openai', id, displayName: id, apiKey: 'synthetic-key', apiUrl: `http://127.0.0.1:${upA.port}/v1/chat/completions?secret=${marker}` };
    try {
      expect((await post('/api/models', form)).status).toBe(200);
      expect((await cloudPost('custom-openai-' + id, false, chatBody)).status).toBe(200);
      expect(JSON.stringify([vi.mocked(log.info).mock.calls, vi.mocked(log.warn).mock.calls, vi.mocked(log.error).mock.calls])).not.toContain(marker);
    } finally { await post('/api/models/delete', { name: 'models/' + id }); }
  });

  it('does not log a sensitive URL when rejecting an oversized request', async () => {
    vi.mocked(log.warn).mockClear();
    const marker = 'SYNTHETIC-oversize-query-9912';
    await new Promise<void>((resolve, reject) => {
      const body = Buffer.alloc(10 * 1024 * 1024 + 1, 'x');
      const req = http.request({ host: '127.0.0.1', port: getProxyPort(), path: '/?token=' + marker, method: 'POST', headers: { 'content-length': body.length } }, (res) => { res.resume(); res.on('end', resolve); });
      req.on('error', (err: NodeJS.ErrnoException) => err.code === 'ECONNRESET' || err.code === 'EPIPE' ? resolve() : reject(err));
      req.end(body);
    });
    const logged = JSON.stringify(vi.mocked(log.warn).mock.calls);
    expect(logged).toContain('Request body exceeds');
    expect(logged).not.toContain(marker);
  });
  it('does not log request URL query or attacker-controlled Host or Origin', async () => {
    vi.mocked(log.info).mockClear(); vi.mocked(log.warn).mockClear();
    const marker = 'SYNTHETIC-secret-query-7391';
    const ok = await get('/dashboard/customize?token=' + marker);
    expect(ok.status).toBe(200);
    const blocked = await get('/dashboard/customize?token=' + marker, {
      host: 'not-local.example', origin: 'https://attacker.example/?value=' + marker,
    });
    expect(blocked.status).toBe(403);
    const logged = JSON.stringify([vi.mocked(log.info).mock.calls, vi.mocked(log.warn).mock.calls]);
    expect(logged).not.toContain(marker);
    expect(logged).not.toContain('attacker.example');
    expect(logged).not.toContain('not-local.example');
    expect(logged).toContain('Request');
    expect(logged).toContain('Blocked non-local request');
  });
});

describe('first-run path through the gateway (synthetic provider, real loopback sockets)', () => {
  it('adds a model, tests it, then handles an IDE-shaped generation separately', async () => {
    const id = 'first-run-fixture';
    const form = { provider: 'openai', id, displayName: id, apiKey: 'synthetic-first-run-key', apiUrl: `http://127.0.0.1:${upA.port}/v1/chat/completions` };
    try {
      expect(upA.state.dials).toBe(0);
      const saved = await post('/api/models', form);
      expect(saved.status).toBe(200);
      expect(JSON.parse(saved.text).saved).toBe(id);
      expect(upA.state.dials).toBe(0); // Saving does not call the provider.
      const listed = await get('/api/models');
      expect(listed.text).toContain(id);
      expect(listed.text).not.toContain('synthetic-first-run-key');
      const tested = await post('/api/models/test', form);
      expect(tested.status).toBe(200);
      expect(JSON.parse(tested.text).ok).toBe(true);
      expect(upA.state.dials).toBe(1);
      const answer = await cloudPost('custom-openai-first-run-fixture', false, chatBody);
      expect(answer.status).toBe(200);
      expect(answer.text).toContain('pong-model-a');
      expect(upA.state.dials).toBe(2);
    } finally {
      await post('/api/models/delete', { name: 'models/' + id });
    }
  }, 15_000);
});

describe('request metadata log privacy', () => {
  it('does not log incoming URL query credentials on the custom generation path', async () => {
    const marker = 'synthetic-query-token-never-log';
    vi.mocked(log.info).mockClear(); vi.mocked(log.warn).mockClear(); vi.mocked(log.error).mockClear();
    const r = await post('/v1internal:generateContent?key=' + marker, { model: 'custom-openai-model-a', request: chatBody });
    expect(r.status).toBe(200);
    const calls = [...vi.mocked(log.info).mock.calls, ...vi.mocked(log.warn).mock.calls, ...vi.mocked(log.error).mock.calls];
    expect(JSON.stringify(calls)).not.toContain(marker);
  });
});

describe('part 4: remote file references (synthetic credential)', () => {
  it.each(['https://fixture.invalid/redirect', 'http://127.0.0.1/private', 'gs://fixture-bucket/object'])(
    'rejects unsupported remote URI without credentials or upstream request: %s', async (fileUri) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      try {
        const input = { contents: [{ role: 'user', parts: [{ fileData: { mimeType: 'text/plain', fileUri } }] }] };
        const r = await cloudPost('custom-openai-model-a', false, input);
        expect(r.status).toBe(400);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(upstreams.reduce((n, u) => n + u.state.dials, 0)).toBe(0);
      } finally { fetchSpy.mockRestore(); }
    },
  );

  it('rejects a remote reference in the Auto route before any provider dial', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const input = { contents: [{ role: 'user', parts: [{ fileData: { mimeType: 'text/plain', fileUri: 'https://fixture.invalid/file' } }] }] };
      const r = await cloudPost('custom-auto-router', false, input);
      expect(r.status).toBe(400);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(upstreams.reduce((n, u) => n + u.state.dials, 0)).toBe(0);
    } finally { fetchSpy.mockRestore(); }
  });

  it('rejects a local file reference before reading or contacting the provider', async () => {
    const file = path.join(h.home, 'file-fixture.txt');
    fs.writeFileSync(file, 'synthetic local file contents');
    let sent = '';
    const capture = (req: http.IncomingMessage) => { req.on('data', (chunk: Buffer) => { sent += chunk.toString(); }); };
    upA.server.on('request', capture);
    try {
      const input = { contents: [{ role: 'user', parts: [{ fileData: { mimeType: 'text/plain', fileUri: pathToFileURL(file).href } }] }] };
      const r = await cloudPost('custom-openai-model-a', false, input);
      expect(r.status).toBe(400);
      expect(r.text).not.toContain('synthetic local file contents');
      expect(sent).toBe('');
      expect(upA.state.dials).toBe(0);
    } finally {
      upA.server.removeListener('request', capture);
      fs.rmSync(file, { force: true });
    }
  });

  it.each([
    '/v1internal:generateContent',
    '/v1internal:streamGenerateContent?alt=sse',
    '/v1/models/model-a:generateContent',
  ])('rejects remote references before contacting a file destination or model: %s', async (endpoint) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new Error('remote fetch must never happen');
    });
    try {
      const secret = 'synthetic-credential-never-forward';
      const input = { contents: [{ role: 'user', parts: [{ fileData: { mimeType: 'text/plain', fileUri: 'https://fixture.invalid/path?secret=synthetic' } }] }] };
      const body = endpoint.startsWith('/v1internal:') ? { model: 'custom-openai-model-a', request: input } : input;
      const r = await post(endpoint, body, { Authorization: 'Bearer ' + secret });
      expect(r.status).toBe(400);
      expect(r.text).toContain('File references');
      expect(r.text).not.toContain(secret);
      expect(r.text).not.toContain('fixture.invalid');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(upstreams.reduce((n, u) => n + u.state.dials, 0)).toBe(0);
    } finally { fetchSpy.mockRestore(); }
  });
});

describe('part 3: provider failures over real loopback sockets', () => {
  it.each([401, 402, 403, 404, 413, 422])(
    'HTTP %s from the selected model is attempted once before fallback',
    async (code) => {
      upA.state.handler = status(code);
      const r = await cloudPost('custom-openai-model-a', false, chatBody);
      expect(r.status).toBe(200);
      expect(r.text).toContain('pong-model-b');
      expect(upA.state.dials).toBe(1);
      expect(upB.state.dials).toBe(1);
      expect(upC.state.dials).toBe(0);
    },
  );

  it('a generic HTTP 400 fails without sending the request to another provider', async () => {
    upA.state.handler = status(400);
    const r = await cloudPost('custom-openai-model-a', false, chatBody);
    expect(r.status).toBe(400);
    expect(upA.state.dials).toBe(1);
    expect(upB.state.dials).toBe(0);
    expect(upC.state.dials).toBe(0);
  });

  it.each([false, true])('does not echo the final upstream body after all fallbacks fail (stream=%s)', async (stream) => {
    const secret = 'SYNTHETIC-provider-secret-4738';
    upA.state.handler = status(401);
    upB.state.handler = status(402);
    upC.state.handler = (res) => { res.writeHead(413, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: secret })); };
    const r = await cloudPost('custom-openai-model-a', stream, chatBody);
    expect(r.status).toBe(413);
    expect(r.text).toContain('All configured AI providers failed');
    expect(r.text).not.toContain(secret);
    expect([upA.state.dials, upB.state.dials, upC.state.dials]).toEqual([1, 1, 1]);
  });

  it('returns a failure after all configured upstreams reject rather than looping', async () => {
    upA.state.handler = status(401);
    upB.state.handler = status(402);
    upC.state.handler = status(413);
    const r = await cloudPost('custom-openai-model-a', false, chatBody);
    expect(r.status).toBe(413);
    expect(r.text).toContain('All configured AI providers failed');
    expect(upA.state.dials).toBe(1);
    expect(upB.state.dials).toBe(1);
    expect(upC.state.dials).toBe(1);
    expect(upD.state.dials).toBe(0); // disabled models are excluded
  });
});

describe('proxy end-to-end rotation (real sockets)', () => {
  it('non-stream: 429 -> 401 down the chain -> fallback answers the client', async () => {
    upA.state.handler = status(429);
    upB.state.handler = status(401);
    // upC keeps the default 200 "pong-model-c"

    const r = await cloudPost('custom-openai-model-a', false, chatBody);
    expect(r.status).toBe(200);
    expect(r.text).toContain('pong-model-c');
    expect(upA.state.dials).toBe(1);
    expect(upB.state.dials).toBe(1);
    expect(upC.state.dials).toBe(1);
  }, 15_000);

  it('stream: 200-but-empty stream from primary -> fallback SSE reaches the client', async () => {
    upA.state.handler = sseEmpty;
    upB.state.handler = sse('model-b');

    const r = await cloudPost('custom-openai-model-a', true, chatBody);
    expect(r.status).toBe(200);
    expect(r.text).toContain('data:');
    expect(r.text).toContain('pong-model-b');
    expect(upA.state.dials).toBe(1);
    expect(upB.state.dials).toBe(1);
    expect(upC.state.dials).toBe(0);
  }, 15_000);

  it('stream: fast-fail statuses rotate before anything is committed', async () => {
    upA.state.handler = status(503);
    upB.state.handler = sse('model-b');

    const r = await cloudPost('custom-openai-model-a', true, chatBody);
    expect(r.status).toBe(200);
    expect(r.text).toContain('pong-model-b');
    expect(upA.state.dials).toBe(1);
    expect(upC.state.dials).toBe(0);
  }, 15_000);

  it('keep-alive: back-to-back turns reuse one upstream connection', async () => {
    upC.state.handler = sse('model-c');
    for (let i = 0; i < 3; i++) {
      const r = await cloudPost('custom-openai-model-c', true, chatBody);
      expect(r.status).toBe(200);
      expect(r.text).toContain('pong-model-c');
    }
    expect(upC.state.dials).toBe(3);
    // At most one fresh dial (zero when an earlier test left a pooled socket).
    expect(upC.state.conns).toBeLessThanOrEqual(1);
  }, 15_000);

  it('Auto (Smart Router): virtual model serves the request through exactly one upstream', async () => {
    const r = await cloudPost('custom-auto-router', false, chatBody);
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/pong-model-(a|b|c)/);
    const totalDials = upstreams.reduce((n, u) => n + u.state.dials, 0);
    expect(totalDials).toBe(1);
  }, 15_000);

  it('Auto (Smart Router) toggle OFF -> clear actionable error, no upstream dials', async () => {
    const settingsPath = path.join(h.home, '.ara', 'gateway', 'router_settings.json');
    fs.writeFileSync(settingsPath, JSON.stringify({ autoRouter: false }), 'utf-8');
    try {
      const r = await cloudPost('custom-auto-router', false, chatBody);
      expect(r.status).toBe(400);
      expect(r.text).toContain('turned OFF');
      const totalDials = upstreams.reduce((n, u) => n + u.state.dials, 0);
      expect(totalDials).toBe(0);
    } finally {
      fs.rmSync(settingsPath, { force: true });
    }
  }, 15_000);

  // ── Off Model (disabled) safety net ──────────────────────────────────────

  it('dashboard list marks the disabled model, routing excludes it', async () => {
    const r = await get('/api/models');
    expect(r.status).toBe(200);
    // Management view keeps the entry (so it can be re-enabled) with disabled: true.
    expect(r.text).toContain('"disabled":true');
    // The IDE-facing picks must never reach it.
    expect(upD.state.dials).toBe(0);
  });

  it('stale picker picks a disabled model -> redirects to the best enabled model', async () => {
    const r = await cloudPost('custom-openai-model-d', false, chatBody);
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/pong-model-(a|b|c)/);
    expect(upD.state.dials).toBe(0); // the disabled model itself is never dialed
  }, 15_000);

  it('stale disabled pick announces the Off Model reroute even with the switch notice off', async () => {
    // switchNotice defaults to OFF (no router_settings.json in the temp home),
    // so this note can only come from the forced Off-Model announcement: a
    // silently rerouted answer reads as "the disable didn't work".
    const r = await cloudPost('custom-openai-model-d', false, chatBody);
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/⇄ routed: model-d is Off Model → model-(a|b|c)/);
    expect(r.text).toMatch(/pong-model-(a|b|c)/);
    expect(upD.state.dials).toBe(0);
  }, 15_000);

  it('Auto router never routes to disabled models', async () => {
    const r = await cloudPost('custom-auto-router', false, chatBody);
    expect(r.status).toBe(200);
    expect(upD.state.dials).toBe(0);
    const totalDials = upstreams.reduce((n, u) => n + u.state.dials, 0);
    expect(totalDials).toBe(1);
  }, 15_000);

  // ── Unified Gateway (Anthropic-compatible API, Claude Code flow) ─────────

  it('gateway: corrupt unified key is preserved and returns a controlled error', async () => {
    expect((await get('/api/gateway/key')).status).toBe(200);
    const file = path.join(h.home, 'unified_key.json');
    const saved = fs.readFileSync(file);
    const broken = '{synthetic-corrupt-key';
    try {
      fs.writeFileSync(file, broken);
      expect((await get('/api/gateway/key')).status).toBe(503);
      expect((await post('/api/gateway/regenerate', {})).status).toBe(503);
      expect((await get('/v1/models', { 'x-api-key': 'synthetic' })).status).toBe(401);
      expect((await get('/ara/health')).status).toBe(200);
      expect(fs.readFileSync(file, 'utf8')).toBe(broken);
    } finally { fs.writeFileSync(file, saved); }
  });

  it('gateway: /v1/messages without a key -> 401 anthropic error', async () => {
    const r = await post('/v1/messages', { model: 'claude-sonnet-4-5', max_tokens: 16, messages: [{ role: 'user', content: 'hi' }] });
    expect(r.status).toBe(401);
    expect(r.text).toContain('"type":"error"');
    expect(r.text).toContain('authentication_error');
  });

  it('gateway: claude model name -> auto-routed Anthropic message (non-stream)', async () => {
    const r = await post(
      '/v1/messages',
      { model: 'claude-sonnet-4-5-20250929', max_tokens: 32, messages: [{ role: 'user', content: 'Reply with the single word: pong' }] },
      { 'x-api-key': gatewayKey() },
    );
    expect(r.status).toBe(200);
    const parsed = JSON.parse(r.text);
    expect(parsed.type).toBe('message');
    expect(parsed.role).toBe('assistant');
    expect(parsed.model).toBe('claude-sonnet-4-5-20250929');
    expect(parsed.stop_reason).toBe('end_turn');
    expect(JSON.stringify(parsed.content)).toContain('pong-model-');
  }, 15_000);

  it('gateway: streaming claude request -> valid Anthropic SSE frames', async () => {
    // whichever upstream Auto picks must answer as SSE (the request streams)
    upstreams.forEach((u) => (u.state.handler = sse(u.name)));
    const r = await post(
      '/v1/messages',
      { model: 'claude-3-5-haiku-latest', max_tokens: 32, stream: true, messages: [{ role: 'user', content: 'Reply with the single word: pong' }] },
      { 'x-api-key': gatewayKey() },
    );
    expect(r.status).toBe(200);
    expect(r.text).toContain('event: message_start');
    expect(r.text).toContain('event: content_block_delta');
    expect(r.text).toContain('event: message_stop');
    expect(r.text).toContain('pong-model-');
    expect(r.text.match(/event: message_start/g)?.length).toBe(1);
  }, 15_000);

  it('gateway: exact custom model name pins that model (with rotation)', async () => {
    upB.state.handler = status(429); // pinned pick fails -> rotation kicks in
    const r = await post(
      '/v1/messages',
      { model: 'model-b', max_tokens: 32, messages: [{ role: 'user', content: 'Reply with the single word: pong' }] },
      { 'x-api-key': gatewayKey() },
    );
    expect(r.status).toBe(200);
    expect(r.text).toContain('pong-model-');
    expect(upB.state.dials).toBe(1); // the pinned model was dialed first
  }, 15_000);

  it('gateway: count_tokens and /v1/models', async () => {
    const key = { 'x-api-key': gatewayKey() };
    const ct = await post('/v1/messages/count_tokens', { model: 'claude-sonnet-4-5', messages: [{ role: 'user', content: 'hello world' }] }, key);
    expect(ct.status).toBe(200);
    expect(JSON.parse(ct.text).input_tokens).toBeGreaterThan(0);
    const models = await get('/v1/models', key);
    expect(models.status).toBe(200);
    expect(models.text).toContain('model-a');
    expect(models.text).not.toContain('"id":"model-d"'); // disabled models are not offered
  });
});

// ─── Off Model toggle must not reshuffle placeholder IDs ────────────────────
// The IDE caches placeholder IDs across toggles and proxy restarts. The
// assignment used to sort disabled models last, so disabling the base-slot
// owner of a colliding pair handed its ID to the other model - a stale pick of
// the disabled model then silently resolved to the WRONG model, which reads
// exactly as "the disable didn't work".

describe('placeholder ID stability across Off Model toggles', () => {
  const slotOf = (displayName: string): number => {
    const input = `openai:${displayName}:${displayName}`.toLowerCase();
    return 400 + (crypto.createHash('sha1').update(input).digest().readUInt32BE(0) % 200);
  };

  // Deterministic brute-force: two display names that share one legacy slot.
  const colliding: string[] = [];
  const buckets = new Map<number, string[]>();
  for (let i = 0; colliding.length < 2 && i < 50_000; i++) {
    const dn = `collider-${i}`;
    const slot = slotOf(dn);
    const bucket = buckets.get(slot) || [];
    bucket.push(dn);
    buckets.set(slot, bucket);
    if (bucket.length === 2) colliding.push(...bucket);
  }
  const [dnA, dnB] = colliding;

  const mk = (displayName: string) =>
    ({
      name: 'models/' + displayName,
      displayName,
      description: 'stability test model',
      provider: 'openai',
      apiKey: 'test-key',
      apiUrl: 'http://127.0.0.1:9/v1/chat/completions',
      externalModelName: displayName,
    }) as CustomModel;

  it('found a colliding pair to exercise the legacy-slot disambiguation', () => {
    expect(colliding.length).toBe(2);
    expect(slotOf(dnA)).toBe(slotOf(dnB));
  });

  it('disabling/re-enabling one of two colliding models keeps every ID stable', () => {
    const a = mk(dnA);
    const b = mk(dnB);
    const bothOn = [a, b];
    const aOff = [{ ...a, disabled: true }, b];

    const idA = generateModelPlaceholderId(a, bothOn);
    const idB = generateModelPlaceholderId(b, bothOn);
    expect(idA).not.toBe(idB); // still disambiguated despite the shared slot

    expect(generateModelPlaceholderId(a, aOff)).toBe(idA);
    expect(generateModelPlaceholderId(b, aOff)).toBe(idB);
    expect(generateModelPlaceholderId(a, bothOn)).toBe(idA); // re-enable: back to the same IDs
  });
});

// ─── Tool calls with the real Antigravity app schema ─────────────────────

describe('tool calls end-to-end with the real Antigravity tool schema', () => {
  const APP_TOOLS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'antigravity-app-tools.json'), 'utf-8'));
  const CONF = 'server {\n    listen 443 ssl http2;\n    proxy_set_header Connection "upgrade";\n}\n';

  function capture(handler: (res: http.ServerResponse) => void, sink: { body?: Record<string, unknown> }) {
    upA.server.removeAllListeners('request');
    upA.server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
      upA.state.dials++;
      let b = '';
      req.on('data', (c: Buffer) => (b += c.toString('utf-8')));
      req.on('end', () => {
        sink.body = JSON.parse(b);
        handler(res);
      });
    });
  }

  const sseLines = (res: http.ServerResponse, chunks: unknown[], end = true) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const c of chunks) res.write('data: ' + JSON.stringify(c) + '\n\n');
    if (end) res.write('data: [DONE]\n\n');
    res.end();
  };

  const toolArgsIn = (sseText: string): { name: string; args: Record<string, unknown> }[] => {
    const out: { name: string; args: Record<string, unknown> }[] = [];
    for (const line of sseText.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const j = JSON.parse(line.slice(6));
        for (const c of j.response?.candidates || []) for (const p of c.content?.parts || []) if (p.functionCall) out.push(p.functionCall);
      } catch {
        /* ignore */
      }
    }
    return out;
  };

  it('the stream that looped on 2026-12-02 now reaches the IDE as a valid write_file call', async () => {
    const sink: { body?: Record<string, unknown> } = {};
    capture(
      (res) =>
        sseLines(res, [
          { id: 'x1', model: 'keepalive', choices: [] },
          { id: 'x1', model: 'nemotron', choices: [{ delta: { tool_calls: [{ index: 0, id: 'call-1', type: 'function', function: { name: 'write_file', arguments: '' } }] } }] },
          { id: 'x1', model: 'nemotron', choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify({ Path: 'E:\\AI\\scratch\\eoeo_agent.conf', Content: CONF }) } }] } }] },
          { id: 'x1', model: 'nemotron', choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
        ]),
      sink,
    );
    const r = await cloudPost('custom-openai-model-a', true, { ...chatBody, tools: APP_TOOLS });
    expect(r.status).toBe(200);
    const calls = toolArgsIn(r.text);
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe('write_file');
    expect(calls[0].args).toEqual({ Path: 'E:\\AI\\scratch\\eoeo_agent.conf', Content: CONF, Overwrite: true });

    // What the upstream model received: 23 tools, clean JSON Schema.
    const tools = (sink.body as { tools: { function: { name: string } }[] }).tools;
    expect(tools).toHaveLength(23);
    const schemaText = JSON.stringify(tools);
    expect(schemaText).not.toMatch(/"(minLength|minItems|maxItems)":"/);
    expect(schemaText).not.toMatch(/"type":"[A-Z]/);
  }, 15_000);

  it('old-dialect tool names and arguments are fitted; a stream without finish_reason is flushed', async () => {
    capture(
      (res) =>
        sseLines(
          res,
          [
            { id: 'x2', choices: [{ delta: { tool_calls: [{ index: 0, id: 'c-a', function: { name: 'view_file', arguments: '{"AbsolutePath":"E:\\\\a.py","StartLine":"3"}' } }] } }] },
            { id: 'x2', choices: [{ delta: { tool_calls: [{ index: 1, id: 'c-b', function: { name: 'run_command', arguments: '{"command":"git status"}' } }] } }] },
          ],
          false,
        ),
      {},
    );
    const r = await cloudPost('custom-openai-model-a', true, { ...chatBody, tools: APP_TOOLS });
    expect(r.status).toBe(200);
    const calls = toolArgsIn(r.text);
    expect(calls.map((c) => c.name)).toEqual(['read_file', 'run_command']);
    expect(calls[0].args).toEqual({ Path: 'E:\\a.py', StartLine: 3 });
    expect(calls[1].args).toEqual({ CommandLine: 'git status', toolSummary: 'Run git status', WaitMsBeforeAsync: 5000 });
  }, 15_000);

  it('non-stream: tool results go back to the model paired with their call ids', async () => {
    const sink: { body?: Record<string, unknown> } = {};
    capture((res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'done' } }] }));
    }, sink);
    const body = {
      tools: APP_TOOLS,
      contents: [
        { role: 'user', parts: [{ text: 'read both' }] },
        { role: 'model', parts: [{ functionCall: { name: 'read_file', args: { Path: '/a' }, id: 'A1' } }, { functionCall: { name: 'read_file', args: { Path: '/b' }, id: 'B1' } }] },
        { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: { output: 'a' } } }, { functionResponse: { name: 'read_file', response: { output: 'b' } } }] },
      ],
    };
    const r = await cloudPost('custom-openai-model-a', false, body);
    expect(r.status).toBe(200);
    const msgs = (sink.body as { messages: { role: string; tool_call_id?: string }[] }).messages;
    expect(msgs.filter((m) => m.role === 'tool').map((m) => m.tool_call_id)).toEqual(['A1', 'B1']);
  }, 15_000);
});

// ─── Parallel sub-agents (team work) over real sockets ───────────────────

describe('parallel sub-agents end-to-end', () => {
  const APP_TOOLS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'antigravity-app-tools.json'), 'utf-8'));
  const settingsFile = () => path.join(h.home, '.ara', 'gateway', 'router_settings.json');

  const callsIn = (sseText: string): { name: string; args: Record<string, unknown>; id?: string }[] => {
    const out: { name: string; args: Record<string, unknown>; id?: string }[] = [];
    for (const line of sseText.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const j = JSON.parse(line.slice(6));
        for (const c of j.response?.candidates || []) for (const p of c.content?.parts || []) if (p.functionCall) out.push(p.functionCall);
      } catch {
        /* ignore */
      }
    }
    return out;
  };

  /** Upstream that waits for `n` requests, then streams their answers interleaved. */
  function interleaved(n: number, answer: (body: Record<string, unknown>) => unknown[][]): { seen: Record<string, unknown>[] } {
    const pending: { body: Record<string, unknown>; res: http.ServerResponse }[] = [];
    const seen: Record<string, unknown>[] = [];
    upA.server.removeAllListeners('request');
    upA.server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
      let b = '';
      req.on('data', (c: Buffer) => (b += c.toString('utf-8')));
      req.on('end', () => {
        const body = JSON.parse(b);
        seen.push(body);
        pending.push({ body, res });
        if (pending.length < n) return;
        const batch = pending.splice(0);
        const plans = batch.map((p) => ({ res: p.res, chunks: answer(p.body).flat() }));
        for (const p of plans) p.res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        const max = Math.max(...plans.map((p) => p.chunks.length));
        // One round every 15 ms, so the gateway really receives the streams
        // interleaved (chunk 1 of every stream, then chunk 2 of every stream...).
        let i = 0;
        const tick = (): void => {
          if (i >= max) {
            for (const p of plans) {
              p.res.write('data: [DONE]\n\n');
              p.res.end();
            }
            return;
          }
          for (const p of plans) if (i < p.chunks.length) p.res.write('data: ' + JSON.stringify(p.chunks[i]) + '\n\n');
          i++;
          setTimeout(tick, 15);
        };
        tick();
      });
    });
    return { seen };
  }

  const taskOf = (body: Record<string, unknown>): string => {
    const msgs = body.messages as { role: string; content: string }[];
    return msgs.find((m) => m.role === 'user')?.content || '';
  };

  it('three sub-agents streaming at once (same chunk id, worst case) each get only their own tool call', async () => {
    // Providers that reuse one id for every stream used to share one buffer.
    interleaved(3, (body) => {
      const task = taskOf(body);
      const file = 'E:\\proj\\' + task.split(' ').pop() + '.ts';
      const args = JSON.stringify({ Path: file, Content: '// ' + task });
      return [
        [{ id: 'chatcmpl-shared', model: 'm', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call-' + task.length, type: 'function', function: { name: 'write_file', arguments: '' } }] } }] }],
        [{ id: 'chatcmpl-shared', model: 'm', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(0, 15) } }] } }] }],
        [{ id: 'chatcmpl-shared', model: 'm', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(15) } }] } }] }],
        [{ id: 'chatcmpl-shared', model: 'm', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }],
      ];
    });
    const sub = (task: string) =>
      cloudPost('custom-openai-model-a', true, {
        systemInstruction: { parts: [{ text: 'You are a worker sub-agent.' }] },
        contents: [{ role: 'user', parts: [{ text: 'build module ' + task }] }],
        tools: APP_TOOLS,
      });
    const [r1, r2, r3] = await Promise.all([sub('alpha'), sub('beta'), sub('gamma')]);
    for (const [r, name] of [
      [r1, 'alpha'],
      [r2, 'beta'],
      [r3, 'gamma'],
    ] as const) {
      expect(r.status).toBe(200);
      const calls = callsIn(r.text);
      expect(calls).toHaveLength(1);
      expect(calls[0].name).toBe('write_file');
      expect(calls[0].args.Path).toBe('E:\\proj\\' + name + '.ts');
      expect(calls[0].args.Content).toBe('// build module ' + name);
    }
  }, 15_000);

  it('a lead that splits work in one response: parallel invoke_subagent calls reach the IDE with valid arguments', async () => {
    interleaved(1, () => {
      const calls = [
        { agent_type: 'general-purpose', task: 'Build the API routes in src/api', model: 'gpt-5', workspace: 'current' },
        { subagent_type: 'researcher', prompt: 'Find the best charting library', title: 'Research' },
        { TypeName: 'self', Role: 'UI', Prompt: 'Build the login page in src/ui', Model: 'pro' },
      ];
      return [
        calls.map((a, i) => ({
          id: 'lead',
          model: 'm',
          choices: [{ index: 0, delta: { tool_calls: [{ index: i, id: 'sub-' + i, type: 'function', function: { name: 'invoke_subagent', arguments: JSON.stringify(a) } }] } }],
        })),
        [{ id: 'lead', model: 'm', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }],
      ];
    });
    const r = await cloudPost('custom-openai-model-a', true, {
      contents: [{ role: 'user', parts: [{ text: 'split this between parallel sub-agents' }] }],
      tools: APP_TOOLS,
    });
    expect(r.status).toBe(200);
    const calls = callsIn(r.text);
    expect(calls.map((c) => c.name)).toEqual(['invoke_subagent', 'invoke_subagent', 'invoke_subagent']);
    expect(calls.map((c) => c.id)).toEqual(['sub-0', 'sub-1', 'sub-2']);
    expect(calls[0].args).toEqual({
      TypeName: 'self',
      Prompt: 'Build the API routes in src/api',
      Role: 'Build the API routes in src/api',
      Model: 'inherit',
      Workspace: 'inherit',
    });
    expect(calls[1].args).toEqual({ TypeName: 'research', Prompt: 'Find the best charting library', Role: 'Research' });
    expect(calls[2].args).toEqual({ TypeName: 'self', Role: 'UI', Prompt: 'Build the login page in src/ui', Model: 'inherit' });

    const team = JSON.parse((await get('/api/team')).text);
    const lead = team.agents.find((a: { label: string }) => a.label === 'split this between parallel sub-agents');
    expect(lead.delegations).toBe(3);
  }, 15_000);

  it('a cancelled sub-agent does not break the next request (missing result gets a placeholder)', async () => {
    const { seen } = interleaved(1, () => [[{ id: 'x', model: 'm', choices: [{ index: 0, delta: { content: 'ok' }, finish_reason: 'stop' }] }]]);
    const r = await cloudPost('custom-openai-model-a', true, {
      tools: APP_TOOLS,
      contents: [
        { role: 'user', parts: [{ text: 'go' }] },
        {
          role: 'model',
          parts: [
            { functionCall: { name: 'invoke_subagent', args: { TypeName: 'self', Role: 'a', Prompt: 'a' }, id: 'S1' } },
            { functionCall: { name: 'invoke_subagent', args: { TypeName: 'self', Role: 'b', Prompt: 'b' }, id: 'S2' } },
          ],
        },
        { role: 'user', parts: [{ functionResponse: { name: 'invoke_subagent', id: 'S1', response: { output: 'started' } } }, { text: 'Subagent a finished: done.' }] },
      ],
    });
    expect(r.status).toBe(200);
    const msgs = seen[0].messages as { role: string; tool_call_id?: string; content: string }[];
    const tools = msgs.filter((m) => m.role === 'tool');
    expect(tools.map((m) => m.tool_call_id)).toEqual(['S1', 'S2']);
    expect(tools[1].content).toMatch(/no result/);
    expect(msgs[msgs.length - 1]).toEqual({ role: 'user', content: 'Subagent a finished: done.' });
  }, 15_000);

  it('parallel limit: requests over the limit wait for a free lane instead of hitting the provider at once', async () => {
    fs.writeFileSync(settingsFile(), JSON.stringify({ autoRouter: true, araMode: true, switchNotice: false, parallelLimit: 1, teamSameModel: true }));
    let live = 0;
    let peak = 0;
    upA.server.removeAllListeners('request');
    upA.server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
      req.resume();
      req.on('end', () => {
        live++;
        peak = Math.max(peak, live);
        setTimeout(() => {
          live--;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
        }, 60);
      });
    });
    try {
      const rs = await Promise.all(
        ['one', 'two', 'three'].map((t) => cloudPost('custom-openai-model-a', false, { contents: [{ role: 'user', parts: [{ text: t }] }] })),
      );
      expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(peak).toBe(1);
    } finally {
      fs.rmSync(settingsFile(), { force: true });
    }
  }, 15_000);
});
