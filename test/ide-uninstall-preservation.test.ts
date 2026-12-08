import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/installer/system', async (original) => ({
  ...(await original<typeof import('../src/installer/system')>()),
  shutdownIdentifiedGateway: vi.fn(async () => false), removeStartupEntry: vi.fn(),
}));
import * as system from '../src/installer/system';
import { uninstallIde } from '../src/installer/ide';
import { writeState, readState, type IdeTarget } from '../src/installer/targets';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-ide-safe-uninstall-'));
const target: IdeTarget = { kind: 'ide', base: root, exe: path.join(root, 'ide.exe'), exeName: 'ide.exe', settingsFile: path.join(root, 'settings.json') };
const backup = target.settingsFile + '.ara-orig';
const port = 51321;
const prior = '{\n // user note\n "editor.fontSize": 14,\n}\n';
beforeAll(() => { vi.stubEnv('LOCALAPPDATA', path.join(root, 'local')); vi.stubEnv('APPDATA', path.join(root, 'roaming')); });
afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(root, { recursive: true, force: true }); });
beforeEach(() => { vi.clearAllMocks(); fs.rmSync(target.settingsFile, { force: true }); fs.rmSync(backup, { force: true }); writeState({ version: 'fixture', target: 'ide', base: root, port, antigravityVersion: null, installedAt: 'fixture', autoRepair: false, nodePath: process.execPath }); });
describe('IDE uninstall preserves live user settings', () => {
  it('stops before process changes if the IDE still points to this gateway', async () => {
    const live = JSON.stringify({ 'jetski.cloudCodeUrl': `http://127.0.0.1:${port}`, 'editor.fontSize': 33 });
    fs.writeFileSync(target.settingsFile, live); fs.writeFileSync(backup, prior);
    await expect(uninstallIde(target)).rejects.toThrow('restore');
    expect(fs.readFileSync(target.settingsFile, 'utf8')).toBe(live); expect(fs.readFileSync(backup, 'utf8')).toBe(prior);
    expect(readState()).not.toBeNull(); expect(system.shutdownIdentifiedGateway).not.toHaveBeenCalled(); expect(system.removeStartupEntry).not.toHaveBeenCalled();
  });
  it('allows cleanup after manual change and retains current settings and old backup', async () => {
    const current = '{\n // user edit preserved\n "editor.fontSize": 33,\n}\n';
    fs.writeFileSync(target.settingsFile, current); fs.writeFileSync(backup, prior);
    await uninstallIde(target);
    expect(fs.readFileSync(target.settingsFile, 'utf8')).toBe(current); expect(fs.readFileSync(backup, 'utf8')).toBe(prior);
    expect(readState()).toBeNull(); expect(system.removeStartupEntry).toHaveBeenCalledOnce();
  });
  it('rejects invalid settings before stopping anything', async () => {
    fs.writeFileSync(target.settingsFile, '{ broken'); fs.writeFileSync(backup, prior);
    await expect(uninstallIde(target)).rejects.toThrow('settings');
    expect(fs.readFileSync(target.settingsFile, 'utf8')).toBe('{ broken'); expect(readState()).not.toBeNull(); expect(system.shutdownIdentifiedGateway).not.toHaveBeenCalled();
  });
  it('retains an existing backup when current settings are absent', async () => {
    fs.writeFileSync(backup, prior); await uninstallIde(target);
    expect(fs.readFileSync(backup, 'utf8')).toBe(prior); expect(fs.existsSync(target.settingsFile)).toBe(false);
  });
});
