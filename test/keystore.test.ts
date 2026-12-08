import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptModels, decryptString, encryptModels, encryptString, resetKeyCache } from '../src/platform/keystore';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-keys-'));
const keyFile = path.join(dir, 'keyring.key');

describe('keystore', () => {
  beforeEach(() => {
    process.env.ARA_KEYRING_FILE = keyFile;
    vi.stubEnv('ARA_DATA_DIR', dir);
    fs.rmSync(keyFile, { force: true });
    resetKeyCache();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterAll(() => {
    delete process.env.ARA_KEYRING_FILE;
    vi.unstubAllEnvs();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('round-trips and never stores the plain key', () => {
    const secret = 'sk-test-1234567890';
    const enc = encryptString(secret);
    expect(enc.startsWith('ara1:')).toBe(true);
    expect(enc).not.toContain(secret);
    expect(decryptString(enc)).toBe(secret);
    expect(fs.existsSync(keyFile)).toBe(true);
  });

  it('uses a fresh IV for every encryption', () => {
    expect(encryptString('same')).not.toBe(encryptString('same'));
  });

  it('survives a restart (key read back from disk)', () => {
    const enc = encryptString('persisted');
    resetKeyCache();
    expect(decryptString(enc)).toBe('persisted');
  });

  it('detects tampering', () => {
    const enc = encryptString('hello world');
    const parts = enc.slice(5).split('.');
    const ct = Buffer.from(parts[2], 'base64');
    ct[0] ^= 0xff;
    const bad = `ara1:${parts[0]}.${parts[1]}.${ct.toString('base64')}`;
    expect(decryptString(bad)).toBe('DECRYPTION_FAILED');
  });

  it('fails cleanly when the keyring changes', () => {
    const enc = encryptString('old key');
    fs.writeFileSync(keyFile, Buffer.alloc(32, 7).toString('base64'));
    resetKeyCache();
    expect(decryptString(enc)).toBe('DECRYPTION_FAILED');
  });

  it('reads a valid unpadded base64url key without rewriting it', () => {
    const original = Buffer.alloc(32, 255).toString('base64url');
    fs.writeFileSync(keyFile, original);
    const enc = encryptString('fixture');
    resetKeyCache();
    expect(decryptString(enc)).toBe('fixture');
    expect(fs.readFileSync(keyFile, 'utf8')).toBe(original);
  });

  it('does not overwrite a malformed existing keyring during encryption or decryption', () => {
    const ciphertext = encryptString('fixture secret');
    fs.writeFileSync(keyFile, 'not-a-valid-keyring\n');
    resetKeyCache();
    expect(decryptString(ciphertext)).toBe('DECRYPTION_FAILED');
    expect(fs.readFileSync(keyFile, 'utf8')).toBe('not-a-valid-keyring\n');
    expect(() => encryptString('new synthetic secret')).toThrow('encryption');
    expect(fs.readFileSync(keyFile, 'utf8')).toBe('not-a-valid-keyring\n');
  });

  it('does not create a replacement keyring just to decrypt existing ciphertext', () => {
    const ciphertext = encryptString('fixture secret');
    fs.rmSync(keyFile); resetKeyCache();
    expect(decryptString(ciphertext)).toBe('DECRYPTION_FAILED');
    expect(fs.existsSync(keyFile)).toBe(false);
  });

  it.each(['DECRYPTION_FAILED', 'DECRYPTION_FAILED_STORAGE_UNAVAILABLE'])('never encrypts the failure sentinel %s as a credential', (marker) => {
    expect(() => encryptString(marker)).toThrow('unreadable credential');
    expect(() => encryptModels([{ apiKey: 'new-value' }, { apiKey: marker, encrypted: false }])).toThrow('unreadable credentials');
    expect(fs.existsSync(keyFile)).toBe(false);
  });

  it('reads legacy formats', () => {
    expect(decryptString('fallback:' + Buffer.from('legacy').toString('base64'))).toBe('legacy');
    expect(decryptString('enc:AAAA')).toBe('DECRYPTION_FAILED_STORAGE_UNAVAILABLE');
    expect(decryptString('plain-key')).toBe('plain-key');
    expect(decryptString('none')).toBe('none');
    expect(encryptString('none')).toBe('none');
  });

  it('encrypts and decrypts model lists', () => {
    const models = [
      { id: 'a', apiKey: 'k1' },
      { id: 'b', apiKey: 'none' },
      { id: 'c' },
    ];
    const enc = encryptModels(models);
    expect(enc[0].encrypted).toBe(true);
    expect(enc[0].apiKey).not.toBe('k1');
    expect(enc[1].encrypted).toBeUndefined();
    const dec = decryptModels(enc);
    expect(dec[0]).toMatchObject({ id: 'a', apiKey: 'k1', encrypted: false });
    expect(encryptModels(null)).toEqual([]);
  });
});
