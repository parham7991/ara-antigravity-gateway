import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptString, encryptString, keyringProtectionMode, resetKeyCache } from '../src/platform/keystore';
import { getUnifiedKey, hasUnifiedKey, protectUnifiedKey, unifiedKeyStatus } from '../src/gateway/unifiedGateway';
import { keyStatus, migrateLegacyModels, protectKeyring, ringState } from '../src/platform/keyMigration';

let root: string; let ring: string; let unified: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-keyprot-'));
  ring = path.join(root, 'keyring.key'); unified = path.join(root, 'unified_key.json');
  vi.stubEnv('ARA_DATA_DIR', root); vi.stubEnv('ARA_KEYRING_FILE', ring); vi.stubEnv('ARA_UNIFIED_KEY_FILE', unified);
  vi.stubEnv('ARA_KEYRING_PROTECTION', 'plain');
  resetKeyCache(); vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { resetKeyCache(); vi.restoreAllMocks(); vi.unstubAllEnvs(); fs.rmSync(root, { recursive: true, force: true }); });

describe('keyring protection defaults', () => {
  it('defaults to DPAPI on Windows and to an owner-only key elsewhere; explicit modes win', () => {
    expect(keyringProtectionMode('win32', {})).toBe('dpapi');
    expect(keyringProtectionMode('win32', { ARA_KEYRING_PROTECTION: '' })).toBe('dpapi');
    expect(keyringProtectionMode('linux', {})).toBe('plain');
    expect(keyringProtectionMode('darwin', {})).toBe('plain');
    expect(keyringProtectionMode('win32', { ARA_KEYRING_PROTECTION: 'plain' })).toBe('plain');
    expect(keyringProtectionMode('linux', { ARA_KEYRING_PROTECTION: 'dpapi' })).toBe('dpapi');
    expect(() => keyringProtectionMode('win32', { ARA_KEYRING_PROTECTION: 'base64' })).toThrow(/Unknown/);
  });
});

describe('Unified API key at rest', () => {
  it('encrypts an existing plaintext Unified key in place without changing its value', () => {
    fs.writeFileSync(unified, JSON.stringify({ key: 'sk-ara-fixture-unified' }));
    expect(unifiedKeyStatus()).toBe('plain');
    expect(protectUnifiedKey()).toBe('protected');
    const disk = fs.readFileSync(unified, 'utf8');
    expect(disk).toContain('"ara1:'); expect(disk).not.toContain('sk-ara-fixture-unified');
    expect(unifiedKeyStatus()).toBe('protected');
    resetKeyCache();
    expect(getUnifiedKey()).toBe('sk-ara-fixture-unified');
    expect(hasUnifiedKey({ authorization: 'Bearer sk-ara-fixture-unified' })).toBe(true);
    expect(protectUnifiedKey()).toBe('already-protected');
  });
  it('fails closed and preserves the file when the keyring is replaced or removed', () => {
    fs.writeFileSync(unified, JSON.stringify({ key: 'sk-ara-fixture-unified' }));
    protectUnifiedKey();
    const disk = fs.readFileSync(unified, 'utf8');
    fs.writeFileSync(ring, Buffer.alloc(32, 9).toString('base64')); resetKeyCache();
    expect(() => getUnifiedKey()).toThrow(/review/);
    expect(hasUnifiedKey({ authorization: 'Bearer sk-ara-fixture-unified' })).toBe(false);
    fs.rmSync(ring); resetKeyCache();
    // A missing keyring must not be recreated while the Unified key needs it.
    expect(() => encryptString('new-secret')).toThrow(/encryption/i);
    expect(fs.existsSync(ring)).toBe(false);
    expect(fs.readFileSync(unified, 'utf8')).toBe(disk);
  });
  it('creates new Unified keys in protected form when protection mode is dpapi (simulated off Windows by failure)', () => {
    vi.stubEnv('ARA_KEYRING_PROTECTION', 'dpapi');
    if (process.platform !== 'win32') {
      // Off Windows DPAPI is unavailable: creation fails closed, never plaintext.
      expect(() => getUnifiedKey()).toThrow();
      expect(fs.existsSync(unified)).toBe(false);
      expect(fs.existsSync(ring)).toBe(false);
    }
  });
  it.skipIf(process.platform !== 'win32')('creates a DPAPI-backed keyring and encrypted Unified key by default on real Windows', () => {
    vi.stubEnv('ARA_KEYRING_PROTECTION', '');
    const key = getUnifiedKey();
    expect(fs.readFileSync(ring, 'utf8')).toMatch(/^dpapi1:/);
    expect(fs.readFileSync(unified, 'utf8')).not.toContain(key);
    resetKeyCache();
    expect(hasUnifiedKey({ 'x-api-key': key })).toBe(true);
  }, 60000);
});

