import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrateModelCopy } from '../src/platform/modelMigration';
import { applyModelMigration, rollbackModelMigration } from '../src/platform/modelMigrationApply';
import { resetKeyCache } from '../src/platform/keystore';
let root: string, file: string, key: string, prepared: string, original: Buffer, migrated: Buffer;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-migration-apply-')); file = path.join(root, 'models.json'); key = path.join(root, 'keyring.key'); prepared = path.join(root, 'prepared');
  fs.writeFileSync(key, Buffer.alloc(32, 3).toString('base64')); original = Buffer.from(JSON.stringify({ models: [{ name: 'models/a', provider: 'openai', apiUrl: 'https://example.invalid', apiKey: 'synthetic-plain' }] })); fs.writeFileSync(file, original);
  migrateModelCopy(file, key, prepared); migrated = fs.readFileSync(path.join(prepared, 'migrated-models.json')); resetKeyCache();
});
afterEach(() => { resetKeyCache(); fs.rmSync(root, { recursive: true, force: true }); });
const backups = () => fs.readdirSync(root).filter(n => n.startsWith('models.json.ara-recovery-')).map(n => path.join(root, n));
describe('explicit model migration and rollback', () => {
  it('applies only the matching snapshot, saves verified copies, and rolls back without changing the keyring', () => {
    const k = fs.readFileSync(key); const appliedBackup = applyModelMigration(prepared, file, key);
    expect(fs.readFileSync(file)).toEqual(migrated); expect(fs.readFileSync(key)).toEqual(k);
    expect(fs.readFileSync(path.join(appliedBackup, 'previous-models.json'))).toEqual(original); expect(fs.readFileSync(path.join(appliedBackup, 'keyring.key'))).toEqual(k);
    const rollbackBackup = rollbackModelMigration(prepared, file, key); expect(fs.readFileSync(file)).toEqual(original); expect(fs.readFileSync(key)).toEqual(k);
    expect(backups()).toHaveLength(2); expect(fs.readFileSync(path.join(rollbackBackup, 'previous-models.json'))).toEqual(migrated);
  });
  it('rejects a changed target or keyring without writing it', () => {
    fs.writeFileSync(file, 'later model edit'); expect(() => applyModelMigration(prepared, file, key)).toThrow(); expect(fs.readFileSync(file, 'utf8')).toBe('later model edit');
    fs.writeFileSync(file, original); fs.writeFileSync(key, 'different key'); expect(() => applyModelMigration(prepared, file, key)).toThrow(); expect(fs.readFileSync(file)).toEqual(original);
  });
  it('does not roll back over later model edits', () => {
    applyModelMigration(prepared, file, key); fs.writeFileSync(file, 'later edit');
    expect(() => rollbackModelMigration(prepared, file, key)).toThrow(); expect(fs.readFileSync(file, 'utf8')).toBe('later edit');
  });
  it('rejects a modified prepared copy before touching target', () => {
    fs.writeFileSync(path.join(prepared, 'migrated-models.json'), '{"models":[]}');
    expect(() => applyModelMigration(prepared, file, key)).toThrow(); expect(fs.readFileSync(file)).toEqual(original);
  });
  it('does not touch a lock held by another writer', () => {
    fs.writeFileSync(file + '.lock', 'other writer'); expect(() => applyModelMigration(prepared, file, key)).toThrow();
    expect(fs.readFileSync(file)).toEqual(original); expect(fs.readFileSync(file + '.lock', 'utf8')).toBe('other writer');
  });
});
