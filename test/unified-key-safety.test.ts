import * as realFs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const fault = vi.hoisted(() => ({ file: '', mode: '' }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return {
    ...fs,
    readFileSync: (...args: Parameters<typeof fs.readFileSync>) => {
      if (String(args[0]) === fault.file && fault.mode === 'read-denied') throw Object.assign(new Error('synthetic denied'), { code: 'EACCES' });
      return fs.readFileSync(...args);
    },
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      if (String(args[0]).startsWith(fault.file + '.ara-tmp-') && fault.mode === 'partial-write') { fs.writeFileSync(args[0], 'partial secret', { flag: 'wx', mode: 0o600 }); throw Object.assign(new Error('synthetic full disk'), { code: 'ENOSPC' }); }
      if (fault.mode === 'stage-fail' && String(args[0]).startsWith(fault.file + '.ara-tmp-')) throw Object.assign(new Error('synthetic full disk'), { code: 'ENOSPC' });
      return fs.writeFileSync(...args);
    },
    linkSync: (...args: Parameters<typeof fs.linkSync>) => {
      if (fault.mode === 'link-fail' && String(args[1]) === fault.file) throw Object.assign(new Error('synthetic unsupported hardlink'), { code: 'EPERM' });
      return fs.linkSync(...args);
    },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      if (fault.mode === 'rename-fail' && String(args[1]) === fault.file) throw Object.assign(new Error('synthetic rename failure'), { code: 'EIO' });
      return fs.renameSync(...args);
    },
  };
});
import { getUnifiedKey, hasUnifiedKey, resetUnifiedKey } from '../src/gateway/unifiedGateway';
const dir = realFs.mkdtempSync(path.join(os.tmpdir(), 'ara-unified-safety-'));
fault.file = path.join(dir, 'unified.json');
beforeEach(() => { vi.stubEnv('ARA_UNIFIED_KEY_FILE', fault.file); realFs.rmSync(fault.file, { force: true }); fault.mode = ''; });
afterAll(() => { vi.unstubAllEnvs(); realFs.rmSync(dir, { recursive: true, force: true }); });

describe('unified key preservation and failed storage', () => {
  it('does not overwrite malformed existing key files or authenticate with a replacement', () => {
    const original = '{broken'; realFs.writeFileSync(fault.file, original);
    expect(() => getUnifiedKey()).toThrow();
    expect(hasUnifiedKey({ 'x-api-key': 'synthetic' })).toBe(false);
    expect(realFs.readFileSync(fault.file, 'utf8')).toBe(original);
  });
  it('does not overwrite existing bytes when read access fails', () => {
    const original = '{"key":"sk-ara-existing"}'; realFs.writeFileSync(fault.file, original);
    fault.mode = 'read-denied'; expect(() => getUnifiedKey()).toThrow(); fault.mode = '';
    expect(realFs.readFileSync(fault.file, 'utf8')).toBe(original);
  });
  it('does not return an ephemeral key when key publication fails', () => {
    fault.mode = 'stage-fail'; expect(() => getUnifiedKey()).toThrow();
    expect(realFs.existsSync(fault.file)).toBe(false);
  });
  it('removes a partially staged key and does not publish it on write or link failure', () => {
    for (const mode of ['partial-write', 'link-fail']) {
      fault.mode = mode; expect(() => getUnifiedKey()).toThrow();
      expect(realFs.existsSync(fault.file)).toBe(false);
      expect(realFs.readdirSync(dir).filter(n => n.includes('.ara-tmp-'))).toEqual([]);
    }
  });
  it('retains existing unknown metadata and does not rotate it', () => {
    const original = JSON.stringify({ key: 'synthetic-existing-key', metadata: 'retain' });
    realFs.writeFileSync(fault.file, original);
    expect(getUnifiedKey()).toBe('synthetic-existing-key');
    expect(() => resetUnifiedKey()).toThrow();
    expect(realFs.readFileSync(fault.file, 'utf8')).toBe(original);
  });
  it('refuses creation when a cooperative lock is left behind', () => {
    realFs.writeFileSync(fault.file + '.lock', 'stale fixture');
    try { expect(() => getUnifiedKey()).toThrow(); expect(realFs.existsSync(fault.file)).toBe(false); }
    finally { realFs.rmSync(fault.file + '.lock', { force: true }); }
  });
  it.skipIf(process.platform === 'win32')('rejects a symlink without changing its target', () => {
    const target = path.join(dir, 'target.json'); const original = '{"key":"synthetic-target"}';
    realFs.writeFileSync(target, original); realFs.symlinkSync(target, fault.file);
    try { expect(() => getUnifiedKey()).toThrow(); expect(realFs.readFileSync(target, 'utf8')).toBe(original); }
    finally { realFs.rmSync(fault.file, { force: true }); realFs.rmSync(target, { force: true }); }
  });
  it('retains the old key on rotation failure and replaces it on success', () => {
    const old = getUnifiedKey();
    fault.mode = 'rename-fail'; expect(() => resetUnifiedKey()).toThrow();
    fault.mode = ''; expect(getUnifiedKey()).toBe(old); expect(hasUnifiedKey({ 'x-api-key': old })).toBe(true);
    const next = resetUnifiedKey(); expect(next).not.toBe(old);
    expect(hasUnifiedKey({ 'x-api-key': old })).toBe(false); expect(hasUnifiedKey({ 'x-api-key': next })).toBe(true);
  });
});
