/**
 * Skills (SKILL.md folders): find, check, create, install from GitHub, move.
 *
 * Common reasons a skill never shows up:
 *  - It sits in an old folder (.agent/skills, ~/.gemini/antigravity/skills).
 *  - SKILL.md is one folder too deep (a zip or repo folder inside the skill folder).
 *  - The frontmatter has no closing "---", or no description.
 *  - The name has capitals or spaces, or does not match the folder.
 */

import * as fs from 'fs';
import * as path from 'path';
import { Issue, Target, globalRoot, legacyRoot, rootFor, listWorkspaces, writeFileSafe, moveInto, moveToTrash, NAME_RE, slugName, worst, WORKSPACE_DIRS } from './common';
import { parseFrontmatter, writeFrontmatter } from './frontmatter';

export interface SkillInfo {
  name: string;
  folder: string;
  dir: string;
  location: string;
  /** "global", "workspace" or "legacy". */
  kind: 'global' | 'workspace' | 'legacy';
  workspace?: string;
  description: string;
  lines: number;
  files: number;
  hasScripts: boolean;
  status: 'ok' | 'warn' | 'error';
  issues: Issue[];
}

interface SkillDir {
  dir: string;
  location: string;
  kind: SkillInfo['kind'];
  workspace?: string;
}

/** Folders that may hold skills, current first. */
export function skillRoots(): SkillDir[] {
  const out: SkillDir[] = [
    { dir: path.join(globalRoot(), 'skills'), location: 'Global (all projects)', kind: 'global' },
    { dir: path.join(legacyRoot(), 'skills'), location: 'Old global folder (~/.gemini/antigravity/skills)', kind: 'legacy' },
  ];
  for (const ws of listWorkspaces()) {
    out.push({ dir: path.join(ws, '.agents', 'skills'), location: path.basename(ws), kind: 'workspace', workspace: ws });
    for (const alt of WORKSPACE_DIRS.slice(1)) {
      out.push({ dir: path.join(ws, alt, 'skills'), location: `${path.basename(ws)} (${alt}/skills, old name)`, kind: 'legacy', workspace: ws });
    }
  }
  return out;
}

function countFiles(dir: string, limit = 2000): number {
  let n = 0;
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (n > limit) return;
      if (e.isDirectory()) walk(path.join(d, e.name));
      else n++;
    }
  };
  try {
    walk(dir);
  } catch {
    /* unreadable */
  }
  return n;
}

