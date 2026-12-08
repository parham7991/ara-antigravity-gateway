/** Explicit copy-only preparation for Phone settings; source is never changed. */
import * as fs from 'fs';
import * as path from 'path';
import { decryptString, encryptString, isDecryptionFailure, resetKeyCache } from './keystore';
import { readSource, hash, privateWrite, validateRing, validFallback } from './modelMigration';
import { rejectDuplicateKeys } from './jsonSafety';

export function migratePhoneCopy(phoneFile: string, keyFile: string, outputDir: string): string {
  const phone = path.resolve(phoneFile); const key = path.resolve(keyFile); const out = path.resolve(outputDir);
  if (phone === key) throw new Error('Phone and keyring inputs must be different.');
  const original = readSource(phone), ring = readSource(key); validateRing(ring);
  const text = original.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(original)) throw new Error('Phone settings are not valid UTF-8.');
  let data: unknown;
  try { data = JSON.parse(text); rejectDuplicateKeys(text); } catch { throw new Error('Phone settings are invalid or ambiguous.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Unsupported Phone settings.');
  const raw = data as Record<string, unknown>;
  if (raw.token !== undefined && typeof raw.token !== 'string') throw new Error('Unsupported Phone token.');
  fs.mkdirSync(out, { mode: 0o700 });
  privateWrite(path.join(out, 'original-phone.json'), original); privateWrite(path.join(out, 'original-keyring.key'), ring);
  const previousEnv = process.env.ARA_KEYRING_FILE;
  try {
    process.env.ARA_KEYRING_FILE = path.join(out, 'original-keyring.key'); resetKeyCache();
    const token = raw.token as string | undefined;
    if (token?.startsWith('fallback:') && !validFallback(token)) throw new Error('Malformed legacy Phone token; retained original copies.');
    const decoded = token ? decryptString(token) : token;
    if (isDecryptionFailure(decoded)) throw new Error('Phone token cannot be decrypted; retained original copies.');
    const output = { ...raw, ...(token === undefined ? {} : { token: decoded ? encryptString(decoded) : decoded }) };
    const migrated = Buffer.from(JSON.stringify(output, null, 2) + '\n');
    privateWrite(path.join(out, 'migrated-phone.json'), migrated);
    if (!readSource(phone).equals(original) || !readSource(key).equals(ring)) throw new Error('An input changed during preparation.');
    const manifest = Buffer.from(JSON.stringify({ format: 1, kind: 'phone', originalPhoneSha256: hash(original), originalKeyringSha256: hash(ring), migratedPhoneSha256: hash(migrated), warning: 'Private files; the original may contain a plaintext token.' }, null, 2) + '\n');
    const partial = path.join(out, '.manifest.partial'); privateWrite(partial, manifest); fs.linkSync(partial, path.join(out, 'manifest.json'));
    try { fs.unlinkSync(partial); } catch { /* private duplicate may remain */ }
    return out;
  } finally { resetKeyCache(); if (previousEnv === undefined) delete process.env.ARA_KEYRING_FILE; else process.env.ARA_KEYRING_FILE = previousEnv; }
}
