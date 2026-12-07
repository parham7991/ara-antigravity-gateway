import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { appVersion } from '../platform/version';
import * as A from './asarTools';
import { inspectBinary, patchBinary, unpatchBinary } from './binaryPatch';
import { NEW_SUFFIX, ORIG_SUFFIX, PREV_SUFFIX, TASK_REPAIR } from './constants';
import { assertValidJs, buildLauncher, detectState, patchLanguageServer, patchLsDefaults, patchMain, PatchState } from './patches';
import { deployRuntime, gatewayEntry, cliEntry } from './runtime';
import * as S from './system';
import { archiveVersion, ClassicTarget, readState, writeState, clearState, runtimeDir } from './targets';
import { info, ok, step, warn, UserError } from './ui';

export interface InstallOptions {
  port: number;
  launch: boolean;
  autoRepair: boolean;
  force: boolean;
  nodePath: string;
}

export function archiveState(archive: string): PatchState {
  const main = A.readText(archive, 'dist/main.js') || '';
  const ls = A.readText(archive, 'dist/languageServer.js') || '';
  const defaults = A.readText(archive, 'dist/lsDefaults.js') || '';
  const state = detectState(main, ls + defaults);
  if (state === 'pristine' && A.hasFile(archive, 'dist/proxy.js')) return 'foreign'; // old full-dist mods
  return state;
}

const origAsar = (t: ClassicTarget) => t.asar + ORIG_SUFFIX;
const origLs = (t: ClassicTarget) => t.lsBinary + ORIG_SUFFIX;

function copyArchive(from: string, to: string): void {
  fs.copyFileSync(from, to);
  const fromUnp = from + '.unpacked';
  const toUnp = to + '.unpacked';
  fs.rmSync(toUnp, { recursive: true, force: true });
  if (fs.existsSync(fromUnp)) fs.cpSync(fromUnp, toUnp, { recursive: true });
  A.uncache(to);
}

/**
 * Make sure <app.asar>.ara-orig holds an unmodified archive that matches the
 * installed Antigravity version. After an Antigravity update the live archive
 * is pristine again and becomes the new reference.
 */
export function ensurePristineBackup(t: ClassicTarget, force: boolean): { version: string | null; refreshed: boolean } {
  const live = archiveState(t.asar);
  const liveVersion = archiveVersion(t.asar);
  if (live === 'pristine') {
    const backup = origAsar(t);
    const same = fs.existsSync(backup) && archiveVersion(backup) === liveVersion && archiveState(backup) === 'pristine' &&
      fs.statSync(backup).size === fs.statSync(t.asar).size;
    if (!same) copyArchive(t.asar, backup);
    return { version: liveVersion, refreshed: !same };
  }

  // Live archive is modified: find a clean copy.
  const candidates = [origAsar(t), t.asar + '.backup']; // .backup = left by older community installers
  for (const c of candidates) {
    if (!fs.existsSync(c)) continue;
    if (archiveState(c) !== 'pristine') continue;
    const v = archiveVersion(c);
    if (v !== liveVersion && !force) {
      throw new UserError(
        `The clean backup is Antigravity ${v}, but the installed app reports ${liveVersion}.`,
        'Reinstall or update Antigravity so the files are original again, then run install. (--force skips this check.)',
      );
    }
    if (c !== origAsar(t)) copyArchive(c, origAsar(t));
    return { version: v, refreshed: false };
  }
  throw new UserError(
    'No unmodified copy of app.asar was found (the app was patched by another tool).',
    'Reinstall Antigravity from antigravity.google (your settings are kept), then run install again.',
  );
}

function ensureLsBackup(t: ClassicTarget): Buffer | null {
  if (!fs.existsSync(t.lsBinary)) return null;
  const live = fs.readFileSync(t.lsBinary);
  const st = inspectBinary(live);
  if (st.kind === 'original') {
    const b = origLs(t);
    if (!fs.existsSync(b) || fs.statSync(b).size !== live.length) fs.writeFileSync(b, live);
    return live;
  }
  for (const c of [origLs(t), t.lsBinary + '.bak']) {
    if (fs.existsSync(c)) {
      const buf = fs.readFileSync(c);
      if (inspectBinary(buf).kind === 'original') {
        if (c !== origLs(t)) fs.writeFileSync(origLs(t), buf);
        return buf;
      }
    }
  }
  return live; // patched with no clean copy: still patchable (re-port)
}

async function stopEverything(t: ClassicTarget, port: number): Promise<void> {
  const port0 = await S.freePort(port);
  if (!port0.freed) {
    throw new UserError(`Port ${port} is unavailable: ${port0.blocker || 'unknown blocker'}.`, `Choose an unused port or stop the known gateway; unrelated processes were not terminated.`);
  }
  S.killProcess(t.exeName);
  S.killProcess('language_server.exe');
  if (!(await S.waitUntilGone([t.exeName, 'language_server.exe']))) {
    throw new UserError('Antigravity is still running.', 'Close it (also from the system tray) and try again.');
  }
  if (S.isWindows) await S.sleep(800);
}

