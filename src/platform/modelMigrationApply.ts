/** Explicit offline apply/rollback for a previously prepared model snapshot. */
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { withWriteLock } from './writeLock';

const LIMIT = 16 * 1024 * 1024;
function readRegular(file: string): Buffer {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > LIMIT) throw new Error('Expected a regular, unlinked file of at most 16 MiB.');
  return fs.readFileSync(file);
}
function digest(data: Buffer): string { return crypto.createHash('sha256').update(data).digest('hex'); }
function saveCopy(file: string, data: Buffer): void {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (!fs.readFileSync(file).equals(data)) throw new Error('Recovery copy verification failed.');
}
function readPrepared(dir: string, kind: 'models' | 'phone'): { original: Buffer; migrated: Buffer; ring: Buffer } {
  const root = path.resolve(dir); const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Preparation directory must be a real directory.');
  const manifestBytes = readRegular(path.join(root, 'manifest.json'));
  let manifest: Record<string, unknown>;
  try { manifest = JSON.parse(manifestBytes.toString('utf8')) as Record<string, unknown>; } catch { throw new Error('Preparation manifest is invalid.'); }
  if (!manifest || manifest.format !== 1 || (kind === 'phone' ? manifest.kind !== 'phone' : manifest.kind !== undefined && manifest.kind !== 'models')) throw new Error('Preparation manifest is unsupported.');
  const original = readRegular(path.join(root, `original-${kind}.json`));
  const migrated = readRegular(path.join(root, `migrated-${kind}.json`));
  const ring = readRegular(path.join(root, 'original-keyring.key'));
  const beforeHash = kind === 'phone' ? manifest.originalPhoneSha256 : manifest.originalModelsSha256;
  const afterHash = kind === 'phone' ? manifest.migratedPhoneSha256 : manifest.migratedModelsSha256;
  if (digest(original) !== beforeHash || digest(migrated) !== afterHash || digest(ring) !== manifest.originalKeyringSha256) {
    throw new Error('Prepared files do not match their manifest; nothing was applied.');
  }
  return { original, migrated, ring };
}
function update(mode: 'apply' | 'rollback', preparedDir: string, modelFile: string, keyFile: string, kind: 'models' | 'phone' = 'models'): string {
  const preparedPath = path.resolve(preparedDir); const model = path.resolve(modelFile); const key = path.resolve(keyFile);
  const actualRoot = fs.realpathSync(preparedPath);
  const actualModel = fs.realpathSync(model); const actualKey = fs.realpathSync(key);
  const inside = (file: string): boolean => {
    const rel = path.relative(actualRoot, file);
    return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
  };
  if (actualModel === actualKey || inside(actualModel) || inside(actualKey)) throw new Error('Targets must not be preparation files.');
  return withWriteLock(model, () => {
    const prepared = readPrepared(preparedPath, kind);
    const expected = mode === 'apply' ? prepared.original : prepared.migrated;
    const replacement = mode === 'apply' ? prepared.migrated : prepared.original;
    const current = readRegular(model); const ring = readRegular(key);
    if (!current.equals(expected) || !ring.equals(prepared.ring)) throw new Error('Model or keyring changed since preparation; retain all files and review.');
    // A unique directory retains the matched old model and keyring on both
    // success and failure. No existing recovery directory is overwritten.
    const recovery = fs.mkdtempSync(model + '.ara-recovery-');
    saveCopy(path.join(recovery, `previous-${kind}.json`), current);
    saveCopy(path.join(recovery, 'keyring.key'), ring);
    const staged = path.join(recovery, 'replacement.json');
    saveCopy(staged, replacement);
    if (!readRegular(model).equals(current) || !readRegular(key).equals(ring)) throw new Error('Model or keyring changed during staging; retained recovery copies.');
    fs.renameSync(staged, model);
    if (!readRegular(model).equals(replacement)) throw new Error('Model replacement could not be verified; retained recovery copies.');
    return recovery;
  });
}
export const applyModelMigration = (prepared: string, models: string, key: string): string => update('apply', prepared, models, key);
export const rollbackModelMigration = (prepared: string, models: string, key: string): string => update('rollback', prepared, models, key);

export const applyPhoneMigration = (prepared: string, phone: string, key: string): string => update('apply', prepared, phone, key, 'phone');
export const rollbackPhoneMigration = (prepared: string, phone: string, key: string): string => update('rollback', prepared, phone, key, 'phone');
