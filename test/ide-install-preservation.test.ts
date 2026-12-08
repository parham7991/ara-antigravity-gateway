import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/installer/runtime', () => ({ deployRuntime: vi.fn(() => 'fixture-runtime'), gatewayEntry: () => 'fixture-entry' }));
vi.mock('../src/installer/system', async (original) => ({ ...(await original<typeof import('../src/installer/system')>()), freePort: vi.fn(async () => ({ freed: true })), shutdownIdentifiedGateway: vi.fn(async () => false), createStartupEntry: vi.fn(), runStartupEntry: vi.fn(), sleep: vi.fn(async () => {}), getHealth: vi.fn(async () => null), isWindows: false }));
import { installIde } from '../src/installer/ide'; import * as S from '../src/installer/system'; import { deployRuntime } from '../src/installer/runtime';
import type { IdeTarget } from '../src/installer/targets';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-ide-install-safe-'));
const target: IdeTarget = { kind: 'ide', base: root, exe: path.join(root, 'fixture.exe'), exeName: 'fixture.exe', settingsFile: path.join(root, 'settings.json') };
const options = { port: 51321, nodePath: process.execPath, launch: false };
beforeEach(() => { vi.clearAllMocks(); fs.rmSync(target.settingsFile, { force: true }); fs.rmSync(target.settingsFile + '.ara-orig', { force: true }); process.env.LOCALAPPDATA = path.join(root, 'local'); });
afterAll(() => { delete process.env.LOCALAPPDATA; fs.rmSync(root, { recursive: true, force: true }); });
describe('IDE install preservation', () => {
  it('requires a manual targeted setting before changing services or runtime', async () => {
    const input = '{\n // keep comment\n "editor.fontSize": 14,\n}\n'; fs.writeFileSync(target.settingsFile, input);
    await expect(installIde(target, options)).rejects.toThrow('manually');
    expect(fs.readFileSync(target.settingsFile, 'utf8')).toBe(input); expect(fs.existsSync(target.settingsFile + '.ara-orig')).toBe(false);
    expect(S.freePort).not.toHaveBeenCalled(); expect(deployRuntime).not.toHaveBeenCalled();
  });
  it('preserves an already configured settings file including comments', async () => {
    const input = '{\n // keep comment\n "jetski.cloudCodeUrl":"http://127.0.0.1:51321",\n "editor.fontSize": 14,\n}\n'; fs.writeFileSync(target.settingsFile, input);
    await installIde(target, options); expect(fs.readFileSync(target.settingsFile, 'utf8')).toBe(input); expect(deployRuntime).toHaveBeenCalledOnce();
  });
  it('preserves malformed settings before service changes', async () => {
    fs.writeFileSync(target.settingsFile, '{broken'); await expect(installIde(target, options)).rejects.toThrow('settings');
    expect(fs.readFileSync(target.settingsFile, 'utf8')).toBe('{broken'); expect(S.freePort).not.toHaveBeenCalled();
  });
});
