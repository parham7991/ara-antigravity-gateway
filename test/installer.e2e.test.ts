/**
 * Full install -> update -> repair -> uninstall cycle against a fake
 * Antigravity folder in a temp dir. Uses real asar archives.
 */
import * as asar from '@electron/asar';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-inst-'));

vi.mock('../src/installer/runtime', () => ({
  deployRuntime: () => path.join(root, 'runtime'),
  gatewayEntry: (r: string) => path.join(r || path.join(root, 'runtime'), 'bin', 'ara-gateway.js'),
  cliEntry: (r: string) => path.join(r || path.join(root, 'runtime'), 'bin', 'ara.js'),
  projectRoot: () => root,
}));

import { archiveState, installClassic, repairClassic, uninstallClassic } from '../src/installer/classic';
import { inspectBinary } from '../src/installer/binaryPatch';
import { findClassic, readState } from '../src/installer/targets';
import { setQuiet } from '../src/installer/ui';
import { readText } from '../src/installer/asarTools';

const CLOUD = 'https://daily-cloudcode-pa.googleapis.com';
const base = path.join(root, 'Local', 'Programs', 'antigravity');
const res = path.join(base, 'resources');
const opts = { port: 51234, launch: false, autoRepair: false, force: false, nodePath: process.execPath };

async function makeApp(version: string, dest: string) {
  const src = path.join(root, 'src-' + version);
  fs.mkdirSync(path.join(src, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(src, 'node_modules', 'native'), { recursive: true });
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name: 'antigravity', version, main: 'dist/main.js' }));
  fs.writeFileSync(path.join(src, 'dist', 'main.js'), '"use strict";\nconsole.log("app");\n');
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'languageServer.sample.js'), path.join(src, 'dist', 'languageServer.js'));
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'lsDefaults.sample.js'), path.join(src, 'dist', 'lsDefaults.js'));
  fs.writeFileSync(path.join(src, 'node_modules', 'native', 'addon.node'), 'binary');
  fs.rmSync(dest + '.unpacked', { recursive: true, force: true });
  await asar.createPackageWithOptions(src, dest, { unpack: '*.node' });
}

function writeLs() {
  fs.mkdirSync(path.join(res, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(res, 'bin', 'language_server.exe'), Buffer.concat([Buffer.alloc(300, 1), Buffer.from(CLOUD), Buffer.alloc(300, 2)]));
}

describe('installer (classic app)', () => {
  beforeAll(async () => {
    process.env.LOCALAPPDATA = path.join(root, 'Local');
    process.env.APPDATA = path.join(root, 'Roaming');
    delete process.env.AGY_INSTALL_DIR;
    setQuiet(true);
    fs.mkdirSync(res, { recursive: true });
    await makeApp('2.36.0', path.join(res, 'app.asar'));
    writeLs();
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('finds the install', () => {
    expect(findClassic()?.base).toBe(base);
    expect(archiveState(path.join(res, 'app.asar'))).toBe('pristine');
  });

  it('installs', async () => {
    await installClassic(findClassic()!, opts);
    const live = path.join(res, 'app.asar');
    expect(archiveState(live)).toBe('ara');
    expect(archiveState(live + '.ara-orig')).toBe('pristine');
    expect(readText(live, 'dist/main.js')).toContain('"port":51234');
    expect(fs.existsSync(live + '.unpacked/node_modules/native/addon.node')).toBe(true);
    expect(inspectBinary(fs.readFileSync(path.join(res, 'bin', 'language_server.exe')))).toMatchObject({ kind: 'patched', port: 51234 });
    expect(readState()).toMatchObject({ target: 'classic', port: 51234, antigravityVersion: '2.36.0' });
  });

  it('is idempotent', async () => {
    await installClassic(findClassic()!, opts);
    const main = readText(path.join(res, 'app.asar'), 'dist/main.js')!;
    expect(main.split('ARA-GATEWAY-BEGIN').length).toBe(2);
  });

  it('repairs after an Antigravity update', async () => {
    await makeApp('2.37.0', path.join(res, 'app.asar'));
    writeLs();
    expect(await repairClassic(findClassic()!, process.execPath)).toBe('repaired');
    expect(archiveState(path.join(res, 'app.asar'))).toBe('ara');
    expect(readText(path.join(res, 'app.asar.ara-orig'), 'package.json')).toContain('2.37.0');
    expect(await repairClassic(findClassic()!, process.execPath)).toBe('ok');
  });

  it('uninstalls back to the original files', async () => {
    await uninstallClassic(findClassic()!, { purge: true, launch: false });
    expect(archiveState(path.join(res, 'app.asar'))).toBe('pristine');
    expect(readText(path.join(res, 'app.asar'), 'package.json')).toContain('2.37.0');
    expect(inspectBinary(fs.readFileSync(path.join(res, 'bin', 'language_server.exe'))).kind).toBe('original');
    expect(fs.existsSync(path.join(res, 'app.asar.ara-orig'))).toBe(false);
    expect(readState()).toBeNull();
  });
});
