import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { appVersion } from '../platform/version';
import * as A from './asarTools';
import { inspectBinary, patchBinary, unpatchBinary } from './binaryPatch';
import { NEW_SUFFIX, ORIG_SUFFIX, TASK_REPAIR } from './constants';
import { assertValidJs, buildLauncher, detectState, patchLanguageServer, patchLsDefaults, patchMain, PatchState } from './patches';
import { deployRuntime, gatewayEntry, cliEntry } from './runtime';
import * as S from './system';
import { withAsyncWriteLock } from '../platform/writeLock';
import { archivePairsEqual, refuseLegacyStages, stageArchiveCopy, swapArchivePair } from './archiveRecovery';
import { createBinaryBackupIfAbsent, writeBinaryWithRecovery } from './binaryRecovery';
import { assertNoClassicOperation, beginClassicOperation } from './operationMarker';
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

async function copyArchive(from: string, to: string): Promise<void> {
  const staged = stageArchiveCopy(from, to);
  await swapArchivePair(to, staged);
  try { fs.rmSync(path.dirname(staged), { recursive: true, force: true }); } catch { /* empty stage may remain */ }
}

/**
 * Make sure <app.asar>.ara-orig holds an unmodified archive that matches the
 * installed Antigravity version. After an Antigravity update the live archive
 * is pristine again and becomes the new reference.
 */
