import * as crypto from 'crypto';
import * as fs from 'fs';
import { dataFile } from './paths';
import { rejectDuplicateKeys } from './jsonSafety';
import { dpapiKey } from './dpapi';

/**
 * Local API-key store.
 *
 * Keys are encrypted at rest with AES-256-GCM. The data key lives in
 * ~/.ara/gateway/keyring.key (owner-only permissions where supported). On Windows new keyrings are DPAPI-protected by default
 * (ARA_KEYRING_PROTECTION=plain opts out); elsewhere DPAPI is unavailable and
 * the key file is owner-only. Legacy keys remain plaintext until explicitly
 * migrated with `ara keyring protect`.
 * This keeps keys out of plain sight in custom_models.json, backups and screenshots; it is not a
 * defence against malware running as the same user.
 *
 * Formats understood by decryptString():
 *   ara1:<iv>.<tag>.<ciphertext>  current format (base64 parts)
 *   fallback:<base64>             legacy reversible encoding
 *   enc:<base64>                  written by older builds with OS safeStorage (not portable)
 *   anything else                 plaintext
 */

const PREFIX = 'ara1:';
let cachedKey: Buffer | null = null;
let cachedDiskValue: string | null = null;
let keyRequiresReview = false;

/**
 * Protection for newly created keyrings (and the Unified API key).
 * Windows: DPAPI CurrentUser by default. Other platforms: no OS wrapper.
 * Never silently degrades: an unavailable DPAPI fails closed.
 */
export function keyringProtectionMode(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): 'dpapi' | 'plain' {
  const v = env.ARA_KEYRING_PROTECTION;
  if (v === undefined || v === '') return platform === 'win32' ? 'dpapi' : 'plain';
  if (v === 'dpapi' || v === 'plain') return v;
  throw new Error('Unknown keyring protection mode.');
}

export function keyPath(): string {
  return process.env.ARA_KEYRING_FILE || dataFile('keyring.key');
}

/** Reject new-key creation when a known store could still require an old key. */
function ensureNoOrphanedCredentials(): void {
  const unifiedFile = process.env.ARA_UNIFIED_KEY_FILE || dataFile('unified_key.json');
  try {
    const text = fs.readFileSync(unifiedFile, 'utf8');
    if (text.includes('"ara1:')) throw new Error('Missing keyring may be needed by the Unified API key.');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
      if (e instanceof Error && e.message.startsWith('Missing keyring')) throw e;
      throw new Error('Existing credential store cannot be checked.');
    }
  }
  for (const name of ['custom_models.json', 'phone.json']) {
    const file = dataFile(name);
    let stat: fs.Stats;
    try { stat = fs.lstatSync(file); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue; throw e; }
    if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw new Error('Existing credential store cannot be checked.');
    let parsed: unknown;
    try {
      const bytes = fs.readFileSync(file); const text = bytes.toString('utf8');
      if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error('Invalid UTF-8');
      parsed = JSON.parse(text); rejectDuplicateKeys(text);
    }
    catch { throw new Error('Existing credential store cannot be checked.'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Existing credential store cannot be checked.');
    const obj = parsed as Record<string, unknown>;
    const potentiallyEncrypted = (v: unknown): boolean => typeof v === 'string' && (v.startsWith('ara1:') || v.startsWith('enc:') || isDecryptionFailure(v));
    if (name === 'phone.json') {
      if (obj.token !== undefined && typeof obj.token !== 'string') throw new Error('Existing credential store cannot be checked.');
      if (potentiallyEncrypted(obj.token)) throw new Error('Missing keyring may be needed by the phone credential.');
    } else {
      if (!Array.isArray(obj.models)) throw new Error('Existing credential store cannot be checked.');
      for (const entry of obj.models) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Existing credential store cannot be checked.');
        const model = entry as Record<string, unknown>;
        if ((model.apiKey !== undefined && typeof model.apiKey !== 'string') ||
            (model.encrypted !== undefined && typeof model.encrypted !== 'boolean') ||
            (model.encrypted === true && typeof model.apiKey !== 'string')) throw new Error('Existing credential store cannot be checked.');
        if (potentiallyEncrypted(model.apiKey)) throw new Error('Missing keyring may be needed by model credentials.');
      }
    }
  }
}