async function swapArchive(t: ClassicTarget, fresh: string): Promise<void> {
  const prev = t.asar + PREV_SUFFIX;
  fs.rmSync(prev, { force: true });
  fs.rmSync(prev + '.unpacked', { recursive: true, force: true });
  A.uncache(t.asar);
  await S.renameRetry(t.asar, prev);
  const hadUnpacked = fs.existsSync(t.asar + '.unpacked');
  try {
    if (hadUnpacked) await S.renameRetry(t.asar + '.unpacked', prev + '.unpacked');
    await S.renameRetry(fresh, t.asar);
    if (fs.existsSync(fresh + '.unpacked')) await S.renameRetry(fresh + '.unpacked', t.asar + '.unpacked');
  } catch (e) {
    // roll back
    if (!fs.existsSync(t.asar)) fs.renameSync(prev, t.asar);
    if (hadUnpacked && !fs.existsSync(t.asar + '.unpacked') && fs.existsSync(prev + '.unpacked')) {
      fs.renameSync(prev + '.unpacked', t.asar + '.unpacked');
    }
    throw e;
  }
  fs.rmSync(prev, { force: true });
  fs.rmSync(prev + '.unpacked', { recursive: true, force: true });
}

export async function installClassic(t: ClassicTarget, opt: InstallOptions): Promise<void> {
  const total = 7;
  const url = `http://localhost:${opt.port}`;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-install-'));
  try {
    step(1, total, 'Installing gateway runtime');
    const prevState = readState();
    const available = await S.freePort(opt.port);
    if (!available.freed) throw new UserError(`Port ${opt.port} is unavailable: ${available.blocker || 'unknown blocker'}.`, 'Choose an unused port; unrelated processes were not terminated.');
    if (prevState && prevState.port !== opt.port) await S.shutdownIdentifiedGateway(prevState.port);
    const rt = deployRuntime();
    ok(rt);

    step(2, total, 'Closing Antigravity');
    await stopEverything(t, opt.port);
    ok('closed');

    step(3, total, 'Checking original files');
    const { version, refreshed } = ensurePristineBackup(t, opt.force);
    ok(`Antigravity ${version || '(unknown version)'}${refreshed ? ' - backup refreshed' : ''}`);

    step(4, total, 'Patching app');
    const orig = origAsar(t);
    const dir = path.join(work, 'app');
    A.extractAll(orig, dir);
    const distDir = path.join(dir, 'dist');
    const lsFile = path.join(distDir, 'languageServer.js');
    const defFile = path.join(distDir, 'lsDefaults.js');
    const mainFile = path.join(distDir, 'main.js');
    if (!fs.existsSync(mainFile)) throw new UserError('dist/main.js not found in app.asar - unsupported Antigravity build.');

    let lsPatched = fs.existsSync(lsFile) ? patchLanguageServer(fs.readFileSync(lsFile, 'utf-8'), url) : null;
    if (lsPatched) {
      assertValidJs(lsPatched, 'languageServer.js');
      fs.writeFileSync(lsFile, lsPatched);
      ok('language server endpoints -> gateway');
    } else {
      const defPatched = fs.existsSync(defFile) ? patchLsDefaults(fs.readFileSync(defFile, 'utf-8'), url) : null;
      if (!defPatched) {
        throw new UserError(
          'Could not find where Antigravity configures its language server.',
          'This Antigravity version is not supported yet. Run "ara doctor" and open an issue with the output.',
        );
      }
      assertValidJs(defPatched, 'lsDefaults.js');
      fs.writeFileSync(defFile, defPatched);
      lsPatched = defPatched;
      ok('language server defaults -> gateway (fallback mode)');
    }

    const launcher = buildLauncher({ nodePath: opt.nodePath, entry: gatewayEntry(rt), port: opt.port, version: appVersion() });
    const mainPatched = patchMain(fs.readFileSync(mainFile, 'utf-8'), launcher);
    assertValidJs(mainPatched, 'main.js');
    fs.writeFileSync(mainFile, mainPatched);
    ok('gateway auto-start added');

    step(5, total, 'Packing app.asar');
    const fresh = t.asar + NEW_SUFFIX;
    await A.packLike(dir, fresh, A.listEntries(orig));
    if (archiveState(fresh) !== 'ara') throw new Error('Verification of the new archive failed.');
    await swapArchive(t, fresh);
    ok('app.asar replaced (original kept as app.asar' + ORIG_SUFFIX + ')');

    step(6, total, 'Patching language server binary');
    const clean = ensureLsBackup(t);
    if (!clean) {
      warn('language_server.exe not found - skipped');
    } else {
      const r = patchBinary(clean, opt.port);
      if (r.state.kind === 'unknown') warn('Cloud Code URL not found in language_server.exe - skipped (flags still apply)');
      else {
        fs.writeFileSync(t.lsBinary, r.buf);
        ok(`language_server.exe -> 127.0.0.1:${opt.port}`);
      }
    }

    step(7, total, 'Finishing');
    if (opt.autoRepair) {
      S.createStartupEntry(TASK_REPAIR, opt.nodePath, [cliEntry(rt), 'repair', '--quiet']);
      ok('auto-repair after Antigravity updates: on');
    } else {
      S.removeStartupEntry(TASK_REPAIR);
    }
    writeState({
      version: appVersion(),
      target: 'classic',
      base: t.base,
      port: opt.port,
      antigravityVersion: version,
      installedAt: new Date().toISOString(),
      autoRepair: opt.autoRepair,
      nodePath: opt.nodePath,
    });
    if (opt.launch && S.isWindows && fs.existsSync(t.exe)) {
      S.launchDetached(t.exe);
      ok('Antigravity started');
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

export async function uninstallClassic(t: ClassicTarget, opts: { purge: boolean; launch: boolean }): Promise<void> {
  const state = readState();
  const port = state?.port || 50999;
  step(1, 4, 'Closing Antigravity and gateway');
  await stopEverything(t, port);
  ok('closed');

  step(2, 4, 'Restoring app.asar');
  const orig = origAsar(t);
  if (!archiveVersion(t.asar) || !A.readText(t.asar, 'dist/main.js')) {
    throw new UserError('Cannot verify app.asar: archive or version is unreadable.', 'Backups and install state were preserved.');
  }
  const liveState = archiveState(t.asar);
  if (liveState === 'pristine') {
    ok('no known patch markers found');
  } else if (liveState === 'ara' && fs.existsSync(orig) && archiveState(orig) === 'pristine') {
    const liveVersion = archiveVersion(t.asar);
    const backupVersion = archiveVersion(orig);
    if (!liveVersion || !backupVersion || liveVersion !== backupVersion) {
      throw new UserError('Cannot safely restore app.asar: backup version is missing or does not match.', 'Backups and install state were preserved. Reinstall Antigravity or investigate before retrying.');
    }
    const tmp = t.asar + NEW_SUFFIX;
    copyArchive(orig, tmp);
    await swapArchive(t, tmp);
    if (archiveState(t.asar) !== 'pristine') throw new UserError('Could not verify the restored archive.', 'Backups and install state were preserved; inspect the files.');
    ok('restored from matching-version backup');
  } else {
    throw new UserError('Cannot safely restore app.asar: clean backup missing or the live archive has a foreign modification.', 'Backups and install state were preserved. Reinstall Antigravity or investigate before retrying.');
  }

  step(3, 4, 'Restoring language_server.exe');
  if (!fs.existsSync(t.lsBinary)) {
    throw new UserError('Cannot verify language_server.exe: file is missing.', 'Backups and install state were preserved. Check the installation or reinstall Antigravity.');
  }
  const live = fs.readFileSync(t.lsBinary);
  const lsState = inspectBinary(live);
  if (lsState.kind === 'patched') {
    // Undo only ARA's known URL bytes in the live binary. An old backup may be
    // from another Antigravity build, so never blindly replace the entire file.
    const restored = unpatchBinary(live);
    if (!restored.changed || inspectBinary(restored.buf).kind !== 'original') {
      throw new UserError('Cannot verify the language server URL restoration.', 'Backups and install state were preserved.');
    }
    fs.writeFileSync(t.lsBinary, restored.buf);
    if (inspectBinary(fs.readFileSync(t.lsBinary)).kind !== 'original') throw new UserError('Could not verify the written language server URL.');
    ok('ARA URL restored; verify the application before relying on it');
  } else if (lsState.kind === 'original') ok('known original URL found');
  else throw new UserError('Cannot verify language_server.exe: its URL format is unknown.', 'Backups and install state were preserved. Check the installation or reinstall Antigravity.');

  step(4, 4, 'Cleaning up');
  S.removeStartupEntry(TASK_REPAIR);
  clearState();
  if (opts.purge) {
    fs.rmSync(orig, { force: true });
    fs.rmSync(orig + '.unpacked', { recursive: true, force: true });
    fs.rmSync(origLs(t), { force: true });
    fs.rmSync(runtimeDir(), { recursive: true, force: true });
    ok('backups and runtime removed (your models in ~/.ara are kept)');
  }
  if (opts.launch && S.isWindows && fs.existsSync(t.exe)) S.launchDetached(t.exe);
}

/** Re-apply after an Antigravity update. Quietly does nothing when not needed. */
export async function repairClassic(t: ClassicTarget, nodePath: string): Promise<'ok' | 'repaired' | 'skipped'> {
  const state = readState();
  if (!state || state.target !== 'classic') return 'skipped';
  if (archiveState(t.asar) === 'ara' && inspectBinary(fs.existsSync(t.lsBinary) ? fs.readFileSync(t.lsBinary) : Buffer.alloc(0)).kind !== 'original') {
    return 'ok';
  }
  if (S.isProcessRunning(t.exeName)) {
    info('Antigravity is running - repair will run at next logon or via install.bat');
    return 'skipped';
  }
  await installClassic(t, { port: state.port, launch: false, autoRepair: state.autoRepair, force: false, nodePath });
  return 'repaired';
}
