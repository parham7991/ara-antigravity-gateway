import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ running: new Set<string>(), fail: false, kill: vi.fn(), deploy: vi.fn(() => 'runtime'), launch: vi.fn(), free: vi.fn(async () => ({ freed: true })), shutdown: vi.fn(async () => false) }));
vi.mock('../src/installer/system', async (original) => ({
  ...(await original<typeof import('../src/installer/system')>()),
  isWindows: true,
  isProcessRunning: (image: string) => { if (m.fail) throw new Error('process query failed'); return m.running.has(image); },
  killProcess: m.kill,
  waitUntilGone: async (images: string[]) => { if (m.fail) throw new Error('process query failed'); return !images.some(i => m.running.has(i)); },
  freePort: m.free, shutdownIdentifiedGateway: m.shutdown,
  launchDetached: m.launch, sleep: async () => {},
  createStartupEntry: () => null, runStartupEntry: () => {}, getHealth: async () => null,
}));
vi.mock('../src/installer/runtime', () => ({ deployRuntime: m.deploy, gatewayEntry: () => 'gateway', cliEntry: () => 'cli', projectRoot: () => 'fixture' }));
import { installClassic, uninstallClassic } from '../src/installer/classic';
import { installIde } from '../src/installer/ide';
import type { ClassicTarget, IdeTarget } from '../src/installer/targets';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-process-safety-'));
const target: ClassicTarget = { kind: 'classic', base: root, resources: root, asar: path.join(root, 'fixture.asar'), exe: path.join(root, 'fake.exe'), exeName: 'fake.exe', lsBinary: path.join(root, 'fake-ls.exe') };
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
const options = { port: 51233, launch: false, autoRepair: false, force: false, nodePath: process.execPath };
afterEach(() => { m.running.clear(); m.fail = false; m.kill.mockClear(); m.deploy.mockClear(); m.free.mockClear(); m.shutdown.mockClear(); m.launch.mockClear(); });

describe('conservative Windows process handling', () => {
  for (const image of ['fake.exe', 'language_server.exe']) {
    it(`refuses classic install and uninstall while ${image} exists without changing runtime or sending termination`, async () => {
      m.running.add(image);
      fs.writeFileSync(target.asar, 'fixture');
      await expect(installClassic(target, options)).rejects.toThrow(/close|running/i);
      await expect(uninstallClassic(target, { purge: false, launch: false })).rejects.toThrow(/close|running/i);
      expect(fs.readFileSync(target.asar, 'utf8')).toBe('fixture');
      expect(m.kill).not.toHaveBeenCalled();
      expect(m.deploy).not.toHaveBeenCalled();
      expect(m.free).not.toHaveBeenCalled();
      expect(m.shutdown).not.toHaveBeenCalled();
    });
  }
  it('fails closed on process discovery errors before deploying runtime or stopping a gateway', async () => {
    m.fail = true;
    await expect(installClassic(target, options)).rejects.toThrow();
    expect(m.kill).not.toHaveBeenCalled(); expect(m.deploy).not.toHaveBeenCalled(); expect(m.free).not.toHaveBeenCalled();
  });
  it('does not force-kill a running IDE to restart it', async () => {
    const settings = path.join(root, 'settings.json'); fs.writeFileSync(settings, JSON.stringify({ 'jetski.cloudCodeUrl': 'http://127.0.0.1:51233' }));
    const exe = path.join(root, 'ide.exe'); fs.writeFileSync(exe, 'fixture');
    const ide: IdeTarget = { kind: 'ide', base: root, exe, exeName: 'ide.exe', settingsFile: settings };
    m.running.add('ide.exe');
    vi.stubEnv('LOCALAPPDATA', path.join(root, 'local')); vi.stubEnv('APPDATA', path.join(root, 'roaming'));
    try { await installIde(ide, { port: 51233, nodePath: process.execPath, launch: true }); }
    finally { vi.unstubAllEnvs(); }
    expect(m.kill).not.toHaveBeenCalled(); expect(m.launch).not.toHaveBeenCalled();
  });
});