export function inspectSkill(dir: string, where: Omit<SkillDir, 'dir'>): SkillInfo {
  const folder = path.basename(dir);
  const issues: Issue[] = [];
  let file = path.join(dir, 'SKILL.md');
  const entries = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  if (!entries.includes('SKILL.md')) {
    const lower = entries.find((f) => f.toLowerCase() === 'skill.md');
    if (lower) {
      issues.push({ level: 'error', code: 'case', message: `The file is named "${lower}"; it must be exactly "SKILL.md".`, fix: 'rename-file' });
      file = path.join(dir, lower);
    } else {
      const nested = fs.existsSync(dir)
        ? fs
            .readdirSync(dir, { withFileTypes: true })
            .filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md')))
            .map((e) => e.name)
        : [];
      if (nested.length === 1) issues.push({ level: 'error', code: 'nested', message: `SKILL.md is one folder too deep (in "${nested[0]}"). Antigravity will not find it.`, fix: 'unnest' });
      else if (nested.length > 1) issues.push({ level: 'error', code: 'pack', message: `This folder holds ${nested.length} skills (${nested.slice(0, 4).join(', ')}…). Each skill must sit directly in the skills folder.`, fix: 'unpack' });
      else issues.push({ level: 'error', code: 'missing', message: 'No SKILL.md in this folder.' });
      return { name: folder, folder, dir, ...where, description: '', lines: 0, files: countFiles(dir), hasScripts: false, status: 'error', issues };
    }
  }
  const text = fs.readFileSync(file, 'utf8');
  const fm = parseFrontmatter(text);
  if (!fm.present) issues.push({ level: 'error', code: 'no-frontmatter', message: 'SKILL.md must start with a "---" frontmatter block holding name and description.' });
  else if (!fm.closed) issues.push({ level: 'error', code: 'unclosed', message: 'The frontmatter has no closing "---" line.' });
  for (const e of fm.errors) issues.push({ level: 'warn', code: 'yaml', message: `Frontmatter ${e}.` });
  const name = typeof fm.data.name === 'string' ? fm.data.name : '';
  const description = typeof fm.data.description === 'string' ? fm.data.description : '';
  if (fm.closed) {
    if (!description) issues.push({ level: 'error', code: 'no-description', message: 'No description. The agent decides when to use a skill from its description, so without one it is never used.' });
    else {
      if (description.length > 1024) issues.push({ level: 'warn', code: 'long-description', message: `Description is ${description.length} characters; keep it under 1024.` });
      if (description.length < 40) issues.push({ level: 'info', code: 'short-description', message: 'Short description. Say what it does and when to use it, with trigger words.' });
    }
    if (name && (!NAME_RE.test(name) || name.length > 64)) issues.push({ level: 'error', code: 'bad-name', message: `Name "${name}" must be lowercase letters, digits and hyphens (max 64), starting with a letter.`, fix: 'fix-name' });
    else if (name && name !== folder) issues.push({ level: 'warn', code: 'name-folder', message: `Name "${name}" differs from the folder "${folder}". Keep them the same.`, fix: 'rename-folder' });
    if (!name && !NAME_RE.test(folder)) issues.push({ level: 'warn', code: 'bad-folder', message: `Folder "${folder}" is used as the name; use lowercase letters, digits and hyphens.`, fix: 'fix-name' });
  }
  const lines = fm.body.split('\n').length;
  if (lines > 500) issues.push({ level: 'warn', code: 'long', message: `SKILL.md body has ${lines} lines; keep it under 500 and move details into references/.` });
  if (!fm.body.trim()) issues.push({ level: 'warn', code: 'empty-body', message: 'No instructions after the frontmatter.' });
  if (where.kind === 'legacy') issues.push({ level: 'warn', code: 'legacy', message: 'Old folder. Move it to the current skills folder so every Antigravity version finds it.', fix: 'move-current' });
  const hasScripts = fs.existsSync(path.join(dir, 'scripts'));
  if (hasScripts) issues.push({ level: 'info', code: 'scripts', message: 'Contains scripts the agent may run. Read them before trusting the skill.' });
  return { name: name || folder, folder, dir, ...where, description, lines, files: countFiles(dir), hasScripts, status: worst(issues), issues };
}