export async function ensurePristineBackup(t: ClassicTarget, force: boolean): Promise<{ version: string | null; refreshed: boolean }> {
  const live = archiveState(t.asar);
  const liveVersion = archiveVersion(t.asar);
  if (live === 'pristine') {
    const backup = origAsar(t);
    const same = fs.existsSync(backup) && archiveVersion(backup) === liveVersion && archiveState(backup) === 'pristine' &&
      archivePairsEqual(backup, t.asar);
    if (!same) await copyArchive(t.asar, backup);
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
    if (c !== origAsar(t)) await copyArchive(c, origAsar(t));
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
  // Keep an existing backup untouched, and patch the current binary rather
  // than replacing it with a possibly stale version from another app build.
  if (inspectBinary(live).kind === 'original') createBinaryBackupIfAbsent(t.lsBinary, origLs(t), live);
  return live;
}

function requireProcessesClosed(t: ClassicTarget): void {
  // Image names are only a conservative blocker, never proof of ownership.
  // Do not terminate either process; an unrelated application can use the same name.
  for (const image of [t.exeName, 'language_server.exe']) {
    if (S.isProcessRunning(image)) {
      throw new UserError(`A process named ${image} is running; installation or removal stopped.`,
        'Close the relevant Antigravity application and retry. If it belongs to another application, do not terminate unrelated work; investigate the conflict.');
    }
  }
}

async function stopEverything(t: ClassicTarget, port: number): Promise<void> {
  requireProcessesClosed(t);
  const port0 = await S.freePort(port);
  if (!port0.freed) {
    throw new UserError(`Port ${port} is unavailable: ${port0.blocker || 'unknown blocker'}.`, `Choose an unused port or stop the known gateway; unrelated processes were not terminated.`);
  }
}

export async function installClassic(t: ClassicTarget, opt: InstallOptions): Promise<void> {
  return withAsyncWriteLock(t.asar, () => installClassicLocked(t, opt));
}

async function installClassicLocked(t: ClassicTarget, opt: InstallOptions): Promise<void> {
  assertNoClassicOperation(t.asar);
  refuseLegacyStages(t.asar);
  requireProcessesClosed(t);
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

    step(2, total, 'Checking Antigravity is closed');
    await stopEverything(t, opt.port);
    ok('closed');

    // Covers backup refresh, archive publication and all subsequent steps.
    // Runtime deployment above has its own lock and recovery history.
    const completeOperation = beginClassicOperation(t.asar, 'install');
    step(3, total, 'Checking original files');
    const { version, refreshed } = await ensurePristineBackup(t, opt.force);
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
    refuseLegacyStages(t.asar);
    const fresh = t.asar + NEW_SUFFIX;
    await A.packLike(dir, fresh, A.listEntries(orig));
    if (archiveState(fresh) !== 'ara') throw new Error('Verification of the new archive failed.');
    await swapArchivePair(t.asar, fresh);
    ok('app.asar replaced (original kept as app.asar' + ORIG_SUFFIX + ')');

    step(6, total, 'Patching language server binary');
    const clean = ensureLsBackup(t);
    if (!clean) {
      warn('language_server.exe not found - skipped');
    } else {
      const r = patchBinary(clean, opt.port);
      if (r.state.kind === 'unknown') warn('Cloud Code URL not found in language_server.exe - skipped (flags still apply)');
      else {
        if (r.changed) writeBinaryWithRecovery(t.lsBinary, clean, r.buf);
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
    completeOperation();
    if (opt.launch && S.isWindows && fs.existsSync(t.exe)) {
      S.launchDetached(t.exe);
      ok('Antigravity started');
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

export async function uninstallClassic(t: ClassicTarget, opts: { purge: boolean; launch: boolean }): Promise<void> {
  return withAsyncWriteLock(t.asar, () => uninstallClassicLocked(t, opts));
}

async function uninstallClassicLocked(t: ClassicTarget, opts: { purge: boolean; launch: boolean }): Promise<void> {
  assertNoClassicOperation(t.asar);
  refuseLegacyStages(t.asar);
  requireProcessesClosed(t);
  const state = readState();
  const port = state?.port || 50999;
  step(1, 4, 'Checking Antigravity and stopping gateway');
  await stopEverything(t, port);
  ok('closed');

  step(2, 4, 'Checking app.asar and language server');
  const orig = origAsar(t);
  if (!archiveVersion(t.asar) || !A.readText(t.asar, 'dist/main.js')) {
    throw new UserError('Cannot verify app.asar: archive or version is unreadable.', 'Backups and install state were preserved.');
  }
  const liveState = archiveState(t.asar);
  let restoreArchive = false;
  if (liveState === 'pristine') {
    ok('no known patch markers found');
  } else if (liveState === 'ara' && fs.existsSync(orig) && archiveState(orig) === 'pristine') {
    const liveVersion = archiveVersion(t.asar); const backupVersion = archiveVersion(orig);
    if (!liveVersion || !backupVersion || liveVersion !== backupVersion) {
      throw new UserError('Cannot safely restore app.asar: backup version is missing or does not match.', 'Backups and install state were preserved. Reinstall Antigravity or investigate before retrying.');
    }
    restoreArchive = true;
  } else {
    throw new UserError('Cannot safely restore app.asar: clean backup missing or the live archive has a foreign modification.', 'Backups and install state were preserved. Reinstall Antigravity or investigate before retrying.');
  }
  // Validate the binary before publishing any archive change. Otherwise an
  // unsupported/missing binary would leave a partly uninstalled app.
  if (!fs.existsSync(t.lsBinary)) throw new UserError('Cannot verify language_server.exe: file is missing.', 'Backups and install state were preserved. Check the installation or reinstall Antigravity.');
  const live = fs.readFileSync(t.lsBinary); const lsState = inspectBinary(live);
  let restored: Buffer | null = null;
  if (lsState.kind === 'patched') {
    const result = unpatchBinary(live);
    if (!result.changed || inspectBinary(result.buf).kind !== 'original') throw new UserError('Cannot verify the language server URL restoration.', 'Backups and install state were preserved.');
    restored = result.buf;
  } else if (lsState.kind !== 'original') throw new UserError('Cannot verify language_server.exe: its URL format is unknown.', 'Backups and install state were preserved. Check the installation or reinstall Antigravity.');
  const completeOperation = beginClassicOperation(t.asar, 'uninstall');
  if (restoreArchive) {
    const tmp = stageArchiveCopy(orig, t.asar);
    await swapArchivePair(t.asar, tmp);
    try { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); } catch { /* empty stage may remain */ }
    if (archiveState(t.asar) !== 'pristine') throw new UserError('Could not verify the restored archive.', 'Backups and install state were preserved; inspect the files.');
    ok('restored from matching-version backup');
  }
  step(3, 4, 'Restoring language_server.exe');
  if (restored) {
    writeBinaryWithRecovery(t.lsBinary, live, restored);
    if (inspectBinary(fs.readFileSync(t.lsBinary)).kind !== 'original') throw new UserError('Could not verify the written language server URL.');
    ok('ARA URL restored; verify the application before relying on it');
  } else ok('known original URL found');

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
  completeOperation();
  if (opts.launch && S.isWindows && fs.existsSync(t.exe)) S.launchDetached(t.exe);
}

/** Re-apply after an Antigravity update. Quietly does nothing when not needed. */
export async function repairClassic(t: ClassicTarget, nodePath: string): Promise<'ok' | 'repaired' | 'skipped'> {
  assertNoClassicOperation(t.asar);
  const state = readState();
  if (!state || state.target !== 'classic') return 'skipped';
  const binary = inspectBinary(fs.existsSync(t.lsBinary) ? fs.readFileSync(t.lsBinary) : Buffer.alloc(0));
  if (binary.kind === 'unknown') throw new UserError('Cannot verify language_server.exe during repair.', 'Preserve the application and backups for review.');
  if (archiveState(t.asar) === 'ara' && binary.kind === 'patched' && binary.port === state.port) {
    return 'ok';
  }
  if (S.isProcessRunning(t.exeName)) {
    info('Antigravity is running - repair will run at next logon or via install.bat');
    return 'skipped';
  }
  await installClassic(t, { port: state.port, launch: false, autoRepair: state.autoRepair, force: false, nodePath });
  return 'repaired';
}
