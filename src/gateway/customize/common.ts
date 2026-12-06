/**
 * Shared pieces for the customization manager: where Antigravity looks for
 * MCP servers, skills and custom agents, the project folders the user works
 * in, and safe file writes (backup first, atomic replace).
 */

import * as fs from 'fs';
import * as path from 'path';
import { homeDir, dataDir, dataFile } from '../../platform/paths';

export type Level = 'error' | 'warn' | 'info';

export interface Issue {
  level: Level;
  code: string;
  message: string;
  /** Id of an automatic fix the API can apply, when there is one. */
  fix?: string;
}

/** Global customization root used by Antigravity 2.x: ~/.gemini/config */
export function globalRoot(): string {
  return path.join(homeDir(), '.gemini', 'config');
}

/** Older global folder (~/.gemini/antigravity) some guides and older builds still use. */
export function legacyRoot(): string {
  return path.join(homeDir(), '.gemini', 'antigravity');
}

/** Workspace customization folder names, newest first. */
export const WORKSPACE_DIRS = ['.agents', '.agent', '_agents', '_agent'];

export type Scope = 'global' | 'workspace';

export interface Target {
  scope: Scope;
  /** Workspace folder (only for scope "workspace"). */
  workspace?: string;
}

/** Customization root for a target: ~/.gemini/config or <workspace>/.agents */
export function rootFor(t: Target): string {
  if (t.scope === 'global') return globalRoot();
  if (!t.workspace) throw new Error('A project folder is required.');
  return path.join(t.workspace, '.agents');
}

export function parseTarget(v: unknown): Target {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const workspace = typeof o.workspace === 'string' ? o.workspace.trim() : '';
  if (o.scope === 'workspace' || workspace) {
    if (!workspace) throw new Error('A project folder is required.');
    const abs = path.resolve(workspace);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new Error(`Folder not found: ${abs}`);
    return { scope: 'workspace', workspace: abs };
  }
  return { scope: 'global' };
}

// ─── Project folders the dashboard remembers ──────────────────────────────

const SETTINGS = 'customize.json';

interface WorkspaceSettings {
  workspaces: string[];
  /** Folders the user removed: never added back automatically. */
  ignored: string[];
}

function readWorkspaceSettings(): WorkspaceSettings {
  try {
    const raw = JSON.parse(fs.readFileSync(dataFile(SETTINGS), 'utf8')) as { workspaces?: unknown; ignored?: unknown };
    const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((w): w is string => typeof w === 'string') : []);
    return { workspaces: strs(raw.workspaces), ignored: strs(raw.ignored) };
  } catch {
    return { workspaces: [], ignored: [] };
  }
}

function writeWorkspaceSettings(s: WorkspaceSettings): void {
  const uniq = (l: string[], max: number): string[] => [...new Set(l.map((w) => path.resolve(w)))].slice(0, max);
  writeFileSafe(dataFile(SETTINGS), JSON.stringify({ workspaces: uniq(s.workspaces, 30), ignored: uniq(s.ignored, 100) }, null, 2) + '\n', false);
}

const samePath = (a: string, b: string): boolean =>
  process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

export function listWorkspaces(): string[] {
  return readWorkspaceSettings().workspaces;
}

export function saveWorkspaces(list: string[]): void {
  writeWorkspaceSettings({ ...readWorkspaceSettings(), workspaces: list });
}

export function addWorkspace(dir: string): string {
  const abs = path.resolve(dir.trim().replace(/^"|"$/g, ''));
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new Error(`Folder not found: ${abs}`);
  const cur = readWorkspaceSettings();
  writeWorkspaceSettings({
    workspaces: [abs, ...cur.workspaces.filter((w) => !samePath(w, abs))],
    ignored: cur.ignored.filter((w) => !samePath(w, abs)),
  });
  return abs;
}

export function removeWorkspace(dir: string): void {
  const abs = path.resolve(dir);
  const cur = readWorkspaceSettings();
  writeWorkspaceSettings({ workspaces: cur.workspaces.filter((w) => !samePath(w, abs)), ignored: [...cur.ignored, abs] });
}

/**
 * Project folders Antigravity reported as open ("Active Workspaces" in its
 * system prompt) are remembered automatically, so their agents, skills and
 * MCP files are checked without the user adding the folder by hand. A folder
 * the user removed stays removed. Returns the folders that were new.
 */
export function discoverWorkspaces(dirs: string[]): string[] {
  const cur = readWorkspaceSettings();
  const added: string[] = [];
  for (const d of dirs) {
    const abs = path.resolve(d.trim().replace(/^"|"$/g, ''));
    if ([...cur.workspaces, ...added].some((w) => samePath(w, abs)) || cur.ignored.some((w) => samePath(w, abs))) continue;
    try {
      if (!fs.statSync(abs).isDirectory()) continue;
    } catch {
      continue;
    }
    added.push(abs);
  }
  if (added.length) writeWorkspaceSettings({ ...cur, workspaces: [...cur.workspaces, ...added] });
  return added;
}

// ─── Safe writes ──────────────────────────────────────────────────────────

/**
 * Write a file atomically. With backup=true an existing file is copied to
 * <file>.ara-bak first, so one bad edit can always be undone.
 */
export function writeFileSafe(file: string, content: string, backup = true): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (backup && fs.existsSync(file)) {
    try {
      fs.copyFileSync(file, file + '.ara-bak');
    } catch {
      /* backup is best effort */
    }
  }
  const tmp = `${file}.ara-tmp-${process.pid}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

/** Move a file or folder into ARA's trash instead of deleting it. Returns the new path. */
export function moveToTrash(p: string): string {
  const dir = path.join(dataDir(), 'trash');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${path.basename(p)}`);
  try {
    fs.renameSync(p, dest);
  } catch {
    fs.cpSync(p, dest, { recursive: true });
    fs.rmSync(p, { recursive: true, force: true });
  }
  return dest;
}

/** Move a file or folder, creating the parent; refuses to overwrite. */
export function moveInto(src: string, dest: string): void {
  if (fs.existsSync(dest)) throw new Error(`Already exists: ${dest}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.cpSync(src, dest, { recursive: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
}

/** Lowercase letters, digits and hyphens, starting with a letter (Antigravity's rule). */
export const NAME_RE = /^[a-z][-a-z0-9]*$/;

/** Turn any title into a valid name: "My Cool Skill!" → "my-cool-skill". */
export function slugName(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .replace(/-+$/, '')
    .slice(0, 64);
}

/** Edit distance, used for "did you mean" suggestions. */
export function distance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

export function closest(word: string, options: string[], max = 3): string | null {
  let best: string | null = null;
  let bestD = max + 1;
  for (const o of options) {
    const d = distance(word.toLowerCase(), o);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return bestD <= max ? best : null;
}

export function worst(issues: Issue[]): 'ok' | 'warn' | 'error' {
  if (issues.some((i) => i.level === 'error')) return 'error';
  if (issues.some((i) => i.level === 'warn')) return 'warn';
  return 'ok';
}
