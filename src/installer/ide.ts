import * as fs from 'fs';
import { appVersion } from '../platform/version';
import { TASK_RESIDENT } from './constants';
import { deployRuntime, gatewayEntry } from './runtime';
import * as S from './system';
import { IdeTarget, readState, writeState, clearState } from './targets';
import { info, ok, step, warn, UserError } from './ui';

const KEY = 'jetski.cloudCodeUrl';

/** Parse VS Code style settings (JSON with comments / trailing commas). */
export function parseJsonc(text: string): Record<string, unknown> {
  let out = '';
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inStr) {
      out += ch;
      if (ch === '\\') {
        out += next ?? '';
        i++;
      } else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
    } else if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i++;
    } else out += ch;
  }
  out = out.replace(/,(\s*[}\]])/g, '$1');
  return out.trim() ? JSON.parse(out) : {};
}

/** The installer never rewrites a user's entire JSONC settings file. */
function requireIdeEndpoint(file: string, port: number): void {
  let settings: Record<string, unknown>;
  try {
    settings = parseJsonc(fs.readFileSync(file, 'utf8'));
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('invalid object');
  } catch {
    throw new UserError('IDE settings are missing or unreadable; installation stopped.',
      'Close the IDE and privately back up settings.json. Review or create it manually, then set only jetski.cloudCodeUrl and retry.');
  }
  if (settings[KEY] !== `http://127.0.0.1:${port}`) {
    throw new UserError('Set the IDE gateway endpoint manually before installation.',
      `Close the IDE, privately back up settings.json, and set only ${KEY} to http://127.0.0.1:${port}. Keep all other settings and retry.`);
  }
}

export async function installIde(t: IdeTarget, opt: { port: number; nodePath: string; launch: boolean }): Promise<void> {
  requireIdeEndpoint(t.settingsFile, opt.port);
  const ideAlreadyRunning = opt.launch && S.isWindows && fs.existsSync(t.exe) ? S.isProcessRunning(t.exeName) : false;
  step(1, 4, 'Installing gateway runtime');
  const priorPort = readState()?.port;
  const available = await S.freePort(opt.port);
  if (!available.freed) throw new UserError(`Port ${opt.port} is unavailable: ${available.blocker || 'unknown blocker'}.`, 'Choose an unused port; unrelated processes were not terminated.');
  if (priorPort && priorPort !== opt.port) await S.shutdownIdentifiedGateway(priorPort);
  const rt = deployRuntime();
  ok(rt);

  step(2, 4, `IDE endpoint was configured manually (${KEY})`);
  ok('settings file left unchanged');

  step(3, 4, 'Starting gateway at logon');
  S.createStartupEntry(TASK_RESIDENT, opt.nodePath, [gatewayEntry(rt)], { ARA_RESIDENT: '1', ARA_PORT: String(opt.port) });
  S.runStartupEntry(TASK_RESIDENT);
  await S.sleep(1500);
  const h = await S.getHealth(opt.port);
  if (h && h.service === 'ara-gateway') ok(`gateway running (v${h.version})`);
  else warn('gateway did not answer yet - check "ara doctor" in a few seconds');

  step(4, 4, 'Finishing');
  writeState({
    version: appVersion(),
    target: 'ide',
    base: t.base,
    port: opt.port,
    antigravityVersion: null,
    installedAt: new Date().toISOString(),
    autoRepair: false,
    nodePath: opt.nodePath,
  });
  if (opt.launch && S.isWindows && fs.existsSync(t.exe)) {
    if (ideAlreadyRunning) warn('IDE is already running; close and restart it manually to apply settings. No process was terminated.');
    else {
      S.launchDetached(t.exe);
      ok('IDE start requested');
    }
  } else ok('restart the IDE to apply');
}

export async function uninstallIde(t: IdeTarget): Promise<void> {
  const port = readState()?.port || 50999;
  // Never replace live settings with a stale full-file backup. Ask for a
  // manual, narrowly scoped edit before stopping a still-referenced gateway.
  let raw: string | null;
  try { raw = fs.readFileSync(t.settingsFile, 'utf8'); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new UserError('Cannot read IDE settings; uninstall stopped.', 'Retain the live settings and .ara-orig backup and inspect them before retrying.');
    raw = null;
  }
  if (raw !== null) {
    let settings: Record<string, unknown>;
    try {
      settings = parseJsonc(raw);
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('not an object');
    } catch {
      throw new UserError('IDE settings cannot be read safely; uninstall stopped.', 'Retain settings and .ara-orig; correct or restore them manually before retrying.');
    }
    const value = settings[KEY];
    if (value !== undefined && typeof value !== 'string') throw new UserError('IDE settings contain an unsupported gateway endpoint; uninstall stopped.', 'Inspect the current setting and .ara-orig before retrying.');
    let pointsHere = false;
    if (typeof value === 'string') {
      try {
        const u = new URL(value);
        pointsHere = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname.toLowerCase()) && Number(u.port) === port;
      } catch { /* an unrelated or malformed endpoint is not rewritten */ }
    }
    if (pointsHere) {
      throw new UserError('IDE settings still point to this gateway; restore that setting manually before uninstall.',
        'Close the IDE, copy both settings.json and .ara-orig somewhere private, compare them, then restore only jetski.cloudCodeUrl (or remove it if it was absent). Retry uninstall; backups are retained.');
    }
  }

  step(1, 2, 'Stopping gateway');
  const stopRequested = await S.shutdownIdentifiedGateway(port);
  S.removeStartupEntry(TASK_RESIDENT);
  if (stopRequested) ok('gateway shutdown requested');
  else info('no responding ARA gateway was stopped');
  step(2, 2, 'Cleaning up');
  clearState();
  info('IDE settings and any .ara-orig backup were not changed.');
  ok('restart the IDE to apply');
}
