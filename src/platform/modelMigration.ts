/** Offline, copy-only model migration. Never writes the source files. */
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { decryptString, encryptString, isDecryptionFailure, resetKeyCache } from './keystore';

const MAX_BYTES = 16 * 1024 * 1024;
export function readSource(file: string): Buffer {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('Input must be a regular file no larger than 16 MiB.');
  return fs.readFileSync(file);
}
export function hash(data: Buffer): string { return crypto.createHash('sha256').update(data).digest('hex'); }
export function privateWrite(file: string, data: Buffer): void {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (!fs.readFileSync(file).equals(data)) throw new Error('Written copy verification failed; retain the output directory for review.');
}
export function validateRing(raw: Buffer): void {
  const text = raw.toString('utf8').trim().replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const decoded = Buffer.from(text, 'base64');
  if (!/^[A-Za-z0-9+/]{43}=?$/.test(text) || decoded.length !== 32 || decoded.toString('base64').replace(/=+$/, '') !== text.replace(/=+$/, '')) {
    throw new Error('A valid existing 32-byte keyring is required; no replacement key was created.');
  }
}

// Reject JSON numeric literals whose exact decimal value would change under
// JavaScript parse/stringify, including overflow and negative zero.
function canonicalDecimal(raw: string): string {
  if (raw.length > 512) throw new Error('JSON number is too long.');
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!match) throw new Error('Invalid number.');
  let digits = (match[2] + (match[3] || '')).replace(/^0+/, '');
  if (!digits) return '0';
  let exponent = BigInt(match[4] || '0') - BigInt((match[3] || '').length);
  while (digits.endsWith('0')) { digits = digits.slice(0, -1); exponent++; }
  return `${match[1]}${digits}e${exponent}`;
}

// JSON.parse silently discards duplicate keys, including escape-equivalent
// spellings. Reject them before producing a transformed copy.
export function rejectDuplicateKeys(text: string): void {
  let i = 0;
  const ws = () => { while (/\s/.test(text[i] || '') && i < text.length) i++; };
  const stringToken = (): string => {
    const start = i++;
    while (i < text.length) {
      const ch = text[i++];
      if (ch === '\\') i++;
      else if (ch === '"') return JSON.parse(text.slice(start, i)) as string;
    }
    throw new Error('Invalid JSON string.');
  };
  const value = (depth: number): void => {
    if (depth > 128) throw new Error('JSON nesting too deep.');
    ws();
    if (text[i] === '{') {
      i++; ws(); const keys = new Set<string>();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        ws(); const key = stringToken();
        if (keys.has(key)) throw new Error('Duplicate JSON fields cannot be safely migrated.');
        keys.add(key); ws(); i++; value(depth + 1); ws();
        if (text[i] === '}') { i++; return; } i++;
      }
    }
    if (text[i] === '[') {
      i++; ws(); if (text[i] === ']') { i++; return; }
      for (;;) { value(depth + 1); ws(); if (text[i] === ']') { i++; return; } i++; }
    }
    if (text[i] === '"') { stringToken(); return; }
    const begin = i;
    while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    const token = text.slice(begin, i);
    if (/^-?\d/.test(token)) {
      const number = Number(token);
      if (!Number.isFinite(number) || Object.is(number, -0) || canonicalDecimal(token) !== canonicalDecimal(String(number))) {
        throw new Error('JSON number cannot be represented without loss.');
      }
    }
  };
  value(0);
}

