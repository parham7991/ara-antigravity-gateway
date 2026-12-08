import * as crypto from 'crypto';
import * as fs from 'fs';
import { dataFile } from './paths';
import { rejectDuplicateKeys } from './jsonSafety';

/**
 * Local API-key store.
 *
 * Keys are encrypted at rest with AES-256-GCM. The data key lives in
 * ~/.ara/gateway/keyring.key (owner-only permissions). This keeps keys out of
 * plain sight in custom_models.json, backups and screenshots; it is not a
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
let keyRequiresReview = false;

function keyPath(): string {
  return process.env.ARA_KEYRING_FILE || dataFile('keyring.key');
}

/** Reject new-key creation when a known store could still require an old key. */
function ensureNoOrphanedCredentials(): void {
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
    // Validate a 32-byte key instead of accepting Buffer.from's permissive
    // parsing. Older manually saved keys may omit padding or use base64url.
    const normalized = text.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const raw = Buffer.from(normalized, 'base64');
    if (!/^[A-Za-z0-9+/]{43}=?$/.test(normalized) || raw.length !== 32 ||
        raw.toString('base64').replace(/=+$/, '') !== normalized.replace(/=+$/, '')) {
      throw new Error('Existing keyring has an invalid format');
    }
    if (prior && !crypto.timingSafeEqual(prior, raw)) {
      cachedKey = null;
      throw new Error('Keyring changed while in use.');
    }
    cachedKey = raw;
    return raw;
  } catch (err) {
    // A cached key losing its backing file is an error, not permission to
    // recreate it or continue encrypting with inaccessible cached bytes.
    if (prior) { cachedKey = null; keyRequiresReview = true; throw err; }
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT' || !createIfMissing) throw err;
  }
  ensureNoOrphanedCredentials();
  const key = crypto.randomBytes(32);
  // Publish a fully written file without replacing an existing keyring.
  // On filesystems without same-directory hard links, fail closed.
  const temporary = `${file}.ara-tmp-${process.pid}-${crypto.randomBytes(12).toString('hex')}`;
  let owned = true;
  try {
    try {
      fs.writeFileSync(temporary, key.toString('base64'), { mode: 0o600, flag: 'wx' });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') owned = false;
      throw err;
    }
    try {
      fs.linkSync(temporary, file);
    } catch (err) {
      // A cooperating creator published first; read its existing key only.
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') return loadKey(false);
      throw err;
    }
    try { fs.chmodSync(file, 0o600); } catch { /* Windows ACLs apply */ }
    cachedKey = key;
    return key;
  } finally {
    if (owned) try { fs.rmSync(temporary, { force: true }); } catch { /* private temporary key may remain */ }
  }
}

/** For tests: forget the cached data key. */
export function resetKeyCache(): void {
  cachedKey = null;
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
