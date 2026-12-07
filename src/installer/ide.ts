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

function setSetting(file: string, url: string | null): void {
  let obj: Record<string, unknown> = {};
  if (fs.existsSync(file)) {
    const raw = fs.readFileSync(file, 'utf-8');
    try {
      obj = parseJsonc(raw);
    } catch {
      throw new UserError(`settings.json is not valid JSON: ${file}`, 'Fix or delete that file, then try again.');
    }
    if (!fs.existsSync(file + '.ara-orig')) fs.writeFileSync(file + '.ara-orig', raw);
  } else {
    fs.mkdirSync(require('path').dirname(file), { recursive: true });
  }
  if (url === null) delete obj[KEY];
  else obj[KEY] = url;
  fs.writeFileSync(file, JSON.stringify(obj, null, 4) + '\n');
}

export async function installIde(t: IdeTarget, opt: { port: number; nodePath: string; launch: boolean }): Promise<void> {
  step(1, 4, 'Installing gateway runtime');
  const priorPort = readState()?.port;
  const available = await S.freePort(opt.port);
  if (!available.freed) throw new UserError(`Port ${opt.port} is unavailable: ${available.blocker || 'unknown blocker'}.`, 'Choose an unused port; unrelated processes were not terminated.');
  if (priorPort && priorPort !== opt.port) await S.shutdownIdentifiedGateway(priorPort);
  const rt = deployRuntime();
  ok(rt);

  step(2, 4, `Pointing the IDE at the gateway (${KEY})`);
  setSetting(t.settingsFile, `http://127.0.0.1:${opt.port}`);
  ok(t.settingsFile);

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
    S.killProcess(t.exeName);
    await S.sleep(1000);
    S.launchDetached(t.exe);
    ok('IDE restarted');
  } else ok('restart the IDE to apply');
}

export async function uninstallIde(t: IdeTarget): Promise<void> {
  const port = readState()?.port || 50999;
  step(1, 3, 'Stopping gateway');
  const stopRequested = await S.shutdownIdentifiedGateway(port);
  S.removeStartupEntry(TASK_RESIDENT);
  if (stopRequested) ok('gateway shutdown requested');
  else info('no responding ARA gateway was stopped');
  step(2, 3, `Removing ${KEY}`);
  const backup = t.settingsFile + '.ara-orig';
  if (fs.existsSync(backup)) {
    fs.copyFileSync(backup, t.settingsFile);
    fs.rmSync(backup, { force: true });
  } else if (fs.existsSync(t.settingsFile)) setSetting(t.settingsFile, null);
  ok('done');
  step(3, 3, 'Cleaning up');
  clearState();
  ok('restart the IDE to apply');
}
