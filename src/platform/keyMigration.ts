/**
 * Explicit, offline key-at-rest migration used by `ara keyring ...`.
 *
 *  status   reports formats only (never prints secrets)
 *  protect  Windows: wraps an existing plaintext keyring with DPAPI CurrentUser,
 *           then encrypts a plaintext Unified API key under that keyring
 *  legacy   re-encrypts reversible `fallback:` (Base64) model credentials via
 *           the reviewed copy-then-apply migration with a recovery directory
 *
 * Nothing runs automatically. Stop every gateway first. Every step verifies its
 * result before replacing a file and keeps the previous file unless told not to.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { dataFile } from './paths';
import { dpapiKey } from './dpapi';
import { encryptString, keyPath, resetKeyCache } from './keystore';
import { migrateModelCopy, validFallback } from './modelMigration';
import { applyModelMigration } from './modelMigrationApply';
import { withWriteLock } from './writeLock';
import { protectUnifiedKey, unifiedKeyStatus } from '../gateway/unifiedGateway';

export type RingState = 'missing' | 'plain' | 'dpapi' | 'invalid';

export interface KeyStatus {
  keyring: RingState;
  unifiedKey: 'missing' | 'plain' | 'protected' | 'invalid';
  legacyFallbackModels: number;
  plaintextModels: number;
  phoneLegacyFallback: boolean;
}

const B64_32 = /^[A-Za-z0-9+/]{43}=?$/;

export function ringState(file = keyPath()): RingState {
  let text: string;
  try { text = fs.readFileSync(file, 'utf8').trim(); }
  catch (e) { return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'invalid'; }
  if (/^dpapi1:[A-Za-z0-9+/]+={0,2}$/.test(text)) return 'dpapi';
  const n = text.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  return B64_32.test(n) && Buffer.from(n, 'base64').length === 32 ? 'plain' : 'invalid';
}

function readJson(file: string): Record<string, unknown> | null {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  catch { return null; }
}

export function keyStatus(): KeyStatus {
  const models = readJson(dataFile('custom_models.json'));
  const list = Array.isArray(models?.models) ? (models!.models as Record<string, unknown>[]) : [];
  let legacy = 0, plain = 0;
  for (const m of list) {
    if (!m || typeof m !== 'object' || typeof m.apiKey !== 'string' || !m.apiKey || m.apiKey === 'none') continue;
    if (m.encrypted === true && m.apiKey.startsWith('fallback:')) legacy++;
    else if (m.encrypted !== true) plain++;
  }
  const phone = readJson(dataFile('phone.json'));
  return {
    keyring: ringState(),
    unifiedKey: unifiedKeyStatus(),
    legacyFallbackModels: legacy,
    plaintextModels: plain,
    phoneLegacyFallback: typeof phone?.token === 'string' && (phone.token as string).startsWith('fallback:'),
  };
}

/**
 * Wrap an existing plaintext keyring with DPAPI (Windows, same user). The
 * plaintext original is kept as a private recovery copy unless keepBackup is
 * false; delete it yourself after confirming the gateway still decrypts.
 */
export function protectKeyring(opts: { keepBackup?: boolean } = {}): { state: 'protected' | 'already-protected'; backup?: string } {
  if (process.platform !== 'win32') throw new Error('DPAPI protection is available on Windows only.');
  const file = keyPath();
  return withWriteLock(file, () => {
    const state = ringState(file);
    if (state === 'dpapi') return { state: 'already-protected' as const };
    if (state !== 'plain') throw new Error(state === 'missing' ? 'No keyring exists yet; new keyrings on Windows are protected automatically.' : 'Existing keyring has an invalid format; nothing was changed.');
    const before = fs.readFileSync(file);
    const raw = Buffer.from(before.toString('utf8').trim().replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const wrapped = dpapiKey(raw, 'protect');
    if (!crypto.timingSafeEqual(dpapiKey(wrapped, 'unprotect'), raw)) throw new Error('DPAPI round-trip failed; nothing was changed.');
    const disk = `dpapi1:${wrapped.toString('base64')}`;
    let backup: string | undefined;
    if (opts.keepBackup !== false) {
      backup = `${file}.plaintext-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      const fd = fs.openSync(backup, 'wx', 0o600);
      try { fs.writeFileSync(fd, before); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    }
    const tmp = `${file}.ara-tmp-${process.pid}-${crypto.randomBytes(12).toString('hex')}`;
    try {
      const fd = fs.openSync(tmp, 'wx', 0o600);
      try { fs.writeFileSync(fd, disk); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      if (!fs.readFileSync(file).equals(before)) throw new Error('Keyring changed during protection; nothing was replaced.');
      fs.renameSync(tmp, file);
    } finally { try { fs.rmSync(tmp, { force: true }); } catch { /* private temporary */ } }
    resetKeyCache();
    if (ringState(file) !== 'dpapi') throw new Error('Protected keyring could not be verified; restore the backup.');
    return { state: 'protected' as const, backup };
  });
}

/** Re-encrypt legacy reversible `fallback:` model credentials (copy, verify, apply). */
export function migrateLegacyModels(workDir: string): { migrated: number; preparedDir?: string; recoveryDir?: string } {
  const models = dataFile('custom_models.json');
  const parsed = readJson(models);
  const list = Array.isArray(parsed?.models) ? (parsed!.models as Record<string, unknown>[]) : [];
  const legacy = list.filter((m) => m && m.encrypted === true && typeof m.apiKey === 'string' && (m.apiKey as string).startsWith('fallback:'));
  if (!legacy.length) return { migrated: 0 };
  if (legacy.some((m) => !validFallback(m.apiKey as string))) throw new Error('A legacy fallback credential is malformed; nothing was changed.');
  const prepared = path.join(workDir, `models-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
  // v3.7 wrote Base64 exactly when it could not create or use a keyring, so a
  // legacy file often has no keyring yet. Create one through the normal
  // keystore path (DPAPI-protected by default on Windows) and verify it exists
  // before copying; an existing keyring is never replaced.
  if (ringState() === 'missing') {
    resetKeyCache();
    encryptString('ara-keyring-init');
    resetKeyCache();
    if (ringState() === 'missing') throw new Error('Could not create a keyring; nothing was changed.');
  }
  migrateModelCopy(models, keyPath(), prepared);
  const recovery = applyModelMigration(prepared, models, keyPath());
  return { migrated: legacy.length, preparedDir: prepared, recoveryDir: recovery };
}

/** Run every applicable step in a safe order: legacy models, keyring, Unified key. */
export function protectAll(opts: { keepBackup?: boolean; workDir: string }): string[] {
  const done: string[] = [];
  const legacy = migrateLegacyModels(opts.workDir);
  if (legacy.migrated) done.push(`Re-encrypted ${legacy.migrated} legacy Base64 credential(s); private copies: ${legacy.preparedDir}; recovery: ${legacy.recoveryDir}`);
  if (process.platform === 'win32' && ringState() !== 'missing') {
    const r = protectKeyring({ keepBackup: opts.keepBackup });
    done.push(r.state === 'protected' ? `Keyring wrapped with DPAPI.${r.backup ? ` Plaintext recovery copy: ${r.backup} (delete after verifying).` : ''}` : 'Keyring already DPAPI-protected.');
  }
  const ring = ringState();
  if (ring === 'dpapi' || (process.platform !== 'win32' && ring !== 'invalid')) {
    const u = protectUnifiedKey();
    if (u !== 'missing') done.push(u === 'protected' ? 'Unified API key encrypted at rest (same value; clients keep working).' : 'Unified API key already encrypted.');
  }
  return done;
}
