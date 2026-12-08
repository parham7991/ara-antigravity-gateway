import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
const state = vi.hoisted(() => ({ file: '', fault: '', hits: 0, collision: '' }));
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>();
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      if (String(args[0]).startsWith(state.file + '.ara-tmp-') && ['partial', 'collision', 'external'].includes(state.fault)) {
        const fault = state.fault; state.hits++; state.fault = '';
        if (fault === 'partial') { fs.writeFileSync(args[0], 'partial', { flag: 'wx' }); throw Object.assign(new Error('synthetic disk full'), { code: 'ENOSPC' }); }
        if (fault === 'collision') { state.collision = String(args[0]); fs.writeFileSync(args[0], 'other-owner', { flag: 'wx' }); throw Object.assign(new Error('synthetic collision'), { code: 'EEXIST' }); }
        if (fault === 'external') fs.writeFileSync(state.file, JSON.stringify({ token: '', away: false, backup: false }));
      }
      return fs.writeFileSync(...args);
    },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      if (String(args[0]).startsWith(state.file + '.ara-tmp-') && state.fault === 'rename') {
        state.hits++; throw Object.assign(new Error('synthetic rename failure'), { code: 'EIO' });
      }
      return fs.renameSync(...args);
    },
  };
});
import { PHONE_DEFAULTS, savePhoneSettings, setPhoneSettingsFile, updatePhoneSettings } from '../src/gateway/phone/hub';
import { resetKeyCache } from '../src/platform/keystore';
let dir: string; let before: string;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-phone-fault-')); state.file = path.join(dir, 'phone.json'); process.env.ARA_KEYRING_FILE = path.join(dir, 'keyring.key'); process.env.ARA_DATA_DIR = dir; resetKeyCache(); setPhoneSettingsFile(state.file); });
beforeEach(() => { state.fault = ''; state.hits = 0; state.collision = ''; fs.rmSync(state.file, { force: true }); savePhoneSettings({ ...PHONE_DEFAULTS, token: 'synthetic-token' }); before = fs.readFileSync(state.file, 'utf8'); });
afterAll(() => { setPhoneSettingsFile(null); resetKeyCache(); delete process.env.ARA_KEYRING_FILE; delete process.env.ARA_DATA_DIR; fs.rmSync(dir, { recursive: true, force: true }); });
describe('phone staged write fault injection', () => {
  it.each(['partial', 'rename'])('preserves original on %s fault', (fault) => {
    state.fault = fault; expect(() => updatePhoneSettings({ away: true })).toThrow(); expect(state.hits).toBe(1);
    expect(fs.readFileSync(state.file, 'utf8')).toBe(before);
    expect(fs.readdirSync(dir).filter((n) => n.includes('.ara-tmp-') || n.endsWith('.lock'))).toEqual([]);
  });
  it('does not remove a colliding temp file', () => {
    state.fault = 'collision'; try {
      expect(() => updatePhoneSettings({ away: true })).toThrow(); expect(state.hits).toBe(1);
      expect(fs.readFileSync(state.file, 'utf8')).toBe(before); expect(fs.readFileSync(state.collision, 'utf8')).toBe('other-owner');
    } finally { fs.rmSync(state.collision, { force: true }); }
  });
  it('detects an external change before rename', () => {
    state.fault = 'external'; expect(() => updatePhoneSettings({ away: true })).toThrow(); expect(state.hits).toBe(1);
    expect(JSON.parse(fs.readFileSync(state.file, 'utf8'))).toEqual({ token: '', away: false, backup: false });
    expect(fs.readdirSync(dir).filter((n) => n.includes('.ara-tmp-') || n.endsWith('.lock'))).toEqual([]);
  });
});
