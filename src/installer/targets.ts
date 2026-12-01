import * as fs from 'fs';
import * as path from 'path';
import { readText } from './asarTools';

export interface ClassicTarget {
  kind: 'classic';
  base: string;
  resources: string;
  asar: string;
  exe: string;
  exeName: string;
  lsBinary: string;
}

export interface IdeTarget {
  kind: 'ide';
  base: string;
  exe: string;
  exeName: string;
  settingsFile: string;
}

export type Target = ClassicTarget | IdeTarget;

function localAppData(): string | null {
  return process.env.LOCALAPPDATA || null;
}

export function classicCandidates(): string[] {
  const list: string[] = [];
  if (process.env.AGY_INSTALL_DIR) list.push(process.env.AGY_INSTALL_DIR);
  const lad = localAppData();
  if (lad) {
    list.push(path.join(lad, 'Programs', 'Antigravity2'));
    list.push(path.join(lad, 'Programs', 'antigravity'));
    list.push(path.join(lad, 'Programs', 'Antigravity'));
  }
  return [...new Set(list)];
}

export function findClassic(): ClassicTarget | null {
  for (const base of classicCandidates()) {
    const resources = path.join(base, 'resources');
    const asar = path.join(resources, 'app.asar');
    if (!fs.existsSync(asar)) continue;
    const exeName = fs.existsSync(path.join(base, 'Antigravity.exe')) ? 'Antigravity.exe' : 'Antigravity.exe';
    return {
      kind: 'classic',
      base,
      resources,
      asar,
      exe: path.join(base, exeName),
      exeName,
      lsBinary: path.join(resources, 'bin', 'language_server.exe'),
    };
  }
  return null;
}

export function findIde(): IdeTarget | null {
  const lad = localAppData();
  const appData = process.env.APPDATA;
  const bases: string[] = [];
  if (process.env.AGY_IDE_DIR) bases.push(process.env.AGY_IDE_DIR);
  if (lad) bases.push(path.join(lad, 'Programs', 'Antigravity IDE'));
  for (const base of bases) {
    if (!fs.existsSync(path.join(base, 'resources', 'app', 'out', 'main.js'))) continue;
    return {
      kind: 'ide',
      base,
      exe: path.join(base, 'Antigravity IDE.exe'),
      exeName: 'Antigravity IDE.exe',
      settingsFile: path.join(appData || '', 'Antigravity IDE', 'User', 'settings.json'),
    };
  }
  return null;
}

export function archiveVersion(archive: string): string | null {
  const pkg = readText(archive, 'package.json');
  if (!pkg) return null;
  try {
    return JSON.parse(pkg).version || null;
  } catch {
    return null;
  }
}

/** %LOCALAPPDATA%\ARA - runtime files and installer state. */
export function araRoot(): string {
  const lad = localAppData();
  if (lad) return path.join(lad, 'ARA');
  return path.join(require('os').homedir(), '.ara');
}

export function runtimeDir(): string {
  return path.join(araRoot(), 'gateway');
}

export interface InstallState {
  version: string;
  target: 'classic' | 'ide';
  base: string;
  port: number;
  antigravityVersion: string | null;
  installedAt: string;
  autoRepair: boolean;
  nodePath: string;
}

export function statePath(): string {
  return path.join(araRoot(), 'state.json');
}

export function readState(): InstallState | null {
  try {
    return JSON.parse(fs.readFileSync(statePath(), 'utf-8'));
  } catch {
    return null;
  }
}

export function writeState(s: InstallState): void {
  fs.mkdirSync(araRoot(), { recursive: true });
  fs.writeFileSync(statePath(), JSON.stringify(s, null, 2));
}

export function clearState(): void {
  fs.rmSync(statePath(), { force: true });
}
