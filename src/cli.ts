import * as fs from 'fs';
import * as path from 'path';
import { dataFile, logDir } from './platform/paths';
import { appVersion } from './platform/version';
import { installClassic, repairClassic, uninstallClassic } from './installer/classic';
import { DEFAULT_PORT } from './installer/constants';
import { runDoctor } from './installer/doctor';
import { installIde, uninstallIde } from './installer/ide';
import { gatewayEntry, projectRoot } from './installer/runtime';
import * as S from './installer/system';
import { findClassic, findIde, readState } from './installer/targets';
import { banner, color, fail, setQuiet, UserError } from './installer/ui';

const HELP = `
${color.bold('ARA Gateway')} v${appVersion()} - bring your own models to Google Antigravity

Usage: ara <command> [options]

Commands
  install            Patch Antigravity and install the gateway
      --port <n>         gateway port (default ${DEFAULT_PORT})
      --target <t>       classic | ide   (auto-detected)
      --auto-repair      re-apply automatically after Antigravity updates
      --no-launch        do not start Antigravity afterwards
      --force            skip the backup version check
  uninstall          Restore original Antigravity files
      --purge            also delete backups and runtime files
  repair             Re-apply the patch if an update removed it  (--quiet)
  doctor             Diagnose the installation                      (--json)
  start              Run the gateway in the foreground
      --no-google-fallback   experimental: reject unmatched Google proxy routes
      --enterprise-gateway   experimental: Antigravity Enterprise Gateway mode
                             (implies --no-google-fallback; requires the
                             unified key as Authorization: Bearer)
  enterprise-config  Write admin_settings.json + gateway.env for this gateway
      --out <dir>        output directory (default ./ara-enterprise-gateway)
      --models <a,b>     model ids to list (default: configured models)
  keyring status     Show how keys are stored (formats only, no secrets)
  keyring protect    Stop the gateway first. Re-encrypt legacy Base64 credentials,
                     wrap a plaintext keyring with DPAPI (Windows) and encrypt
                     the Unified API key at rest      (--no-backup)
  stop               Stop a running gateway
  status             Show gateway status
  dashboard          Open the model dashboard in the browser
  logs               Print the last lines of the gateway log      (-n <lines>)
  version            Print the version
`;

interface Args {
  cmd: string;
  flags: Record<string, string | boolean>;
}

export function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | boolean> = {};
  let cmd = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=', 2);
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith('-') && ['port', 'target', 'n', 'out', 'models'].includes(k)) flags[k] = argv[++i];
      else flags[k] = true;
    } else if (a === '-n' && argv[i + 1]) flags.n = argv[++i];
    else if (a === '-h') flags.help = true;
    else if (!cmd) cmd = a;
  }
  return { cmd: cmd || (flags.help ? 'help' : 'help'), flags };
}

function portOf(flags: Args['flags']): number {
  const p = flags.port !== undefined ? Number(flags.port) : readState()?.port || DEFAULT_PORT;
  if (!Number.isInteger(p) || p < 10 || p > 65535) throw new UserError(`Invalid port: ${flags.port}`);
  return p;
}

function nodePath(): string {
  return process.execPath;
}

async function cmdInstall(flags: Args['flags']): Promise<void> {
  const port = portOf(flags);
  const want = typeof flags.target === 'string' ? flags.target : undefined;
  const classic = want !== 'ide' ? findClassic() : null;
  const ide = want !== 'classic' ? findIde() : null;
  if (!classic && !ide) {
    throw new UserError('Antigravity was not found.', 'Install it from antigravity.google, or set AGY_INSTALL_DIR to the install folder.');
  }
  if (classic) {
    banner(`ARA Gateway v${appVersion()}  ·  install (Antigravity app)`);
    await installClassic(classic, {
      port,
      launch: !flags['no-launch'],
      autoRepair: !!flags['auto-repair'],
      force: !!flags.force,
      nodePath: nodePath(),
    });
  } else if (ide) {
    banner(`ARA Gateway v${appVersion()}  ·  install (Antigravity IDE, beta)`);
    await installIde(ide, { port, nodePath: nodePath(), launch: !flags['no-launch'] });
  }
  console.log('');
  console.log(color.green('  Done.') + ` Manage models at ${color.bold(`http://127.0.0.1:${port}/dashboard`)}`);
  console.log(color.dim('  Problems? Run doctor.bat (or "ara doctor").'));
  console.log('');
}

async function cmdUninstall(flags: Args['flags']): Promise<void> {
  const state = readState();
  const classic = findClassic();
  const ide = findIde();
  if (state?.target === 'ide' && ide) {
    banner('ARA Gateway  ·  uninstall (Antigravity IDE)');
    await uninstallIde(ide);
  } else if (classic) {
    banner('ARA Gateway  ·  uninstall (Antigravity app)');
    await uninstallClassic(classic, { purge: !!flags.purge, launch: !flags['no-launch'] });
  } else {
    throw new UserError('Antigravity was not found - nothing to restore.');
  }
  console.log(color.green('\n  Uninstall steps completed. Review the output and verify Antigravity before use.\n'));
}

async function cmdRepair(flags: Args['flags']): Promise<void> {
  if (flags.quiet) setQuiet(true);
  const classic = findClassic();
  if (!classic) return;
  const r = await repairClassic(classic, nodePath());
  if (!flags.quiet) console.log(r === 'repaired' ? 'Re-applied after an Antigravity update.' : r === 'ok' ? 'Everything is in place.' : 'Nothing to do.');
}

async function cmdStart(flags: Args['flags']): Promise<void> {
  if (flags['no-google-fallback'] || flags['enterprise-gateway']) process.env.ARA_EXPERIMENTAL_NO_GOOGLE_FALLBACK = '1';
  if (flags['enterprise-gateway']) process.env.ARA_ENTERPRISE_GATEWAY = '1';
  process.env.ARA_PORT = String(portOf(flags));
  if (!process.env.ARA_PARENT_PID) process.env.ARA_RESIDENT = '1';
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  await require('./gateway/launcher').main();
}

async function cmdStatus(flags: Args['flags']): Promise<void> {
  const port = portOf(flags);
  const h = await S.getHealth(port);
  if (h && h.service === 'ara-gateway') console.log(`${color.green('●')} running  v${h.version}  pid ${h.pid}  http://127.0.0.1:${port}/dashboard`);
  else if (h) console.log(`${color.red('●')} port ${port} is used by another program`);
  else console.log(`${color.dim('●')} not running (port ${port})`);
}

function cmdLogs(flags: Args['flags']): void {
  const n = Number(flags.n) || 80;
  const file = path.join(logDir(), 'gateway.log');
  if (!fs.existsSync(file)) {
    console.log(`No log yet (${file})`);
    return;
  }
  const lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/);
  console.log(lines.slice(-n - 1).join('\n'));
}