function loadKey(createIfMissing = true): Buffer {
  if (keyRequiresReview) throw new Error('Keyring changed or disappeared while in use; restart only after review.');
  const file = keyPath();
  const prior = cachedKey;
  try {
    const text = fs.readFileSync(file, 'utf-8').trim();
    // Only reuse a cached key after rereading and comparing the full on-disk
    // representation. A deleted or changed file still fails closed.
    if (prior && cachedDiskValue === text) return prior;
    let raw: Buffer;
    if (text.startsWith('dpapi1:')) {
      const blob = text.slice('dpapi1:'.length);
      if (blob.length > 90000 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(blob)) throw new Error('Invalid protected keyring.');
      const bytes = Buffer.from(blob, 'base64');
      if (!bytes.length || bytes.toString('base64') !== blob) throw new Error('Invalid protected keyring.');
      raw = dpapiKey(bytes, 'unprotect');
    } else {
      // Legacy 32-byte plaintext key. Read-only compatibility; no silent migration.
      const normalized = text.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
      raw = Buffer.from(normalized, 'base64');
      if (!/^[A-Za-z0-9+/]{43}=?$/.test(normalized) || raw.length !== 32 ||
          raw.toString('base64').replace(/=+$/, '') !== normalized.replace(/=+$/, '')) {
        throw new Error('Existing keyring has an invalid format');
      }
    }
    if (prior && !crypto.timingSafeEqual(prior, raw)) {
      cachedKey = null;
      throw new Error('Keyring changed while in use.');
    }
    cachedKey = raw;
    cachedDiskValue = text;
    return raw;
  } catch (err) {
    // A cached key losing its backing file is an error, not permission to
    // recreate it or continue encrypting with inaccessible cached bytes.
    if (prior) { cachedKey = null; keyRequiresReview = true; throw err; }
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT' || !createIfMissing) throw err;
  }
  ensureNoOrphanedCredentials();
  const key = crypto.randomBytes(32);
  const mode = keyringProtectionMode();
  const diskValue = mode === 'dpapi' ? `dpapi1:${dpapiKey(key, 'protect').toString('base64')}` : key.toString('base64');
  // Publish a fully written file without replacing an existing keyring.
  // On filesystems without same-directory hard links, fail closed.
  const temporary = `${file}.ara-tmp-${process.pid}-${crypto.randomBytes(12).toString('hex')}`;
  let owned = true;
  try {
    try {
      fs.writeFileSync(temporary, diskValue, { mode: 0o600, flag: 'wx' });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') owned = false;
      throw err;
    }
    try {
      fs.linkSync(temporary, file);
    } catch (err) {
      // A cooperating creator published first; read its existing key only.
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
        // An opt-in protected creator must not silently adopt a competing
        // plaintext keyring. Preserve the winner for explicit review.
        if (mode === 'dpapi' && !fs.readFileSync(file, 'utf8').trim().startsWith('dpapi1:')) {
          throw new Error('A competing creator published an unprotected keyring.');
        }
        return loadKey(false);
      }
      throw err;
    }
    try { fs.chmodSync(file, 0o600); } catch { /* Windows ACLs apply */ }
    cachedKey = key;
    cachedDiskValue = diskValue;
    return key;
  } finally {
    if (owned) try { fs.rmSync(temporary, { force: true }); } catch { /* private temporary key may remain */ }
  }
}

/** For tests: forget the cached data key. */
export function resetKeyCache(): void {
  cachedKey = null;
  cachedDiskValue = null;
  keyRequiresReview = false;
}

export function backupFile(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      const backupPath = filePath + '.bak';
      fs.copyFileSync(filePath, backupPath);
      try {
        fs.chmodSync(backupPath, 0o600);
      } catch {
        /* non-POSIX */
      }
    }
  } catch (err) {
    console.error('[Keystore] Failed to back up', filePath, err);
  }
}

export function isEncryptionAvailable(): boolean {
  try {
    loadKey();
    return true;
  } catch {
    return false;
  }
}

export function isDecryptionFailure(value: unknown): boolean {
  return value === 'DECRYPTION_FAILED' || value === 'DECRYPTION_FAILED_STORAGE_UNAVAILABLE';
}

export function encryptString(plainText: string): string {
  if (isDecryptionFailure(plainText)) throw new Error('Cannot save an unreadable credential; recover the original keyring or replace that credential explicitly.');
  if (!plainText || plainText === 'none') return plainText;
  try {
    const key = loadKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([cipher.update(plainText, 'utf-8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString('base64')}.${tag.toString('base64')}.${ct.toString('base64')}`;
  } catch (err) {
    console.error('[Keystore] Encryption unavailable:', err);
    // Never substitute reversible encoding for encryption on a new write.
    // Older fallback values remain readable through decryptString.
    throw new Error('Credential encryption unavailable; credential not saved.');
  }
}

export function decryptString(encryptedText: string): string {
  if (!encryptedText || encryptedText === 'none') return encryptedText;

  if (encryptedText.startsWith(PREFIX)) {
    try {
      const [ivB64, tagB64, ctB64] = encryptedText.substring(PREFIX.length).split('.');
      const decipher = crypto.createDecipheriv('aes-256-gcm', loadKey(false), Buffer.from(ivB64, 'base64'));
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]).toString('utf-8');
    } catch (err) {
      console.error('[Keystore] Decryption failed (keyring.key changed or file corrupted):', err);
      return 'DECRYPTION_FAILED';
    }
  }
  if (encryptedText.startsWith('fallback:')) {
    try {
      return Buffer.from(encryptedText.substring(9), 'base64').toString('utf-8');
    } catch {
      return 'DECRYPTION_FAILED';
    }
  }
  if (encryptedText.startsWith('enc:')) {
    // Older builds used OS safeStorage, which is not readable from here.
    return 'DECRYPTION_FAILED_STORAGE_UNAVAILABLE';
  }
  return encryptedText;
}

interface ModelWithKey {
  apiKey?: string;
  encrypted?: boolean;
  provider?: string;
  [key: string]: unknown;
}

export function encryptModels(models: ModelWithKey[] | null): ModelWithKey[] {
  if (!models || !Array.isArray(models)) return [];
  // Check the whole set before encrypting any entry: encryption could create
  // a new keyring and strand unreadable ciphertext from another entry.
  if (models.some((model) => !model.encrypted && isDecryptionFailure(model.apiKey))) {
    throw new Error('Cannot save models containing unreadable credentials; recover the original keyring first.');
  }
  return models.map((model) =>
    model.apiKey && model.apiKey !== 'none' && !model.encrypted
      ? { ...model, apiKey: encryptString(model.apiKey), encrypted: true }
      : model,
  );
}

export function decryptModels(models: ModelWithKey[] | null): ModelWithKey[] {
  if (!models || !Array.isArray(models)) return [];
  return models.map((model) =>
    model.encrypted ? { ...model, apiKey: decryptString(model.apiKey as string), encrypted: false } : model,
  );
}