export function validFallback(value: string): boolean {
  const data = value.slice('fallback:'.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return false;
  const bytes = Buffer.from(data, 'base64');
  if (bytes.toString('base64').replace(/=+$/, '') !== data.replace(/=+$/, '')) return false;
  return Buffer.from(bytes.toString('utf8'), 'utf8').equals(bytes);
}

/**
 * Creates a new output directory containing verified private copies and a new
 * encrypted model file. No source is replaced and no automatic restore occurs.
 * Run offline: only a separate CLI process may change ARA_KEYRING_FILE/cache.
 */
export function migrateModelCopy(modelFile: string, keyFile: string, outputDir: string): { count: number; outputDir: string } {
  const modelPath = path.resolve(modelFile); const keyPath = path.resolve(keyFile); const out = path.resolve(outputDir);
  if (modelPath === keyPath) throw new Error('Model and keyring inputs must be different files.');
  const original = readSource(modelPath); const ring = readSource(keyPath);
  validateRing(ring);
  let parsed: unknown;
  const sourceText = original.toString('utf8');
  if (!Buffer.from(sourceText, 'utf8').equals(original)) throw new Error('Model JSON is not valid UTF-8; source files are unchanged.');
  try { parsed = JSON.parse(sourceText); rejectDuplicateKeys(sourceText); } catch { throw new Error('Model JSON is invalid or ambiguous; source files are unchanged.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray((parsed as Record<string, unknown>).models)) {
    throw new Error('Model file has an unsupported structure; source files are unchanged.');
  }
  const record = parsed as Record<string, unknown>;
  const models = record.models as unknown[];
  for (const entry of models) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Unsupported model entry; no source files were changed.');
    const m = entry as Record<string, unknown>;
    if ((m.apiKey !== undefined && typeof m.apiKey !== 'string') || (m.encrypted !== undefined && typeof m.encrypted !== 'boolean') ||
        (m.encrypted === true && typeof m.apiKey !== 'string')) throw new Error('Unsupported model credential; no source files were changed.');
  }
  // mkdir is exclusive: never reuse or overwrite an existing output directory.
  fs.mkdirSync(out, { mode: 0o700 });
  privateWrite(path.join(out, 'original-models.json'), original);
  privateWrite(path.join(out, 'original-keyring.key'), ring);
  const previousEnv = process.env.ARA_KEYRING_FILE;
  try {
    process.env.ARA_KEYRING_FILE = path.join(out, 'original-keyring.key'); resetKeyCache();
    const decoded = models.map((entry) => {
      const m = entry as Record<string, unknown>;
      if (m.encrypted === true && typeof m.apiKey === 'string' && m.apiKey.startsWith('fallback:') && !validFallback(m.apiKey)) {
        throw new Error('A legacy fallback credential is malformed; originals and backups are retained.');
      }
      const value = m.encrypted === true ? decryptString(m.apiKey as string) : m.apiKey;
      if (isDecryptionFailure(value)) throw new Error('A credential cannot be decrypted; originals and backup copies are retained.');
      return { ...m, ...(m.apiKey === undefined ? {} : { apiKey: value }), ...(m.encrypted === true ? { encrypted: false } : {}) };
    });
    const encrypted = decoded.map((m) => typeof m.apiKey === 'string' && m.apiKey && m.apiKey !== 'none'
      ? { ...m, apiKey: encryptString(m.apiKey), encrypted: true } : m);
    const migrated = Buffer.from(JSON.stringify({ ...record, models: encrypted }, null, 2) + '\n', 'utf8');
    privateWrite(path.join(out, 'migrated-models.json'), migrated);
    if (!readSource(modelPath).equals(original) || !readSource(keyPath).equals(ring)) {
      throw new Error('An input changed during migration; do not use this output until reviewed.');
    }
    const manifest = Buffer.from(JSON.stringify({ format: 1, modelCount: models.length, originalModelsSha256: hash(original), originalKeyringSha256: hash(ring), migratedModelsSha256: hash(migrated), warning: 'Private files; original-models.json may contain plaintext secrets. Originals were not modified.' }, null, 2) + '\n');
    // A final manifest is published only after its complete write and fsync.
    // On error the .partial file and all backups remain for review.
    const pendingManifest = path.join(out, '.manifest.partial');
    privateWrite(pendingManifest, manifest);
    fs.linkSync(pendingManifest, path.join(out, 'manifest.json'));
    try { fs.unlinkSync(pendingManifest); } catch { /* retain private copy */ }
    return { count: models.length, outputDir: out };
  } finally {
    resetKeyCache();
    if (previousEnv === undefined) delete process.env.ARA_KEYRING_FILE; else process.env.ARA_KEYRING_FILE = previousEnv;
  }
}
