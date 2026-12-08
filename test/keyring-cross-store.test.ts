import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptString, resetKeyCache } from '../src/platform/keystore';
let root: string, key: string; let oldDir: string | undefined, oldKey: string | undefined;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-cross-store-')); key = path.join(root, 'keyring.key'); oldDir = process.env.ARA_DATA_DIR; oldKey = process.env.ARA_KEYRING_FILE; process.env.ARA_DATA_DIR = root; process.env.ARA_KEYRING_FILE = key; resetKeyCache(); vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { resetKeyCache(); if (oldDir === undefined) delete process.env.ARA_DATA_DIR; else process.env.ARA_DATA_DIR = oldDir; if (oldKey === undefined) delete process.env.ARA_KEYRING_FILE; else process.env.ARA_KEYRING_FILE = oldKey; vi.restoreAllMocks(); fs.rmSync(root, { recursive: true, force: true }); });
describe('cross-store missing-key protection', () => {
  it('does not create a new key for phone encryption when models need the missing original', () => {
    const encrypted = encryptString('synthetic-model'); fs.writeFileSync(path.join(root, 'custom_models.json'), JSON.stringify({ models: [{ apiKey: encrypted, encrypted: true }] })); fs.rmSync(key); resetKeyCache();
    expect(() => encryptString('synthetic-phone')).toThrow(); expect(fs.existsSync(key)).toBe(false);
  });
  it('does not create a new key for models while phone needs the missing original', () => {
    const encrypted = encryptString('synthetic-phone'); fs.writeFileSync(path.join(root, 'phone.json'), JSON.stringify({ token: encrypted })); fs.rmSync(key); resetKeyCache();
    expect(() => encryptString('synthetic-model')).toThrow(); expect(fs.existsSync(key)).toBe(false);
  });
  it('does not invent a new key when existing encrypted-store contents are unreadable', () => {
    fs.writeFileSync(path.join(root, 'phone.json'), '{ malformed'); expect(() => encryptString('new synthetic key')).toThrow(); expect(fs.existsSync(key)).toBe(false);
  });
  it('does not ignore a duplicate escaped token field while considering key creation', () => {
    fs.writeFileSync(path.join(root, 'phone.json'), '{"token":"ara1:old.cipher.text","\\u0074oken":"plain"}');
    expect(() => encryptString('new synthetic key')).toThrow(); expect(fs.existsSync(key)).toBe(false);
  });
  it('rejects invalid UTF-8 in a known credential store before creating a key', () => {
    fs.writeFileSync(path.join(root, 'phone.json'), Buffer.concat([Buffer.from('{"token":"'), Buffer.from([0xff]), Buffer.from('"}')]));
    expect(() => encryptString('new synthetic key')).toThrow(); expect(fs.existsSync(key)).toBe(false);
  });
  it('does not create a key when an encrypted model record is structurally invalid', () => {
    fs.writeFileSync(path.join(root, 'custom_models.json'), JSON.stringify({ models: [{ encrypted: true }] }));
    expect(() => encryptString('new synthetic key')).toThrow(); expect(fs.existsSync(key)).toBe(false);
  });
  it('does not encrypt using a cached key after the on-disk key is deleted', () => {
    encryptString('first synthetic key'); fs.rmSync(key); expect(() => encryptString('second synthetic key')).toThrow(); expect(fs.existsSync(key)).toBe(false);
  });
  it('does not silently switch or reuse a cached key after the on-disk key changes', () => {
    encryptString('first synthetic key'); const replacement = Buffer.alloc(32, 13).toString('base64'); fs.writeFileSync(key, replacement);
    expect(() => encryptString('second synthetic key')).toThrow();
    expect(() => encryptString('third synthetic key')).toThrow();
    expect(fs.readFileSync(key, 'utf8')).toBe(replacement);
  });
});
