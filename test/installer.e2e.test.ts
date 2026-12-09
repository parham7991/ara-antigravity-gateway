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

const injected = vi.hoisted(() => ({ binaryWrite: false }));
vi.mock('../src/installer/binaryRecovery', async (original) => {
  const real = await original<typeof import('../src/installer/binaryRecovery')>();
  return { ...real, writeBinaryWithRecovery: (...args: Parameters<typeof real.writeBinaryWithRecovery>) => {
    if (injected.binaryWrite) throw new Error('synthetic binary failure');
    return real.writeBinaryWithRecovery(...args);
  } };
});

vi.mock('../src/installer/runtime', () => ({
  deployRuntime: () => path.join(root, 'runtime'),
  gatewayEntry: (r: string) => path.join(r || path.join(root, 'runtime'), 'bin', 'ara-gateway.js'),
  cliEntry: (r: string) => path.join(r || path.join(root, 'runtime'), 'bin', 'ara.js'),
  projectRoot: () => root,
}));

// These tests never stop real desktop processes, even on a Windows CI runner.
vi.mock('../src/installer/system', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/installer/system')>()),
  isWindows: false,
  isProcessRunning: () => false,
  waitUntilGone: async () => true,
}));

import { archiveState, installClassic, repairClassic, uninstallClassic } from '../src/installer/classic';
import { inspectBinary } from '../src/installer/binaryPatch';
import { findClassic, readState } from '../src/installer/targets';
import { setQuiet } from '../src/installer/ui';
import { readText } from '../src/installer/asarTools';
import { main as cliMain } from '../src/cli';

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

  it('does not call an unknown language-server binary a healthy repair', async () => {
    const target = findClassic()!; const before = fs.readFileSync(target.lsBinary);
    try {
      fs.writeFileSync(target.lsBinary, 'unknown synthetic binary');
      await expect(repairClassic(target, process.execPath)).rejects.toThrow('Cannot verify');
      expect(fs.readFileSync(target.lsBinary, 'utf8')).toBe('unknown synthetic binary');
    } finally { fs.writeFileSync(target.lsBinary, before); }
  });

  it('uninstalls back to the original files', async () => {
    await uninstallClassic(findClassic()!, { purge: true, launch: false });
    expect(archiveState(path.join(res, 'app.asar'))).toBe('pristine');
    expect(readText(path.join(res, 'app.asar'), 'package.json')).toContain('2.37.0');
    expect(inspectBinary(fs.readFileSync(path.join(res, 'bin', 'language_server.exe'))).kind).toBe('original');
    expect(fs.existsSync(path.join(res, 'app.asar.ara-orig'))).toBe(false);
    expect(readState()).toBeNull();
  });

  it('refuses purge when the clean archive backup is missing, retaining state and files', async () => {
    await installClassic(findClassic()!, opts);
    const target = findClassic()!;
    const backup = target.asar + '.ara-orig';
    const held = backup + '.held';
    fs.renameSync(backup, held);
    const runtime = path.join(root, 'Local', 'ARA', 'gateway');
    fs.mkdirSync(runtime, { recursive: true });
    fs.writeFileSync(path.join(runtime, 'sentinel'), 'preserve');
    await expect(uninstallClassic(target, { purge: true, launch: false })).rejects.toThrow('clean backup missing');
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await cliMain(['uninstall', '--purge', '--no-launch'])).toBe(2);
      expect(output.mock.calls.flat().join(' ')).not.toContain('Uninstall steps completed');
      expect(errors.mock.calls.flat().join(' ')).toContain('clean backup missing');
    } finally { output.mockRestore(); errors.mockRestore(); }
    expect(archiveState(target.asar)).toBe('ara');
    expect(readState()).not.toBeNull();
    expect(fs.existsSync(path.join(runtime, 'sentinel'))).toBe(true);
    expect(fs.existsSync(target.lsBinary + '.ara-orig')).toBe(true);
    fs.renameSync(held, backup);
    await uninstallClassic(target, { purge: false, launch: false });
    expect(archiveState(target.asar)).toBe('pristine');
  });

  it('rejects a mismatched-version backup and preserves install state', async () => {
    await installClassic(findClassic()!, opts);
    const target = findClassic()!;
    const backup = target.asar + '.ara-orig';
    await makeApp('9.99.0', backup);
    await expect(uninstallClassic(target, { purge: true, launch: false })).rejects.toThrow('does not match');
    expect(archiveState(target.asar)).toBe('ara');
    expect(readState()).not.toBeNull();
    expect(fs.existsSync(backup)).toBe(true);
    await makeApp('2.37.0', backup);
    await uninstallClassic(target, { purge: false, launch: false });
  });

  it('does not clear state or delete backups when the binary cannot be verified', async () => {
    await installClassic(findClassic()!, opts);
    const target = findClassic()!;
    const live = fs.readFileSync(target.lsBinary);
    fs.writeFileSync(target.lsBinary, 'unknown synthetic binary');
    await expect(uninstallClassic(target, { purge: true, launch: false })).rejects.toThrow('URL format is unknown');
    expect(archiveState(target.asar)).toBe('ara');
    expect(readState()).not.toBeNull();
    expect(fs.existsSync(target.asar + '.ara-orig')).toBe(true);
    fs.writeFileSync(target.lsBinary, live);
    await uninstallClassic(target, { purge: false, launch: false });
    expect(readState()).toBeNull();
  });

  it('blocks retry and auto-repair after partial archive publication until reviewed', async () => {
    const target = findClassic()!;
    injected.binaryWrite = true;
    try {
      await expect(installClassic(target, opts)).rejects.toThrow('synthetic binary failure');
      expect(fs.existsSync(target.asar + '.ara-operation')).toBe(true);
      expect(archiveState(target.asar)).toBe('ara');
      injected.binaryWrite = false;
      await expect(installClassic(target, opts)).rejects.toThrow('interrupted');
      await expect(uninstallClassic(target, { purge: false, launch: false })).rejects.toThrow('interrupted');
      await expect(repairClassic(target, process.execPath)).rejects.toThrow('interrupted');
      expect(fs.existsSync(target.asar + '.ara-operation')).toBe(true);
    } finally { injected.binaryWrite = false; }
  });

});
