import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrateModelCopy } from '../src/platform/modelMigration';
import { decryptString, encryptString, resetKeyCache } from '../src/platform/keystore';
let root: string; let source: string; let key: string; let out: string;
let savedEnv: string | undefined;
beforeEach(() => {
  savedEnv = process.env.ARA_KEYRING_FILE; root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-copy-migration-'));
  source = path.join(root, 'models.json'); key = path.join(root, 'ring.key'); out = path.join(root, 'output');
  fs.writeFileSync(key, Buffer.alloc(32, 77).toString('base64')); process.env.ARA_KEYRING_FILE = key; resetKeyCache();
});
afterEach(() => { resetKeyCache(); if (savedEnv === undefined) delete process.env.ARA_KEYRING_FILE; else process.env.ARA_KEYRING_FILE = savedEnv; fs.rmSync(root, { recursive: true, force: true }); });
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
describe('offline non-destructive model migration', () => {
  it('backs up exact bytes and transforms plaintext, fallback and AES without dropping unknown fields', () => {
    const encrypted = encryptString('synthetic-aes'); resetKeyCache();
    const original = Buffer.from(JSON.stringify({ extra: { keep: true }, models: [
      { name: 'plain', apiKey: 'synthetic-plain', extra: { nested: 'keep' } },
      { name: 'legacy', apiKey: 'fallback:' + Buffer.from('synthetic-fallback').toString('base64'), encrypted: true },
      { name: 'aes', apiKey: encrypted, encrypted: true },
      { name: 'none', apiKey: 'none', encrypted: false },
    ] }, null, 3) + '\n'); fs.writeFileSync(source, original); const ring = fs.readFileSync(key);
    expect(migrateModelCopy(source, key, out).count).toBe(4);
    expect(fs.readFileSync(source)).toEqual(original); expect(fs.readFileSync(key)).toEqual(ring);
    expect(fs.readFileSync(path.join(out, 'original-models.json'))).toEqual(original); expect(fs.readFileSync(path.join(out, 'original-keyring.key'))).toEqual(ring);
    const migrated = fs.readFileSync(path.join(out, 'migrated-models.json')); const value = JSON.parse(migrated.toString());
    expect(value.extra).toEqual({ keep: true }); expect(value.models[0].extra).toEqual({ nested: 'keep' });
    for (let i = 0; i < 3; i++) expect(value.models[i].apiKey).toMatch(/^ara1:/);
    expect(value.models.map((m: { apiKey: string }) => decryptString(m.apiKey))).toEqual(['synthetic-plain', 'synthetic-fallback', 'synthetic-aes', 'none']);
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
    expect(manifest.originalModelsSha256).toBe(sha(original)); expect(manifest.originalKeyringSha256).toBe(sha(ring)); expect(manifest.migratedModelsSha256).toBe(sha(migrated));
    if (process.platform !== 'win32') for (const f of ['original-models.json', 'original-keyring.key', 'migrated-models.json', 'manifest.json']) expect(fs.statSync(path.join(out, f)).mode & 0o077).toBe(0);
  });
  it.each([
    '{"models":[{"name":"x", "apiKey":"a", "apiKey":"b"}]}',
    '{"models":[], "metadata":{"a":1,"\\u0061":2}}',
    '{"models":[],"count":9007199254740993}',
    '{"models":[],"weight":0.10000000000000001}',
    '{"models":[],"value":1e400}',
    '{"models": [}',
    JSON.stringify({ models: [{ apiKey: { not: 'string' } }] }),
  ])('rejects malformed or ambiguous input without touching it', (content) => {
    fs.writeFileSync(source, content); expect(() => migrateModelCopy(source, key, out)).toThrow();
    expect(fs.readFileSync(source, 'utf8')).toBe(content); expect(fs.existsSync(out)).toBe(false);
  });
  it.each(['enc:unreadable', 'fallback:???', 'ara1:bad.bad.bad'])('preserves original and backup on unreadable credential %s', (credential) => {
    const content = JSON.stringify({ models: [{ apiKey: credential, encrypted: true }] }); fs.writeFileSync(source, content);
    expect(() => migrateModelCopy(source, key, out)).toThrow();
    expect(fs.readFileSync(source, 'utf8')).toBe(content); expect(fs.readFileSync(path.join(out, 'original-models.json'), 'utf8')).toBe(content);
    expect(fs.existsSync(path.join(out, 'manifest.json'))).toBe(false);
  });
  it('rejects an existing output and does not overwrite any file there', () => {
    fs.writeFileSync(source, '{"models":[]}'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'keep'), 'untouched');
    expect(() => migrateModelCopy(source, key, out)).toThrow(); expect(fs.readFileSync(path.join(out, 'keep'), 'utf8')).toBe('untouched');
  });
  it('does not create a missing or replace a corrupted input keyring', () => {
    fs.writeFileSync(source, '{"models":[]}'); fs.rmSync(key);
    expect(() => migrateModelCopy(source, key, out)).toThrow(); expect(fs.existsSync(key)).toBe(false); expect(fs.existsSync(out)).toBe(false);
    fs.writeFileSync(key, 'broken'); expect(() => migrateModelCopy(source, key, out)).toThrow(); expect(fs.readFileSync(key, 'utf8')).toBe('broken');
  });
});
