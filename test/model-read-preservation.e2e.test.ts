/** Real keystore + gateway, synthetic credentials and isolated temp directory. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as http from 'node:http';

const fixture = vi.hoisted(() => ({ home: '' }));
vi.mock('../src/platform/paths', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  fixture.home = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-model-preservation-'));
  const dataDir = () => { const p = path.join(fixture.home, 'data'); fs.mkdirSync(p, { recursive: true }); return p; };
  return { homeDir: () => fixture.home, dataDir, dataFile: (name: string) => path.join(dataDir(), name), logDir: () => path.join(dataDir(), 'logs'), migrateLegacyData: () => [] };
});
vi.mock('../src/platform/log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { startProxy, stopProxy, getProxyPort } from '../src/gateway/server';
import { encryptString, resetKeyCache } from '../src/platform/keystore';
import { setPhoneSettingsFile, savePhoneSettings, updatePhoneSettings, PHONE_DEFAULTS } from '../src/gateway/phone/hub';

const file = () => path.join(fixture.home, 'data', 'custom_models.json');
let original = '';
let ring = '';
let provider: http.Server;
const seen: string[] = [];

beforeAll(async () => {
  vi.stubEnv('ARA_KEYRING_FILE', path.join(fixture.home, 'keyring.key'));
  vi.stubEnv('ARA_UNIFIED_KEY_FILE', path.join(fixture.home, 'unified_key.json'));
  vi.stubEnv('ARA_PORT', '0');
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  provider = http.createServer((req, res) => {
    seen.push(String(req.headers.authorization || ''));
    req.resume(); req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'fixture-pong' } }] }));
    });
  });
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const providerPort = (provider.address() as import('node:net').AddressInfo).port;
  const encrypted = encryptString('synthetic-encrypted-secret-123');
  ring = fs.readFileSync(process.env.ARA_KEYRING_FILE!, 'utf8');
  const model = (name: string, apiKey: string, isEncrypted = false) => ({ name: 'models/' + name, displayName: name, provider: 'openai', apiUrl: `http://127.0.0.1:${providerPort}/v1/chat/completions`, externalModelName: name, apiKey, encrypted: isEncrypted });
  original = JSON.stringify({ metadata: { keep: 'untouched' }, models: [
    model('plain', 'synthetic-plain-secret-123'),
    model('aes', encrypted, true),
    model('legacy', 'fallback:' + Buffer.from('synthetic-legacy-secret-123').toString('base64'), true),
  ] }, null, 3) + '\n';
  fs.writeFileSync(file(), original);
  resetKeyCache();
  await startProxy();
});

afterAll(async () => {
  await stopProxy();
  provider.closeAllConnections();
  await new Promise<void>((resolve) => provider.close(() => resolve()));
  resetKeyCache();
  vi.unstubAllEnvs();
  fs.rmSync(fixture.home, { recursive: true, force: true });
});

function listModels(): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: getProxyPort(), path: '/api/models' }, (r) => {
      let body = ''; r.on('data', (c: Buffer) => { body += c.toString(); });
      r.on('end', () => resolve({ status: r.statusCode || 0, body }));
    }).on('error', reject);
  });
}

function generate(name: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify({ model: 'custom-openai-' + name, request: { contents: [{ role: 'user', parts: [{ text: 'hello fixture' }] }] } }));
    const req = http.request({ host: '127.0.0.1', port: getProxyPort(), path: '/v1internal:generateContent', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': data.length } }, (r) => {
      let body = ''; r.on('data', (c: Buffer) => { body += c.toString(); });
      r.on('end', () => resolve({ status: r.statusCode || 0, body }));
    });
    req.on('error', reject); req.end(data);
  });
}

function postJson(url: string, data: object): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(JSON.stringify(data));
    const req = http.request({ host: '127.0.0.1', port: getProxyPort(), path: url, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': encoded.length } }, (r) => {
      let body = ''; r.on('data', (c: Buffer) => { body += c.toString(); });
      r.on('end', () => resolve({ status: r.statusCode || 0, body }));
    });
    req.on('error', reject); req.end(encoded);
  });
}

describe('read-only model load with real keystore', () => {
  it('reads plaintext, AES and legacy entries without rewriting model or keyring files', async () => {
    const r = await listModels();
    expect(r.status).toBe(200);
    for (const name of ['plain', 'aes', 'legacy']) expect(r.body).toContain(name);
    expect(r.body).not.toContain('synthetic-plain-secret-123');
    expect(r.body).not.toContain('synthetic-encrypted-secret-123');
    expect(r.body).not.toContain('synthetic-legacy-secret-123');
    expect(fs.readFileSync(file(), 'utf8')).toBe(original);
    expect(fs.readFileSync(process.env.ARA_KEYRING_FILE!, 'utf8')).toBe(ring);
    expect(fs.existsSync(file() + '.bak')).toBe(false);
  });
  it('does not overwrite unreadable ciphertext on a dashboard edit when the keyring is missing', async () => {
    const keyFile = process.env.ARA_KEYRING_FILE!;
    fs.rmSync(keyFile); resetKeyCache();
    try {
      for (const [route, body] of [
        ['/api/models/toggle', { name: 'models/plain', disabled: true }],
        ['/api/models/delete', { name: 'models/plain' }],
        ['/api/models', { provider: 'openai', id: 'added', apiKey: 'synthetic-new', apiUrl: 'http://127.0.0.1:1/v1' }],
      ] as Array<[string, object]>) {
        const result = await postJson(route, body);
        expect(result.status).toBe(500);
        expect(fs.readFileSync(file(), 'utf8')).toBe(original);
        expect(fs.existsSync(keyFile)).toBe(false);
      }
    } finally { fs.writeFileSync(keyFile, ring); fs.writeFileSync(file(), original); resetKeyCache(); }
  });
  it('does not rewrite plaintext model data if encryption fails on an edit', async () => {
    const keyFile = process.env.ARA_KEYRING_FILE!;
    const plain = JSON.stringify({ metadata: 'keep', models: [{ name: 'models/plain-only', displayName: 'plain-only', provider: 'openai', apiUrl: 'http://127.0.0.1:1/v1', apiKey: 'synthetic-plain', encrypted: false }] });
    fs.writeFileSync(file(), plain); fs.writeFileSync(keyFile, 'invalid'); resetKeyCache();
    try {
      const result = await postJson('/api/models/toggle', { name: 'models/plain-only', disabled: true });
      expect(result.status).toBe(500);
      expect(fs.readFileSync(file(), 'utf8')).toBe(plain);
      expect(fs.readFileSync(keyFile, 'utf8')).toBe('invalid');
    } finally { fs.writeFileSync(file(), original); fs.writeFileSync(keyFile, ring); resetKeyCache(); }
  });
  it('does not rewrite phone settings if a replacement token cannot be encrypted', () => {
    const phoneFile = path.join(fixture.home, 'phone-settings.json');
    setPhoneSettingsFile(phoneFile);
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 'synthetic-phone-token-123', chatId: '4242' });
    const before = fs.readFileSync(phoneFile, 'utf8');
    const keyFile = process.env.ARA_KEYRING_FILE!;
    fs.writeFileSync(keyFile, 'invalid'); resetKeyCache();
    try {
      expect(() => updatePhoneSettings({ token: 'synthetic-replacement-token' })).toThrow('encryption');
      expect(fs.readFileSync(phoneFile, 'utf8')).toBe(before);
      expect(fs.readFileSync(keyFile, 'utf8')).toBe('invalid');
    } finally { fs.writeFileSync(keyFile, ring); resetKeyCache(); setPhoneSettingsFile(null); }
  });
  it('does not overwrite an unreadable phone token when another phone option is changed', () => {
    const phoneFile = path.join(fixture.home, 'phone-settings.json');
    setPhoneSettingsFile(phoneFile);
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 'synthetic-phone-token-123', chatId: '4242' });
    const before = fs.readFileSync(phoneFile, 'utf8');
    const keyFile = process.env.ARA_KEYRING_FILE!;
    fs.rmSync(keyFile); resetKeyCache();
    try {
      expect(() => updatePhoneSettings({ away: true })).toThrow();
      expect(fs.readFileSync(phoneFile, 'utf8')).toBe(before);
      expect(fs.existsSync(keyFile)).toBe(false);
    } finally { fs.writeFileSync(keyFile, ring); resetKeyCache(); setPhoneSettingsFile(null); }
  });
  it('routes each legacy or AES key correctly to an isolated fake provider without rewriting storage', async () => {
    seen.length = 0;
    for (const name of ['plain', 'aes', 'legacy']) {
      const result = await generate(name);
      expect(result.status).toBe(200);
      expect(result.body).toContain('fixture-pong');
    }
    expect(seen).toEqual(['Bearer synthetic-plain-secret-123', 'Bearer synthetic-encrypted-secret-123', 'Bearer synthetic-legacy-secret-123']);
    expect(fs.readFileSync(file(), 'utf8')).toBe(original);
    expect(fs.readFileSync(process.env.ARA_KEYRING_FILE!, 'utf8')).toBe(ring);
  });
});
