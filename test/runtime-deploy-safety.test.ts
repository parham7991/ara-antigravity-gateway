/** Runtime deployment uses only temporary synthetic directories. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const fault = vi.hoisted(() => ({ mode: '', hits: 0 }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return {
    ...fs,
    cpSync: (...args: Parameters<typeof fs.cpSync>) => {
      if (fault.mode === 'copy') { fault.hits++; throw Object.assign(new Error('synthetic copy failure'), { code: 'ENOSPC' }); }
      const result = fs.cpSync(...args);
      if (fault.mode === 'corrupt' && String(args[1]).endsWith('dist')) {
        fault.hits++; fs.writeFileSync(path.join(String(args[1]), 'gateway', 'launcher.js'), 'corrupted stage');
      }
      return result;
    },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      if ((fault.mode === 'publish' || fault.mode === 'publish-rollback') && String(args[0]).includes('.staging')) {
        fault.hits++; throw Object.assign(new Error('synthetic publish failure'), { code: 'EIO' });
      }
      if (fault.mode === 'publish-rollback' && String(args[0]).includes('.ara-prev-')) {
        fault.hits++; throw Object.assign(new Error('synthetic rollback failure'), { code: 'EIO' });
      }
      return fs.renameSync(...args);
    },
  };
});
import { deployRuntime } from '../src/installer/runtime';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-runtime-safety-'));
const src = path.join(root, 'source'); const dest = path.join(root, 'target', 'gateway');
function createSource() {
  fs.mkdirSync(path.join(src, 'dist', 'gateway'), { recursive: true }); fs.mkdirSync(path.join(src, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(src, 'dist', 'gateway', 'launcher.js'), 'new launcher'); fs.writeFileSync(path.join(src, 'bin', 'ara.js'), 'new cli');
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ dependencies: {} }));
}
beforeEach(() => {
  fault.mode = ''; fault.hits = 0; fs.rmSync(root, { recursive: true, force: true }); createSource();
  fs.mkdirSync(dest, { recursive: true }); fs.writeFileSync(path.join(dest, 'marker'), 'old runtime');
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
const backups = () => fs.readdirSync(path.dirname(dest)).filter(n => n.startsWith('gateway.ara-prev-'));
describe('runtime deployment preservation', () => {
  it('keeps a separate previous runtime after a successful upgrade', () => {
    expect(deployRuntime(src, dest)).toBe(dest); expect(fs.readFileSync(path.join(dest, 'bin', 'ara.js'), 'utf8')).toBe('new cli');
    const b = backups(); expect(b).toHaveLength(1); expect(fs.readFileSync(path.join(path.dirname(dest), b[0], 'gateway', 'marker'), 'utf8')).toBe('old runtime');
  });
  it('refuses source and destination trees nested inside each other', () => {
    expect(() => deployRuntime(src, path.join(src, 'dist', 'nested-runtime'))).toThrow('overlap');
    expect(fs.readFileSync(path.join(src, 'dist', 'gateway', 'launcher.js'), 'utf8')).toBe('new launcher');
  });
  it('preserves an existing legacy recovery folder instead of deleting it', () => {
    fs.mkdirSync(dest + '.old'); fs.writeFileSync(path.join(dest + '.old', 'evidence'), 'keep');
    expect(() => deployRuntime(src, dest)).toThrow(); expect(fs.readFileSync(path.join(dest + '.old', 'evidence'), 'utf8')).toBe('keep');
    expect(fs.readFileSync(path.join(dest, 'marker'), 'utf8')).toBe('old runtime');
  });
  it('rejects corrupt staged output before swapping', () => {
    fault.mode = 'corrupt'; expect(() => deployRuntime(src, dest)).toThrow(); expect(fault.hits).toBe(1);
    expect(fs.readFileSync(path.join(dest, 'marker'), 'utf8')).toBe('old runtime');
  });
  it('refuses a missing required production dependency', () => {
    fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ dependencies: { 'fixture-missing': '1' } }));
    expect(() => deployRuntime(src, dest)).toThrow('dependency'); expect(fs.readFileSync(path.join(dest, 'marker'), 'utf8')).toBe('old runtime');
  });
  it('permits a missing optional production dependency', () => {
    fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ optionalDependencies: { 'fixture-optional': '1' } }));
    expect(deployRuntime(src, dest)).toBe(dest);
  });
  it('preserves live runtime when copying fails', () => {
    fault.mode = 'copy'; expect(() => deployRuntime(src, dest)).toThrow(); expect(fault.hits).toBe(1);
    expect(fs.readFileSync(path.join(dest, 'marker'), 'utf8')).toBe('old runtime');
  });
  it('restores the old runtime if publishing fails', () => {
    fault.mode = 'publish'; expect(() => deployRuntime(src, dest)).toThrow(); expect(fault.hits).toBe(1);
    expect(fs.readFileSync(path.join(dest, 'marker'), 'utf8')).toBe('old runtime');
  });
  it('retains the old runtime in recovery if publishing and rollback both fail', () => {
    fault.mode = 'publish-rollback'; expect(() => deployRuntime(src, dest)).toThrow(); expect(fault.hits).toBe(2);
    const b = backups(); expect(b).toHaveLength(1); expect(fs.readFileSync(path.join(path.dirname(dest), b[0], 'gateway', 'marker'), 'utf8')).toBe('old runtime');
  });
});
