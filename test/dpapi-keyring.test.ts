import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptString, encryptString, resetKeyCache } from '../src/platform/keystore';
let root: string, ring: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-dpapi-')); ring = path.join(root, 'keyring.key');
  vi.stubEnv('ARA_DATA_DIR', root); vi.stubEnv('ARA_KEYRING_FILE', ring); vi.stubEnv('ARA_KEYRING_PROTECTION', 'dpapi');
  resetKeyCache(); vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { resetKeyCache(); vi.restoreAllMocks(); vi.unstubAllEnvs(); fs.rmSync(root, { recursive: true, force: true }); });

describe('explicit DPAPI keyring mode', () => {
  it.skipIf(process.platform === 'win32')('rejects creation and protected blobs off Windows without writing a plaintext key', () => {
    expect(() => encryptString('fixture-only')).toThrow(/encryption/i);
    expect(fs.existsSync(ring)).toBe(false);
    fs.writeFileSync(ring, 'dpapi1:ZmFrZQ==');
    expect(decryptString('ara1:AAAA.AAAA.AAAA')).toBe('DECRYPTION_FAILED');
    expect(fs.readFileSync(ring, 'utf8')).toBe('dpapi1:ZmFrZQ==');
  });
  it.skipIf(process.platform !== 'win32')('protects a newly created key using real CurrentUser DPAPI and can decrypt after restart', () => {
    const enc = encryptString('synthetic-DPAPI-key');
    const wrapped = fs.readFileSync(ring, 'utf8');
    expect(wrapped).toMatch(/^dpapi1:[A-Za-z0-9+/]+={0,2}$/);
    expect(wrapped).not.toContain('synthetic-DPAPI-key');
    resetKeyCache(); vi.stubEnv('ARA_KEYRING_PROTECTION', 'plain');
    expect(decryptString(enc)).toBe('synthetic-DPAPI-key');
    expect(fs.readFileSync(ring, 'utf8')).toBe(wrapped);
  }, 30000);
  it.skipIf(process.platform !== 'win32')('does not replace an invalid protected key or rewrite a valid legacy plaintext key', () => {
    fs.writeFileSync(ring, 'dpapi1:ZmFrZQ==');
    expect(() => encryptString('synthetic-key')).toThrow(/encryption/i);
    expect(fs.readFileSync(ring, 'utf8')).toBe('dpapi1:ZmFrZQ==');
    const legacy = Buffer.alloc(32, 7).toString('base64'); fs.writeFileSync(ring, legacy); resetKeyCache();
    const enc = encryptString('synthetic-legacy'); resetKeyCache();
    expect(decryptString(enc)).toBe('synthetic-legacy'); expect(fs.readFileSync(ring, 'utf8')).toBe(legacy);
  }, 30000);
});
