import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const fault = vi.hoisted(() => ({ mode: '', sync: 0, at: 0, target: '', hits: 0, reads: 0 }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return { ...fs,
    fsyncSync: (fd: number) => { fault.sync++; if (fault.mode === 'fsync' && fault.sync === fault.at) { fault.hits++; throw Object.assign(new Error('synthetic fsync'), { code: 'EIO' }); } return fs.fsyncSync(fd); },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => { if (fault.mode === 'rename' && String(args[1]) === fault.target) { fault.hits++; throw Object.assign(new Error('synthetic rename'), { code: 'EIO' }); } return fs.renameSync(...args); },
    readFileSync: (...args: Parameters<typeof fs.readFileSync>) => { if (fault.mode === 'edit' && String(args[0]) === fault.target && ++fault.reads === 2) { fault.hits++; fs.writeFileSync(fault.target, 'external edit'); } return fs.readFileSync(...args); },
  };
});
import { migrateModelCopy } from '../src/platform/modelMigration'; import { applyModelMigration, rollbackModelMigration } from '../src/platform/modelMigrationApply'; import { resetKeyCache } from '../src/platform/keystore';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-migration-apply-fault-')); const file = path.join(root, 'models.json'); const key = path.join(root, 'keyring.key'); const prepared = path.join(root, 'prepared');
const original = JSON.stringify({ models: [{ apiKey: 'synthetic-test' }] });
beforeEach(() => { fault.mode = ''; fault.sync = 0; fault.at = 0; fault.hits = 0; fault.reads = 0; fault.target = file; fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root); fs.writeFileSync(file, original); fs.writeFileSync(key, Buffer.alloc(32, 6).toString('base64')); migrateModelCopy(file, key, prepared); fault.sync = 0; resetKeyCache(); });
afterAll(() => { resetKeyCache(); fs.rmSync(root, { recursive: true, force: true }); });
describe('apply and rollback fault injection', () => {
  it.each([1, 2, 3])('preserves original after fsync failure at %s', (n) => {
    const k = fs.readFileSync(key); fault.mode = 'fsync'; fault.at = n; expect(() => applyModelMigration(prepared, file, key)).toThrow(); expect(fault.hits).toBe(1);
    expect(fs.readFileSync(file, 'utf8')).toBe(original); expect(fs.readFileSync(key)).toEqual(k);
  });
  it('retains recovery data when replacement rename fails', () => {
    fault.mode = 'rename'; expect(() => applyModelMigration(prepared, file, key)).toThrow(); expect(fault.hits).toBe(1); expect(fs.readFileSync(file, 'utf8')).toBe(original);
    const name = fs.readdirSync(root).find(n => n.startsWith('models.json.ara-recovery-'))!;
    expect(fs.readFileSync(path.join(root, name, 'previous-models.json'), 'utf8')).toBe(original);
  });
  it('does not overwrite an external edit observed before publication', () => {
    fault.mode = 'edit'; expect(() => applyModelMigration(prepared, file, key)).toThrow(); expect(fault.hits).toBe(1); fault.mode = '';
    expect(fs.readFileSync(file, 'utf8')).toBe('external edit');
  });
  it('preserves the migrated file if rollback rename fails', () => {
    applyModelMigration(prepared, file, key); const migrated = fs.readFileSync(file); fault.mode = 'rename';
    expect(() => rollbackModelMigration(prepared, file, key)).toThrow(); expect(fault.hits).toBe(1); expect(fs.readFileSync(file)).toEqual(migrated);
  });
});
