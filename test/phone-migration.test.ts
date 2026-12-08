import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migratePhoneCopy } from '../src/platform/phoneMigration'; import { applyPhoneMigration, rollbackPhoneMigration } from '../src/platform/modelMigrationApply'; import { decryptString, encryptString, resetKeyCache } from '../src/platform/keystore';
let root: string, phone: string, key: string, out: string, oldKey: string | undefined;
beforeEach(() => { oldKey = process.env.ARA_KEYRING_FILE; root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-phone-migration-')); phone = path.join(root, 'phone.json'); key = path.join(root, 'keyring.key'); out = path.join(root, 'prepared'); fs.writeFileSync(key, Buffer.alloc(32, 17).toString('base64')); process.env.ARA_KEYRING_FILE = key; resetKeyCache(); });
afterEach(() => { resetKeyCache(); if (oldKey === undefined) delete process.env.ARA_KEYRING_FILE; else process.env.ARA_KEYRING_FILE = oldKey; fs.rmSync(root, { recursive: true, force: true }); });
describe('Phone offline migration and rollback', () => {
  it.each(['plain', 'fallback', 'aes'])('prepares, applies and rolls back %s token without dropping unknown fields', (kind) => {
    const token = kind === 'plain' ? 'synthetic-token' : kind === 'fallback' ? 'fallback:' + Buffer.from('synthetic-token').toString('base64') : encryptString('synthetic-token');
    const original = Buffer.from(JSON.stringify({ token, away: true, futureField: { keep: 7 } }) + '\n'); fs.writeFileSync(phone, original); const ring = fs.readFileSync(key);
    migratePhoneCopy(phone, key, out); expect(fs.readFileSync(phone)).toEqual(original); expect(fs.readFileSync(path.join(out, 'original-phone.json'))).toEqual(original);
    const migrated = fs.readFileSync(path.join(out, 'migrated-phone.json')); const data = JSON.parse(migrated.toString());
    expect(data.futureField).toEqual({ keep: 7 }); expect(data.token).toMatch(/^ara1:/); expect(decryptString(data.token)).toBe('synthetic-token');
    const recovery = applyPhoneMigration(out, phone, key); expect(fs.readFileSync(phone)).toEqual(migrated); expect(fs.readFileSync(path.join(recovery, 'previous-phone.json'))).toEqual(original);
    rollbackPhoneMigration(out, phone, key); expect(fs.readFileSync(phone)).toEqual(original); expect(fs.readFileSync(key)).toEqual(ring);
  });
  it.each(['enc:unreadable', 'fallback:???', 'ara1:bad.bad.bad'])('refuses unreadable %s while retaining original and backup', (token) => {
    const original = JSON.stringify({ token }); fs.writeFileSync(phone, original); expect(() => migratePhoneCopy(phone, key, out)).toThrow();
    expect(fs.readFileSync(phone, 'utf8')).toBe(original); expect(fs.readFileSync(path.join(out, 'original-phone.json'), 'utf8')).toBe(original); expect(fs.existsSync(path.join(out, 'manifest.json'))).toBe(false);
  });
  it('blocks apply after later edits and does not overwrite them', () => {
    fs.writeFileSync(phone, '{"token":"synthetic-token"}'); migratePhoneCopy(phone, key, out); fs.writeFileSync(phone, '{"away":true}');
    expect(() => applyPhoneMigration(out, phone, key)).toThrow(); expect(fs.readFileSync(phone, 'utf8')).toBe('{"away":true}');
  });
  it('rejects duplicate fields and incorrect phone tokens without an output', () => {
    for (const input of ['{"token":"x","token":"y"}', '{"token":42}']) {
      fs.writeFileSync(phone, input); expect(() => migratePhoneCopy(phone, key, out)).toThrow(); expect(fs.existsSync(out)).toBe(false); expect(fs.readFileSync(phone, 'utf8')).toBe(input);
    }
  });
});
