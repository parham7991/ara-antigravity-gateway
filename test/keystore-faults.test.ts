import * as actualFs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const fault = vi.hoisted(() => ({ path: '', mode: '', writes: 0, reads: 0 }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return {
    ...fs,
    readFileSync: (...args: Parameters<typeof fs.readFileSync>) => {
      if (String(args[0]) === fault.path) fault.reads++;
      if (String(args[0]) === fault.path && fault.mode === 'read-denied') {
        throw Object.assign(new Error('synthetic read denial'), { code: 'EACCES' });
      }
      return fs.readFileSync(...args);
    },
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      if (String(args[0]) === fault.path) {
        fault.writes++;
        if (fault.mode === 'partial-write') {
          fault.mode = '';
          fs.writeFileSync(fault.path, 'partial', { flag: 'wx' });
          throw Object.assign(new Error('synthetic disk full'), { code: 'ENOSPC' });
        }
        if (fault.mode === 'competing-create') {
          fault.mode = '';
          fs.writeFileSync(fault.path, Buffer.alloc(32, 42).toString('base64'), { flag: 'wx' });
          throw Object.assign(new Error('synthetic concurrent creator'), { code: 'EEXIST' });
        }
      }
      return fs.writeFileSync(...args);
    },
  };
});

import { decryptString, encryptString, resetKeyCache } from '../src/platform/keystore';
const dir = actualFs.mkdtempSync(path.join(os.tmpdir(), 'ara-key-fault-'));
fault.path = path.join(dir, 'keyring.key');

beforeEach(() => {
  vi.stubEnv('ARA_KEYRING_FILE', fault.path);
  actualFs.rmSync(fault.path, { force: true });
  fault.mode = ''; fault.writes = 0; fault.reads = 0; resetKeyCache();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterAll(() => { vi.unstubAllEnvs(); actualFs.rmSync(dir, { recursive: true, force: true }); });

describe('keyring fault safety using injected fs failures', () => {
  it('does not attempt to overwrite an existing unreadable keyring', () => {
    const original = Buffer.alloc(32, 7).toString('base64');
    actualFs.writeFileSync(fault.path, original);
    fault.writes = 0; fault.reads = 0; fault.mode = 'read-denied';
    expect(() => encryptString('synthetic fixture secret')).toThrow('encryption');
    expect(fault.reads).toBe(1);
    expect(fault.writes).toBe(0);
    fault.mode = '';
    expect(actualFs.readFileSync(fault.path, 'utf8')).toBe(original);
  });
  it('does not overwrite a partial key after a simulated disk-full creation failure', () => {
    fault.mode = 'partial-write';
    expect(() => encryptString('synthetic fixture secret')).toThrow('encryption');
    expect(actualFs.readFileSync(fault.path, 'utf8')).toBe('partial');
    resetKeyCache(); fault.writes = 0;
    expect(() => encryptString('another synthetic secret')).toThrow('encryption');
    expect(fault.writes).toBe(0);
    expect(actualFs.readFileSync(fault.path, 'utf8')).toBe('partial');
  });
  it('loads the winner after a simulated exclusive-create EEXIST', () => {
    fault.mode = 'competing-create';
    const result = encryptString('synthetic fixture secret');
    expect(fault.writes).toBe(1);
    expect(result.startsWith('ara1:')).toBe(true);
    expect(actualFs.readFileSync(fault.path, 'utf8')).toBe(Buffer.alloc(32, 42).toString('base64'));
    resetKeyCache();
    expect(decryptString(result)).toBe('synthetic fixture secret');
  });
});
