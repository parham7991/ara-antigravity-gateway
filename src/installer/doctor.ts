import * as fs from 'fs';
import * as https from 'https';
import { dataFile } from '../platform/paths';
import { appVersion } from '../platform/version';
import { readText } from './asarTools';
import { inspectBinary } from './binaryPatch';
import { ORIG_SUFFIX, TASK_REPAIR, TASK_RESIDENT } from './constants';
import { archiveState } from './classic';
import { gatewayEntry } from './runtime';
import * as S from './system';
import { archiveVersion, findClassic, findIde, readState, runtimeDir } from './targets';
import { color } from './ui';

type Level = 'ok' | 'warn' | 'bad' | 'info';
interface Check {
  level: Level;
  label: string;
  detail: string;
  hint?: string;
}

/** Check the stable Node.js version against the minimum in package.json. */
export function nodeVersionCheck(version: string): Check {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match || match.slice(1).some((part) => !Number.isSafeInteger(Number(part)))) {
    return { level: 'warn', label: 'Node.js', detail: version, hint: 'Unrecognized or prerelease version; use stable Node.js 18.17 or newer.' };
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const supported = major > 18 || (major === 18 && minor >= 17);
  return { level: supported ? 'ok' : 'bad', label: 'Node.js', detail: version, hint: supported ? undefined : 'Install Node.js 18.17 or newer.' };
}

function reach(url: string, timeoutMs = 6000): Promise<string> {
  return new Promise((resolve) => {
    const req = https.request(url, { method: 'HEAD', timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(`HTTP ${res.statusCode}`);
    });
    req.on('timeout', () => {
      req.destroy();
      resolve('timeout');
    });
    req.on('error', (e) => resolve((e as NodeJS.ErrnoException).code || e.message));
    req.end();
  });
}

export async function runDoctor(opts: { json?: boolean } = {}): Promise<number> {
  const checks: Check[] = [];
  const add = (level: Level, label: string, detail: string, hint?: string) => checks.push({ level, label, detail, hint });

  checks.push(nodeVersionCheck(process.versions.node));
  add('info', 'ARA Gateway', `v${appVersion()}  runtime: ${runtimeDir()}`);

  const state = readState();
  const port = state?.port || 50999;
  add(state ? 'ok' : 'warn', 'Install state', state ? `${state.target}, port ${state.port}, ${state.installedAt}` : 'not installed', state ? undefined : 'Run install.bat');

  const classic = findClassic();
  const ide = findIde();
  if (!classic && !ide) add('bad', 'Antigravity', 'not found', 'Install Antigravity, or set AGY_INSTALL_DIR to its folder.');

  if (classic) {
    const v = archiveVersion(classic.asar);
    add('ok', 'Antigravity (app)', `${v || '?'} at ${classic.base}`);
    const st = archiveState(classic.asar);
    add(
      st === 'ara' ? 'ok' : state?.target === 'classic' ? 'bad' : 'info',
      'app.asar',
      st === 'ara' ? 'patched by ARA' : st === 'pristine' ? 'original (not patched)' : 'modified by another tool',
      st === 'ara' ? undefined : state?.target === 'classic' ? 'Antigravity was probably updated - run install.bat (or enable --auto-repair).' : undefined,
    );
    const orig = classic.asar + ORIG_SUFFIX;
    if (fs.existsSync(orig)) {
      const ov = archiveVersion(orig);
      add(ov === v ? 'ok' : 'warn', 'Original backup', `${ov} (${archiveState(orig)})`, ov === v ? undefined : 'Backup is from another version; install will refresh it when possible.');
    } else if (st === 'ara') add('bad', 'Original backup', 'missing', 'Uninstall may not be able to restore. Reinstalling Antigravity fixes this.');

    if (st === 'ara') {
      const main = readText(classic.asar, 'dist/main.js') || '';
      const m = /"entry":"((?:[^"\\]|\\.)*)"/.exec(main);
      const entry = m ? JSON.parse(`"${m[1]}"`) : null;
      add(entry && fs.existsSync(entry) ? 'ok' : 'bad', 'Gateway entry', entry || 'unknown', entry && fs.existsSync(entry) ? undefined : 'Runtime files are missing - run install.bat');
    }
    if (fs.existsSync(classic.lsBinary)) {
      const b = inspectBinary(fs.readFileSync(classic.lsBinary));
      add(
        b.kind === 'patched' && b.port === port ? 'ok' : b.kind === 'patched' ? 'warn' : state?.target === 'classic' ? 'warn' : 'info',
        'language_server.exe',
        b.kind === 'patched' ? `patched -> port ${b.port}` : b.kind,
      );
    }
    add(S.startupEntryExists(TASK_REPAIR) ? 'ok' : 'info', 'Auto-repair', S.startupEntryExists(TASK_REPAIR) ? 'on' : 'off');
  }

  if (ide) {
    let url = '(not set)';
    try {
      const raw = fs.readFileSync(ide.settingsFile, 'utf-8');
      const mm = /"jetski\.cloudCodeUrl"\s*:\s*"([^"]*)"/.exec(raw);
      if (mm) url = mm[1];
    } catch {
      /* none */
    }
    add('ok', 'Antigravity IDE', ide.base);
    add(url.includes(`:${port}`) ? 'ok' : 'info', 'jetski.cloudCodeUrl', url);
    add(S.startupEntryExists(TASK_RESIDENT) ? 'ok' : 'info', 'Gateway at logon', S.startupEntryExists(TASK_RESIDENT) ? 'on' : 'off');
  }

  add(fs.existsSync(gatewayEntry()) ? 'ok' : state ? 'bad' : 'info', 'Runtime files', gatewayEntry());

  const h = await S.getHealth(port);
  if (h && h.service === 'ara-gateway') add('ok', 'Gateway', `running v${h.version} (pid ${h.pid}) on http://127.0.0.1:${port}`);
  else if (h) add('bad', 'Gateway', `port ${port} is used by another program`, 'Free the port or reinstall with --port <n>.');
  else add(state?.target === 'classic' ? 'info' : 'warn', 'Gateway', 'not running', state?.target === 'classic' ? 'It starts together with Antigravity.' : 'Run "ara start".');

  try {
    const models = JSON.parse(fs.readFileSync(dataFile('custom_models.json'), 'utf-8')).models || [];
    add(models.length ? 'ok' : 'warn', 'Models', `${models.length} configured`, models.length ? undefined : `Add models at http://127.0.0.1:${port}/dashboard`);
  } catch {
    add('warn', 'Models', 'none yet', `Add models at http://127.0.0.1:${port}/dashboard`);
  }

  const google = await reach('https://daily-cloudcode-pa.googleapis.com/');
  add(/^HTTP/.test(google) ? 'ok' : 'warn', 'Google Cloud Code', google, /^HTTP/.test(google) ? undefined : 'Antigravity sign-in and Gemini models need this host. Check VPN/proxy.');

  if (opts.json) {
    console.log(JSON.stringify(checks, null, 2));
  } else {
    const icon: Record<Level, string> = { ok: color.green('✓'), warn: color.yellow('!'), bad: color.red('✗'), info: color.dim('·') };
    console.log(color.bold('\nARA Gateway - doctor\n'));
    for (const c of checks) {
      console.log(` ${icon[c.level]} ${c.label.padEnd(20)} ${c.detail}`);
      if (c.hint) console.log(`   ${' '.repeat(20)} ${color.dim('→ ' + c.hint)}`);
    }
    console.log('');
  }
  return checks.some((c) => c.level === 'bad') ? 1 : 0;
}