describe('explicit key migration', () => {
  it('reports formats without secrets and re-encrypts legacy Base64 model credentials with a recovery copy', () => {
    const fallback = 'fallback:' + Buffer.from('sk-legacy-fixture').toString('base64');
    const keep = encryptString('sk-current-fixture');
    fs.writeFileSync(path.join(root, 'custom_models.json'), JSON.stringify({ models: [
      { name: 'models/a', apiKey: fallback, encrypted: true },
      { name: 'models/b', apiKey: keep, encrypted: true },
      { name: 'models/c', apiKey: 'none' },
    ] }));
    const before = keyStatus();
    expect(before).toMatchObject({ keyring: 'plain', legacyFallbackModels: 1, plaintextModels: 0, unifiedKey: 'missing' });
    expect(JSON.stringify(before)).not.toContain('sk-');
    const r = migrateLegacyModels(path.join(root, 'migrations'));
    expect(r.migrated).toBe(1);
    expect(fs.existsSync(r.recoveryDir!)).toBe(true);
    const after = JSON.parse(fs.readFileSync(path.join(root, 'custom_models.json'), 'utf8')) as { models: { apiKey: string }[] };
    expect(after.models[0]!.apiKey.startsWith('ara1:')).toBe(true);
    resetKeyCache();
    expect(decryptString(after.models[0]!.apiKey)).toBe('sk-legacy-fixture');
    expect(decryptString(after.models[1]!.apiKey)).toBe('sk-current-fixture');
    expect(keyStatus().legacyFallbackModels).toBe(0);
    expect(migrateLegacyModels(path.join(root, 'migrations')).migrated).toBe(0);
  });
  it('refuses malformed legacy values without changing the model file', () => {
    const original = JSON.stringify({ models: [{ name: 'models/a', apiKey: 'fallback:%%%', encrypted: true }] });
    encryptString('x'); // create a keyring
    fs.writeFileSync(path.join(root, 'custom_models.json'), original);
    expect(() => migrateLegacyModels(path.join(root, 'migrations'))).toThrow(/malformed/);
    expect(fs.readFileSync(path.join(root, 'custom_models.json'), 'utf8')).toBe(original);
  });
  it.skipIf(process.platform === 'win32')('refuses DPAPI wrapping off Windows and leaves the keyring untouched', () => {
    encryptString('x'); const disk = fs.readFileSync(ring, 'utf8');
    expect(ringState()).toBe('plain');
    expect(() => protectKeyring()).toThrow(/Windows only/);
    expect(fs.readFileSync(ring, 'utf8')).toBe(disk);
  });
  it.skipIf(process.platform !== 'win32')('wraps an existing plaintext keyring with real DPAPI and keeps old ciphertext readable', () => {
    const enc = encryptString('sk-before-protect');
    const r = protectKeyring();
    expect(r.state).toBe('protected');
    expect(fs.readFileSync(ring, 'utf8')).toMatch(/^dpapi1:/);
    expect(fs.existsSync(r.backup!)).toBe(true);
    resetKeyCache();
    expect(decryptString(enc)).toBe('sk-before-protect');
    expect(protectKeyring().state).toBe('already-protected');
  }, 60000);
});

describe('legacy Base64 migration without an existing keyring', () => {
  it('creates a keyring through the keystore, then re-encrypts the v3.7 fallback credential', () => {
    const models = path.join(root, 'custom_models.json');
    const b64 = Buffer.from('sk-legacy-provider', 'utf8').toString('base64');
    fs.writeFileSync(models, JSON.stringify({ models: [{ name: 'models/x', displayName: 'x', provider: 'openai', apiKey: `fallback:${b64}`, encrypted: true, apiUrl: 'http://127.0.0.1:9/v1/chat/completions', externalModelName: 'x' }] }));
    expect(ringState()).toBe('missing');
    expect(keyStatus().legacyFallbackModels).toBe(1);
    const r = migrateLegacyModels(path.join(root, 'migrations'));
    expect(r.migrated).toBe(1);
    expect(ringState()).toBe('plain');
    const after = JSON.parse(fs.readFileSync(models, 'utf8')).models[0];
    expect(after.apiKey.startsWith('ara1:')).toBe(true);
    expect(fs.readFileSync(models, 'utf8')).not.toContain(b64);
    resetKeyCache();
    expect(decryptString(after.apiKey)).toBe('sk-legacy-provider');
    expect(keyStatus().legacyFallbackModels).toBe(0);
  });
});
