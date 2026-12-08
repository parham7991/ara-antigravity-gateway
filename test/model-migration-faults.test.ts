import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const fault = vi.hoisted(() => ({ syncAt: 0, count: 0, source: '', mutateAtRead: 0, reads: 0 }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return {
    ...fs,
    fsyncSync: (fd: number) => {
      fault.count++;
      if (fault.count === fault.syncAt) throw Object.assign(new Error('synthetic fsync failure'), { code: 'EIO' });
      return fs.fsyncSync(fd);
    },
    readFileSync: (...args: Parameters<typeof fs.readFileSync>) => {
      if (String(args[0]) === fault.source) {
        fault.reads++;
        if (fault.reads === fault.mutateAtRead) fs.writeFileSync(fault.source, '{"models":[],"changed":true}');
      }
      return fs.readFileSync(...args);
    },
  };
});
import { migrateModelCopy } from '../src/platform/modelMigration';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-migration-fault-'));
const source = path.join(root, 'models.json'); const key = path.join(root, 'keyring.key'); const out = path.join(root, 'out');
const data = JSON.stringify({ models: [{ apiKey: 'synthetic-secret', encrypted: false }] });
beforeEach(() => { fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root); fs.writeFileSync(source, data); fs.writeFileSync(key, Buffer.alloc(32, 11).toString('base64')); fault.syncAt = 0; fault.count = 0; fault.source = source; fault.mutateAtRead = 0; fault.reads = 0; });
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
describe('offline copy migration fault injection', () => {
  it.each([1, 2, 3, 4])('leaves source unchanged on synthetic fsync failure at step %s', (step) => {
    fault.syncAt = step; const oldKey = fs.readFileSync(key, 'utf8');
    expect(() => migrateModelCopy(source, key, out)).toThrow(); expect(fault.count).toBe(step);
    expect(fs.readFileSync(source, 'utf8')).toBe(data); expect(fs.readFileSync(key, 'utf8')).toBe(oldKey);
    expect(fs.existsSync(path.join(out, 'manifest.json'))).toBe(false);
  });
  it('marks an observed external source change as incomplete without overwriting it', () => {
    fault.mutateAtRead = 2;
    expect(() => migrateModelCopy(source, key, out)).toThrow('changed');
    expect(fs.readFileSync(source, 'utf8')).toBe('{"models":[],"changed":true}');
    expect(fs.readFileSync(path.join(out, 'original-models.json'), 'utf8')).toBe(data);
    expect(fs.existsSync(path.join(out, 'manifest.json'))).toBe(false);
  });
});
