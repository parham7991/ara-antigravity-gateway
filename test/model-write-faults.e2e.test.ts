/** Fault injection around dashboard model writes; all files are disposable. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';

const h = vi.hoisted(() => ({ home: '', modelPath: '', fault: '', triggered: 0, collision: '' }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return {
    ...fs,
    readFileSync: (...args: Parameters<typeof fs.readFileSync>) => {
      const result = fs.readFileSync(...args);
      if (String(args[0]) === h.modelPath && h.fault === 'external-edit') {
        h.triggered++;
        h.fault = '';
        const modified = JSON.parse(String(result));
        modified.models[0].description = 'fixture concurrent edit';
        fs.writeFileSync(h.modelPath, JSON.stringify(modified));
      }
      return result;
    },
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      if (String(args[0]) === h.modelPath && h.fault === 'seed-race') {
        h.triggered++; h.fault = '';
        fs.writeFileSync(h.modelPath, JSON.stringify({ models: [], owner: 'concurrent seed' }));
      }
      if (String(args[0]).startsWith(h.modelPath + '.ara-tmp-') && h.fault === 'during-stage') {
        h.triggered++; h.fault = '';
        const modified = JSON.parse(fs.readFileSync(h.modelPath, 'utf8'));
        modified.models[0].description = 'fixture staged edit';
        fs.writeFileSync(h.modelPath, JSON.stringify(modified));
      }
      if (String(args[0]).startsWith(h.modelPath + '.ara-tmp-') && ['write', 'partial', 'collision'].includes(h.fault)) {
        h.triggered++;
        if (h.fault === 'partial') fs.writeFileSync(args[0], 'partial staged data', { flag: 'wx', mode: 0o600 });
        if (h.fault === 'collision') { h.collision = String(args[0]); fs.writeFileSync(args[0], 'other writer fixture', { flag: 'wx', mode: 0o600 }); }
        throw Object.assign(new Error('synthetic staged write failure'), { code: h.fault === 'collision' ? 'EEXIST' : 'ENOSPC' });
      }
      return fs.writeFileSync(...args);
    },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      if (String(args[0]).startsWith(h.modelPath + '.ara-tmp-') && ['rename', 'rename-exists'].includes(h.fault)) {
        h.triggered++;
        throw Object.assign(new Error('synthetic staged rename failure'), { code: h.fault === 'rename-exists' ? 'EEXIST' : 'EIO' });
      }
      return fs.renameSync(...args);
    },
  };
});
vi.mock('../src/platform/paths', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  h.home = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-model-write-fault-'));
  const dataDir = () => { const d = path.join(h.home, 'data'); fs.mkdirSync(d, { recursive: true }); return d; };
  h.modelPath = path.join(dataDir(), 'custom_models.json');
  return { homeDir: () => h.home, dataDir, dataFile: (name: string) => path.join(dataDir(), name), logDir: () => path.join(dataDir(), 'logs'), migrateLegacyData: () => [] };
});
vi.mock('../src/platform/log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
import { startProxy, stopProxy, getProxyPort } from '../src/gateway/server';
import { resetKeyCache } from '../src/platform/keystore';

const original = JSON.stringify({ models: [{ name: 'models/example', displayName: 'example', provider: 'openai', apiUrl: 'http://127.0.0.1:1/v1', apiKey: 'synthetic-only', encrypted: false }] }, null, 2) + '\n';

beforeAll(async () => {
  vi.stubEnv('ARA_KEYRING_FILE', path.join(h.home, 'keyring.key'));
  vi.stubEnv('ARA_UNIFIED_KEY_FILE', path.join(h.home, 'unified_key.json'));
  vi.stubEnv('ARA_PORT', '0');
  fs.writeFileSync(process.env.ARA_KEYRING_FILE!, Buffer.alloc(32, 7).toString('base64'));
  fs.writeFileSync(h.modelPath, original); resetKeyCache();
  await startProxy();
});
beforeEach(() => { h.fault = ''; h.triggered = 0; h.collision = ''; fs.writeFileSync(h.modelPath, original); });
afterAll(async () => { await stopProxy(); resetKeyCache(); vi.unstubAllEnvs(); fs.rmSync(h.home, { recursive: true, force: true }); });

function toggle(): Promise<number> {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify({ name: 'models/example', disabled: true }));
    const req = http.request({ host: '127.0.0.1', port: getProxyPort(), method: 'POST', path: '/api/models/toggle', headers: { 'content-type': 'application/json', 'content-length': body.length } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode || 0)); });
    req.on('error', reject); req.end(body);
  });
}

function add(): Promise<number> {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify({ provider: 'openai', id: 'new', apiKey: 'synthetic-new', apiUrl: 'http://127.0.0.1:1/v1' }));
    const req = http.request({ host: '127.0.0.1', port: getProxyPort(), method: 'POST', path: '/api/models', headers: { 'content-type': 'application/json', 'content-length': body.length } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode || 0)); });
    req.on('error', reject); req.end(body);
  });
}

describe('dashboard model write fault behavior', () => {
  it.each(['write', 'partial', 'rename', 'rename-exists'])('preserves the existing file on synthetic %s failure', async (mode) => {
    h.fault = mode;
    expect(await toggle()).toBe(500);
    expect(h.triggered).toBe(1);
    expect(fs.readFileSync(h.modelPath, 'utf8')).toBe(original);
    expect(fs.readdirSync(path.dirname(h.modelPath)).filter((name) => name.includes('.ara-tmp-'))).toEqual([]);
  });
  it('refuses a lock held by another model writer without changing data', async () => {
    const lock = h.modelPath + '.lock'; fs.writeFileSync(lock, 'other-writer');
    try {
      expect(await toggle()).toBe(500);
      expect(fs.readFileSync(lock, 'utf8')).toBe('other-writer');
      expect(fs.readFileSync(h.modelPath, 'utf8')).toBe(original);
    } finally { fs.rmSync(lock, { force: true }); }
  });
  it('does not overwrite a concurrently created first-run model file', async () => {
    fs.rmSync(h.modelPath); h.fault = 'seed-race';
    expect(await add()).toBe(500);
    expect(h.triggered).toBe(1);
    expect(fs.readFileSync(h.modelPath, 'utf8')).toBe(JSON.stringify({ models: [], owner: 'concurrent seed' }));
  });
  it('detects a source edit during staging and discards only its own temporary file', async () => {
    h.fault = 'during-stage';
    expect(await toggle()).toBe(500);
    expect(h.triggered).toBe(1);
    const modified = JSON.parse(fs.readFileSync(h.modelPath, 'utf8'));
    expect(modified.models[0].description).toBe('fixture staged edit');
    expect(modified.models[0].disabled).toBeUndefined();
    expect(fs.readdirSync(path.dirname(h.modelPath)).filter((name) => name.includes('.ara-tmp-'))).toEqual([]);
  });
  it('refuses to overwrite a changed source read after the initial model load', async () => {
    h.fault = 'external-edit';
    expect(await toggle()).toBe(500);
    expect(h.triggered).toBe(1);
    const modified = JSON.parse(fs.readFileSync(h.modelPath, 'utf8'));
    expect(modified.models[0].description).toBe('fixture concurrent edit');
    expect(modified.models[0].disabled).toBeUndefined();
  });
  it('does not remove a colliding temporary file belonging to another writer', async () => {
    h.fault = 'collision';
    try {
      expect(await toggle()).toBe(500);
      expect(h.triggered).toBe(1);
      expect(fs.readFileSync(h.modelPath, 'utf8')).toBe(original);
      expect(fs.readFileSync(h.collision, 'utf8')).toBe('other writer fixture');
    } finally { if (h.collision) fs.rmSync(h.collision, { force: true }); }
  });
  it('successfully writes an encrypted toggled model without a fault', async () => {
    expect(await toggle()).toBe(200);
    const data = JSON.parse(fs.readFileSync(h.modelPath, 'utf8'));
    expect(data.models[0].disabled).toBe(true);
    expect(data.models[0].apiKey).toMatch(/^ara1:/);
    expect(JSON.stringify(data)).not.toContain('synthetic-only');
  });
});
