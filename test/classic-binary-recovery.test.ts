import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const fault = vi.hoisted(() => ({ mode: '', hits: 0, file: '' }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return { ...fs,
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      if (fault.mode === 'rename' && String(args[1]) === fault.file) { fault.hits++; throw Object.assign(new Error('synthetic rename'), { code: 'EIO' }); }
      return fs.renameSync(...args);
    },
    fsyncSync: (fd: number) => {
      if (fault.mode === 'fsync') { fault.hits++; throw Object.assign(new Error('synthetic fsync'), { code: 'ENOSPC' }); }
      return fs.fsyncSync(fd);
    },
  };
});
import { createBinaryBackupIfAbsent, writeBinaryWithRecovery } from '../src/installer/binaryRecovery';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-binary-recovery-')); const file = path.join(dir, 'language_server.exe');
const old = Buffer.from('old-synthetic-binary'), replacement = Buffer.from('new-synthetic-binary');
beforeEach(() => { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir); fs.writeFileSync(file, old); fault.mode = ''; fault.hits = 0; fault.file = file; });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const histories = () => fs.readdirSync(dir).filter(n => n.startsWith('language_server.exe.ara-history-')).map(n => path.join(dir, n));
describe('classic binary recovery', () => {
  it('retains the exact prior binary while replacing it', () => {
    writeBinaryWithRecovery(file, old, replacement); expect(fs.readFileSync(file)).toEqual(replacement);
    const h = histories(); expect(h).toHaveLength(1); expect(fs.readFileSync(path.join(h[0], 'before'))).toEqual(old);
  });
  it.each(['fsync', 'rename'])('preserves the live binary on injected %s failure', (mode) => {
    fault.mode = mode; expect(() => writeBinaryWithRecovery(file, old, replacement)).toThrow(); expect(fault.hits).toBe(1); expect(fs.readFileSync(file)).toEqual(old);
    if (mode === 'rename') expect(fs.readFileSync(path.join(histories()[0], 'before'))).toEqual(old);
  });
  it('refuses a source changed since the read', () => {
    fs.writeFileSync(file, 'external edit'); expect(() => writeBinaryWithRecovery(file, old, replacement)).toThrow('changed'); expect(fs.readFileSync(file, 'utf8')).toBe('external edit');
  });
  it('creates an original backup without replacing an existing one', () => {
    const backup = file + '.ara-orig'; createBinaryBackupIfAbsent(file, backup, old); expect(fs.readFileSync(backup)).toEqual(old);
    fs.writeFileSync(file, replacement); createBinaryBackupIfAbsent(file, backup, replacement); expect(fs.readFileSync(backup)).toEqual(old);
  });
});
