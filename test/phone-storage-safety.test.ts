/** Isolated synthetic data: never reads a real user profile. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { PHONE_DEFAULTS, loadPhoneSettings, savePhoneSettings, setPhoneSettingsFile, updatePhoneSettings } from '../src/gateway/phone/hub';
import { resetKeyCache } from '../src/platform/keystore';

let dir: string;
let file: string;
let key: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-phone-safety-'));
  file = path.join(dir, 'phone.json'); key = path.join(dir, 'keyring.key');
  process.env.ARA_KEYRING_FILE = key; process.env.ARA_DATA_DIR = dir; resetKeyCache(); setPhoneSettingsFile(file);
});
afterEach(() => { resetKeyCache(); setPhoneSettingsFile(null); delete process.env.ARA_KEYRING_FILE; delete process.env.ARA_DATA_DIR; fs.rmSync(dir, { recursive: true, force: true }); });

describe('phone settings data preservation', () => {
  it.each([
    '{ "sensitive-marker": ',
    JSON.stringify({ token: '', unknownData: { keep: true } }),
    JSON.stringify({ token: { not: 'a string' }, away: false }),
    JSON.stringify({ token: '', away: 'maybe' }),
  ])('does not overwrite unsafe stored content', (original) => {
    fs.writeFileSync(file, original);
    expect(() => updatePhoneSettings({ away: true })).toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
  });
  it('does not discard an unreadable original token even when a replacement is supplied', () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 'synthetic-old' });
    const original = fs.readFileSync(file, 'utf8'); fs.rmSync(key); resetKeyCache();
    expect(() => updatePhoneSettings({ token: 'synthetic-replacement' })).toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
    expect(fs.existsSync(key)).toBe(false);
  });
  it('refuses an existing cooperative lock without touching it or the settings', () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 'synthetic-old' });
    const original = fs.readFileSync(file, 'utf8'); const lock = file + '.lock';
    fs.writeFileSync(lock, 'another-writer');
    expect(() => updatePhoneSettings({ away: true })).toThrow();
    expect(fs.readFileSync(lock, 'utf8')).toBe('another-writer');
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
  });
  it('writes and reads a regular phone update', () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 'synthetic-old' });
    updatePhoneSettings({ away: true });
    expect(loadPhoneSettings().away).toBe(true);
    expect(loadPhoneSettings().token).toBe('synthetic-old');
  });
  it.skipIf(process.platform === 'win32')('does not replace symlink settings', () => {
    const target = path.join(dir, 'other.json'); fs.writeFileSync(target, '{}'); fs.symlinkSync(target, file);
    expect(() => updatePhoneSettings({ away: true })).toThrow();
    expect(fs.lstatSync(file).isSymbolicLink()).toBe(true); expect(fs.readFileSync(target, 'utf8')).toBe('{}');
  });
});