export function listSkills(): SkillInfo[] {
  const out: SkillInfo[] = [];
  for (const root of skillRoots()) {
    if (!fs.existsSync(root.dir)) continue;
    for (const e of fs.readdirSync(root.dir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      out.push(inspectSkill(path.join(root.dir, e.name), { location: root.location, kind: root.kind, workspace: root.workspace }));
    }
  }
  // same name in two places: the workspace one wins
  const seen = new Map<string, SkillInfo>();
  for (const s of out) {
    const prev = seen.get(s.name);
    if (prev && prev.kind !== 'legacy' && s.kind !== 'legacy' && prev.workspace === s.workspace) {
      s.issues.push({ level: 'warn', code: 'duplicate', message: `Another skill named "${s.name}" exists in ${prev.location}; only one is used.` });
      s.status = worst(s.issues);
    }
    seen.set(s.name, s);
  }
  return out;
}

/** Only folders inside a known skills root may be changed. */
export function knownSkillDir(dir: string): SkillDir | null {
  const abs = path.resolve(dir);
  for (const r of skillRoots()) if (path.dirname(abs) === path.resolve(r.dir)) return r;
  return null;
}

function currentDirFor(r: SkillDir): string {
  return r.workspace ? path.join(r.workspace, '.agents', 'skills') : path.join(globalRoot(), 'skills');
}

export function fixSkill(dir: string, fix: string): string {
  const root = knownSkillDir(dir);
  if (!root) throw new Error('Not a skill folder ARA manages.');
  const folder = path.basename(dir);
  if (fix === 'rename-file') {
    const lower = fs.readdirSync(dir).find((f) => f.toLowerCase() === 'skill.md')!;
    const tmp = path.join(dir, `.ara-${Date.now()}`);
    fs.renameSync(path.join(dir, lower), tmp);
    fs.renameSync(tmp, path.join(dir, 'SKILL.md'));
    return 'Renamed to SKILL.md.';
  }
  if (fix === 'unnest') {
    const inner = fs.readdirSync(dir, { withFileTypes: true }).find((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md')))!;
    const src = path.join(dir, inner.name);
    for (const f of fs.readdirSync(src)) moveInto(path.join(src, f), path.join(dir, f));
    fs.rmdirSync(src);
    return 'Moved the skill files up one folder.';
  }
  if (fix === 'unpack') {
    const inner = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md')));
    for (const e of inner) moveInto(path.join(dir, e.name), path.join(path.dirname(dir), e.name));
    return `Moved ${inner.length} skills up into the skills folder.`;
  }
  if (fix === 'fix-name' || fix === 'rename-folder') {
    const file = path.join(dir, 'SKILL.md');
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    const want = slugName(String((fix === 'fix-name' ? fm.data.name || folder : fm.data.name) || folder));
    if (!want) throw new Error('Could not make a valid name.');
    if (fix === 'fix-name') {
      const text = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
      const lines = text.split('\n');
      const end = lines.indexOf('---', 1);
      const idx = lines.findIndex((l, i) => i > 0 && i < end && /^name\s*:/.test(l));
      if (idx > 0) lines[idx] = `name: ${want}`;
      else lines.splice(1, 0, `name: ${want}`);
      writeFileSafe(file, lines.join('\n'));
    }
    if (want !== folder) moveInto(dir, path.join(path.dirname(dir), want));
    return `Name is now "${want}".`;
  }
  if (fix === 'move-current') {
    const dest = path.join(currentDirFor(root), folder);
    moveInto(dir, dest);
    return `Moved to ${dest}.`;
  }
  throw new Error(`Unknown fix "${fix}".`);
}

export function createSkill(t: Target, input: { name: string; description: string; body: string }): string {
  const name = slugName(input.name);
  if (!name) throw new Error('Give the skill a name.');
  const description = input.description.trim().replace(/\s+/g, ' ');
  if (!description) throw new Error('A description is required: what the skill does and when to use it.');
  if (description.length > 1024) throw new Error('Keep the description under 1024 characters.');
  const dir = path.join(rootFor(t), 'skills', name);
  if (fs.existsSync(dir)) throw new Error(`A skill named "${name}" already exists here.`);
  const body = input.body.trim() || `# ${name}\n\nSteps the agent should follow:\n\n1. `;
  writeFileSafe(path.join(dir, 'SKILL.md'), writeFrontmatter({ name, description }, body), false);
  return dir;
}

export function deleteSkill(dir: string): string {
  if (!knownSkillDir(dir)) throw new Error('Not a skill folder ARA manages.');
  return moveToTrash(dir);
}

// ─── Install from GitHub ──────────────────────────────────────────────────

interface GhRef {
  owner: string;
  repo: string;
  ref?: string;
  path: string;
}

/** github.com/o/r/tree/main/skills/x, github.com/o/r, or o/r/path */
export function parseGitHub(input: string): GhRef {
  const s = input.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  let m = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)(?:\/(?:tree|blob)\/([^/]+)(?:\/(.*))?)?$/.exec(s);
  if (m) return { owner: m[1], repo: m[2], ref: m[3], path: (m[4] || '').replace(/\/SKILL\.md$/i, '') };
  m = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/(.*))?$/.exec(s);
  if (m) return { owner: m[1], repo: m[2], path: m[3] || '' };
  throw new Error('Use a GitHub link like https://github.com/owner/repo/tree/main/skills/name');
}

type Fetcher = (url: string) => Promise<Response>;

async function ghJson(fetcher: Fetcher, url: string): Promise<unknown> {
  const r = await fetcher(url);
  if (r.status === 404) throw new Error('Not found on GitHub (check the link, or the repo is private).');
  if (r.status === 403) throw new Error('GitHub rate limit reached; try again in a while.');
  if (!r.ok) throw new Error(`GitHub HTTP ${r.status}`);
  return r.json();
}

interface GhItem {
  type: string;
  name: string;
  path: string;
  download_url: string | null;
  size: number;
}

const MAX_FILES = 300;
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Download one skill folder from GitHub. When the link points at a folder
 * holding several skills, nothing is installed and the choices are returned.
 */
export async function installFromGitHub(
  t: Target,
  link: string,
  fetcher: Fetcher = (u) => fetch(u, { headers: { 'User-Agent': 'ara-gateway', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20_000) }),
): Promise<{ installed?: string; dir?: string; choices?: string[] }> {
  const g = parseGitHub(link);
  const api = (p: string) => `https://api.github.com/repos/${g.owner}/${g.repo}/contents/${p.split('/').map(encodeURIComponent).join('/')}${g.ref ? `?ref=${encodeURIComponent(g.ref)}` : ''}`;
  const top = (await ghJson(fetcher, api(g.path))) as GhItem[] | GhItem;
  if (!Array.isArray(top)) throw new Error('The link points at a file; link the skill folder instead.');
  if (!top.some((i) => i.type === 'file' && i.name === 'SKILL.md')) {
    // a folder of skills (or a repo with skills/): offer the choices
    let base = g.path;
    let items = top;
    const skillsDir = top.find((i) => i.type === 'dir' && i.name === 'skills');
    if (skillsDir) {
      base = skillsDir.path;
      items = (await ghJson(fetcher, api(base))) as GhItem[];
    }
    const dirs = items.filter((i) => i.type === 'dir').map((i) => i.path);
    const choices: string[] = [];
    for (const d of dirs.slice(0, 80)) {
      const inner = (await ghJson(fetcher, api(d))) as GhItem[];
      if (Array.isArray(inner) && inner.some((i) => i.name === 'SKILL.md')) choices.push(`https://github.com/${g.owner}/${g.repo}/tree/${g.ref || 'HEAD'}/${d}`);
    }
    if (!choices.length) throw new Error('No SKILL.md found at this link.');
    return { choices };
  }
  const files: { rel: string; url: string }[] = [];
  let bytes = 0;
  const walk = async (items: GhItem[], prefix: string) => {
    for (const i of items) {
      if (files.length > MAX_FILES) throw new Error(`The skill has more than ${MAX_FILES} files.`);
      const rel = prefix ? `${prefix}/${i.name}` : i.name;
      if (i.type === 'dir') await walk((await ghJson(fetcher, api(i.path))) as GhItem[], rel);
      else if (i.type === 'file' && i.download_url) {
        bytes += i.size || 0;
        if (bytes > MAX_BYTES) throw new Error('The skill is larger than 10 MB.');
        files.push({ rel, url: i.download_url });
      }
    }
  };
  await walk(top, '');
  const skillText = await (await fetcher(files.find((f) => f.rel === 'SKILL.md')!.url)).text();
  const fm = parseFrontmatter(skillText);
  const name = slugName(String(fm.data.name || path.basename(g.path) || g.repo));
  if (!name) throw new Error('Could not work out the skill name.');
  const dir = path.join(rootFor(t), 'skills', name);
  if (fs.existsSync(dir)) throw new Error(`A skill named "${name}" already exists here.`);
  const tmp = `${dir}.ara-dl-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    for (const f of files) {
      if (f.rel.split('/').some((p) => p === '..' || p === '')) continue;
      const dest = path.join(tmp, ...f.rel.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const buf = f.rel === 'SKILL.md' ? Buffer.from(skillText) : Buffer.from(await (await fetcher(f.url)).arrayBuffer());
      fs.writeFileSync(dest, buf);
    }
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    fs.renameSync(tmp, dir);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  return { installed: name, dir };
}