export async function main(argv: string[]): Promise<number> {
  const { cmd, flags } = parseArgs(argv);
  try {
    // Windows desktop integration is not a portable install path. Reject
    // before target discovery or mutation; a Windows-shaped path on macOS or
    // Linux must not make the patcher eligible to run.
    if (!S.isWindows && ['install', 'uninstall', 'repair'].includes(cmd)) {
      throw new UserError('The Antigravity installer, uninstall and repair support Windows only.', 'The standalone gateway can still run with "ara start"; it does not integrate the desktop app.');
    }
    switch (cmd) {
      case 'install':
        await cmdInstall(flags);
        break;
      case 'uninstall':
        await cmdUninstall(flags);
        break;
      case 'repair':
        await cmdRepair(flags);
        break;
      case 'doctor':
        return await runDoctor({ json: !!flags.json });
      case 'start':
        await cmdStart(flags);
        return -1; // keep running
      case 'stop': {
        const okStop = await S.shutdownIdentifiedGateway(portOf(flags));
        console.log(okStop ? 'Gateway shutdown requested.' : 'No responding ARA gateway was stopped.');
        break;
      }
      case 'status':
        await cmdStatus(flags);
        break;
      case 'dashboard':
      case 'open':
        S.openUrl(`http://127.0.0.1:${portOf(flags)}/dashboard`);
        break;
      case 'logs':
        cmdLogs(flags);
        break;
      case 'enterprise-config': {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { writeEnterpriseConfig } = require('./gateway/enterpriseConfig') as typeof import('./gateway/enterpriseConfig');
        const out = typeof flags.out === 'string' ? flags.out : path.resolve('ara-enterprise-gateway');
        const models = typeof flags.models === 'string' ? flags.models.split(',').map((m) => m.trim()).filter(Boolean) : undefined;
        const r = writeEnterpriseConfig({ outDir: out, port: portOf(flags), models });
        console.log(`Wrote ${r.files.join(', ')} (${r.models.length} model(s)).`);
        console.log('gateway.env contains your local unified key: keep it private (owner-only permissions where supported).');
        console.log('Start the gateway with: ara start --enterprise-gateway');
        break;
      }
      case 'keyring': {
        const sub = argv.filter((a) => !a.startsWith('-'))[1] || 'status';
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const km = require('./platform/keyMigration') as typeof import('./platform/keyMigration');
        if (sub === 'status') {
          const st = km.keyStatus();
          console.log(`Keyring:          ${st.keyring}${st.keyring === 'plain' && S.isWindows ? '  (run "ara keyring protect")' : ''}`);
          console.log(`Unified API key:  ${st.unifiedKey}`);
          console.log(`Legacy Base64 model credentials: ${st.legacyFallbackModels}`);
          console.log(`Unencrypted model credentials:   ${st.plaintextModels}`);
          console.log(`Phone token legacy Base64:       ${st.phoneLegacyFallback ? 'yes (use scripts/phone-migration.cjs)' : 'no'}`);
          break;
        }
        if (sub !== 'protect') throw new UserError(`Unknown keyring command: ${sub}`, 'Use "ara keyring status" or "ara keyring protect".');
        const h = await S.getHealth(portOf(flags));
        if (h) throw new UserError('A gateway is running on this port.', 'Stop every ARA gateway ("ara stop"), then run "ara keyring protect" again.');
        const steps = km.protectAll({ keepBackup: !flags['no-backup'], workDir: path.join(path.dirname(dataFile('x')), 'migrations') });
        console.log(steps.length ? steps.join('\n') : 'Nothing to change.');
        console.log('Private migration copies may contain plaintext secrets; keep or delete them deliberately.');
        break;
      }
      case 'version':
      case '-v':
        console.log(appVersion());
        break;
      case 'paths':
        console.log({ project: projectRoot(), entry: gatewayEntry(), data: path.dirname(dataFile('x')), logs: logDir() });
        break;
      default:
        console.log(HELP);
    }
    return 0;
  } catch (e) {
    if (e instanceof UserError) {
      fail(e.message);
      if (e.hint) console.error(color.dim(`  → ${e.hint}`));
      return 2;
    }
    const err = e as NodeJS.ErrnoException;
    if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
      fail(`${err.code}: ${err.message}`);
      console.error(color.dim('  → A file is locked. Close Antigravity (also the tray icon), pause antivirus scanning of the Antigravity folder, and retry.'));
      return 3;
    }
    fail(err && err.stack ? err.stack : String(e));
    return 1;
  }
}
