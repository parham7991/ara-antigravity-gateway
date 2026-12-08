import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as net from 'node:net';
import * as http from 'node:http';
import { once } from 'node:events';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../src/installer/runtime', () => ({
  deployRuntime: vi.fn(() => { throw new Error('deployRuntime must not be called for occupied port'); }),
  gatewayEntry: () => 'synthetic', cliEntry: () => 'synthetic', projectRoot: () => 'synthetic',
}));
import { installClassic } from '../src/installer/classic';
import { installIde } from '../src/installer/ide';
import { deployRuntime } from '../src/installer/runtime';
import { writeState, clearState, type ClassicTarget, type IdeTarget } from '../src/installer/targets';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-preflight-'));
let server: net.Server;
let port: number;
beforeAll(async () => {
  vi.stubEnv('LOCALAPPDATA', path.join(root, 'Local'));
  vi.stubEnv('APPDATA', path.join(root, 'Roaming'));
  server = net.createServer((socket) => socket.destroy());
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  port = (server.address() as net.AddressInfo).port;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs(); fs.rmSync(root, { recursive: true, force: true });
});

describe('occupied-port preflight', () => {
  it('classic install aborts before runtime deployment or touching the app', async () => {
    const t: ClassicTarget = { kind: 'classic', base: root, resources: root, asar: path.join(root, 'fixture.asar'), exe: path.join(root, 'fake.exe'), exeName: 'fake-ara-fixture.exe', lsBinary: path.join(root, 'fake-ls.exe') };
    fs.writeFileSync(t.asar, 'fixture');
    await expect(installClassic(t, { port, launch: false, autoRepair: false, force: false, nodePath: process.execPath })).rejects.toThrow('unavailable');
    expect(fs.readFileSync(t.asar, 'utf8')).toBe('fixture');
    expect(fs.existsSync(t.asar + '.ara-orig')).toBe(false);
    expect(vi.mocked(deployRuntime)).not.toHaveBeenCalled();
    expect(server.listening).toBe(true);
  });
  it('does not stop the previous gateway if a newly chosen port is occupied', async () => {
    let stopped = 0;
    const prior = http.createServer((req, res) => {
      if (req.url === '/ara/health') res.end(JSON.stringify({ service: 'ara-gateway' }));
      else if (req.url === '/ara/shutdown') { stopped++; res.statusCode = 202; res.end(); }
      else { res.statusCode = 404; res.end(); }
    });
    prior.listen(0, '127.0.0.1'); await once(prior, 'listening');
    try {
      const priorPort = (prior.address() as net.AddressInfo).port;
      writeState({ version: 'fixture', target: 'classic', base: root, port: priorPort, antigravityVersion: 'fixture', installedAt: 'fixture', autoRepair: false, nodePath: process.execPath });
      const t: ClassicTarget = { kind: 'classic', base: root, resources: root, asar: path.join(root, 'fixture.asar'), exe: path.join(root, 'fake.exe'), exeName: 'fake.exe', lsBinary: path.join(root, 'fake-ls.exe') };
      await expect(installClassic(t, { port, launch: false, autoRepair: false, force: false, nodePath: process.execPath })).rejects.toThrow('unavailable');
      expect(stopped).toBe(0);
    } finally {
      clearState(); await new Promise<void>((resolve) => prior.close(() => resolve()));
    }
  });
  it('IDE install aborts before runtime deployment or editing settings', async () => {
    const t: IdeTarget = { kind: 'ide', base: root, exe: path.join(root, 'fake.exe'), exeName: 'fake-ara-fixture.exe', settingsFile: path.join(root, 'settings.json') };
    const input = JSON.stringify({ kept: true, 'jetski.cloudCodeUrl': `http://127.0.0.1:${port}` });
    fs.writeFileSync(t.settingsFile, input);
    await expect(installIde(t, { port, nodePath: process.execPath, launch: false })).rejects.toThrow('unavailable');
    expect(fs.readFileSync(t.settingsFile, 'utf8')).toBe(input);
    expect(vi.mocked(deployRuntime)).not.toHaveBeenCalled();
    expect(server.listening).toBe(true);
  });
});
