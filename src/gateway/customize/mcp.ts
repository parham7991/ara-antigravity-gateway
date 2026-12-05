/**
 * MCP servers for Antigravity: read, check, import, fix and test.
 *
 * What goes wrong for people (forum threads, GitHub issues, our own logs):
 *  - The config file moved from ~/.gemini/antigravity to ~/.gemini/config,
 *    and old guides still point at the old one.
 *  - The CLI creates an empty mcp_config.json on first start; tools that
 *    merge into it fail on the empty file.
 *  - Server pages only show Claude / Cursor / VS Code snippets. VS Code uses
 *    "servers" and "type", Claude uses "mcpServers"; Antigravity wants
 *    "mcpServers" with "command" or "serverUrl".
 *  - Windows: npx, pnpm and yarn are .cmd shims that the language server
 *    cannot start directly.
 *  - Old SSE-only servers are not supported; they need the mcp-remote bridge.
 *  - Relative paths resolve from the Antigravity program folder.
 */

import * as fs from 'fs';
import * as path from 'path';
import { spawn } from 'child_process';
import { Issue, Target, globalRoot, legacyRoot, rootFor, listWorkspaces, writeFileSafe, worst } from './common';

export type McpServer = Record<string, unknown> & {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  serverUrl?: string;
  url?: string;
  headers?: Record<string, string>;
  disabled?: boolean;
};

export interface McpFile {
  label: string;
  file: string;
  kind: 'global' | 'legacy' | 'workspace';
  workspace?: string;
  exists: boolean;
  issues: Issue[];
  servers: McpEntry[];
}

export interface McpEntry {
  name: string;
  server: McpServer;
  transport: 'stdio' | 'http' | 'unknown';
  status: 'ok' | 'warn' | 'error' | 'off';
  issues: Issue[];
}

export function mcpFileFor(t: Target): string {
  return path.join(rootFor(t), 'mcp_config.json');
}

// ─── Reading ──────────────────────────────────────────────────────────────

/** JSON with // and /* comments and trailing commas (what people paste). */
export function parseLooseJson(text: string): unknown {
  let out = '';
  let i = 0;
  let inStr = false;
  while (i < text.length) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === '\\') {
        out += text[i + 1] ?? '';
        i += 2;
        continue;
      }
      if (c === '"') inStr = false;
      i++;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      i++;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      continue;
    }
    out += c;
    i++;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

interface RawConfig {
  exists: boolean;
  empty: boolean;
  error?: string;
  data: Record<string, unknown>;
}

export function readConfig(file: string): RawConfig {
  if (!fs.existsSync(file)) return { exists: false, empty: true, data: {} };
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  if (!text.trim()) return { exists: true, empty: true, data: {} };
  try {
    const data = parseLooseJson(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { exists: true, empty: false, error: 'The file is not a JSON object.', data: {} };
    return { exists: true, empty: false, data: data as Record<string, unknown> };
  } catch (e) {
    return { exists: true, empty: false, error: (e as Error).message, data: {} };
  }
}

function serversOf(data: Record<string, unknown>): Record<string, McpServer> {
  const s = data.mcpServers;
  return s && typeof s === 'object' && !Array.isArray(s) ? (s as Record<string, McpServer>) : {};
}

// ─── Windows command resolution ───────────────────────────────────────────

export interface Platform {
  win: boolean;
  /** Find a program on PATH. Returns the full path or null. */
  which(name: string): string | null;
}

export function hostPlatform(): Platform {
  const win = process.platform === 'win32';
  const cache = new Map<string, string | null>();
  return {
    win,
    which(name: string) {
      if (cache.has(name)) return cache.get(name)!;
      const dirs = (process.env.PATH || process.env.Path || '').split(win ? ';' : ':').filter(Boolean);
      const exts = win ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').map((e) => e.toLowerCase()) : [''];
      let found: string | null = null;
      outer: for (const d of dirs) {
        for (const e of path.extname(name) ? [''] : exts) {
          const p = path.join(d.replace(/^"|"$/g, ''), name + e);
          try {
            if (fs.statSync(p).isFile()) {
              found = p;
              break outer;
            }
          } catch {
            /* not here */
          }
        }
      }
      cache.set(name, found);
      return found;
    },
  };
}

const isBare = (cmd: string) => !/[\\/]/.test(cmd);

/** On Windows, .cmd/.bat shims (npx, pnpm, yarn…) must be started through cmd /c. */
export function windowsFix(server: McpServer, plat: Platform): McpServer | null {
  if (!plat.win || typeof server.command !== 'string') return null;
  const cmd = server.command.trim();
  if (/^cmd(\.exe)?$/i.test(cmd)) return null;
  const isShim = /\.(cmd|bat)$/i.test(cmd) || (isBare(cmd) && /\.(cmd|bat)$/i.test(plat.which(cmd) || ''));
  if (!isShim) return null;
  return { ...server, command: 'cmd', args: ['/c', cmd, ...((server.args as string[]) || [])] };
}

/** Bridge for servers that only speak the old SSE transport. */
export function sseBridge(url: string, headers: Record<string, string> | undefined, plat: Platform): McpServer {
  const args = ['-y', 'mcp-remote', url];
  for (const [k, v] of Object.entries(headers || {})) args.push('--header', `${k}:${v}`);
  const s: McpServer = { command: 'npx', args };
  return windowsFix(s, plat) || (plat.win ? { command: 'cmd', args: ['/c', 'npx', ...args] } : s);
}

// ─── Checks ───────────────────────────────────────────────────────────────

const PLACEHOLDER = /\$\{(input|env|workspaceFolder|userHome):?[^}]*\}/;

function transportOf(s: McpServer): McpEntry['transport'] {
  if (typeof s.command === 'string' && s.command.trim()) return 'stdio';
  if (typeof s.serverUrl === 'string' || typeof s.url === 'string') return 'http';
  return 'unknown';
}

export function checkServer(name: string, s: McpServer, plat: Platform, kind: McpFile['kind']): Issue[] {
  const issues: Issue[] = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) return [{ level: 'error', code: 'shape', message: 'Server entry must be an object.' }];
  const url = (typeof s.serverUrl === 'string' && s.serverUrl) || (typeof s.url === 'string' && s.url) || '';
  const hasCmd = typeof s.command === 'string' && s.command.trim() !== '';
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) issues.push({ level: 'warn', code: 'name', message: 'Use only letters, digits, "-", "_" and "." in the server name; tool names are built from it.' });
  if (!hasCmd && !url) issues.push({ level: 'error', code: 'transport', message: 'Needs "command" (local server) or "serverUrl" (remote server).' });
  if (hasCmd && url) issues.push({ level: 'warn', code: 'both', message: 'Has both "command" and a URL; Antigravity uses only one.' });
  if (s.type === 'sse' || /\/sse\/?(\?.*)?$/.test(url)) {
    issues.push({ level: 'error', code: 'sse', message: 'Old SSE transport is not supported by Antigravity. ARA can run it through the mcp-remote bridge.', fix: 'sse-bridge' });
  }
  if (url && !/^https?:\/\//i.test(url)) issues.push({ level: 'error', code: 'url', message: 'The URL must start with http:// or https://.' });
  if (s.args !== undefined && (!Array.isArray(s.args) || s.args.some((a) => typeof a !== 'string'))) {
    issues.push({ level: 'error', code: 'args', message: '"args" must be a list of strings.' });
  }
  if (hasCmd) {
    const cmd = (s.command as string).trim();
    if (plat.win && windowsFix(s, plat)) {
      issues.push({ level: 'error', code: 'win-shim', message: `"${cmd}" is a .cmd script; Antigravity cannot start it directly on Windows. ARA can run it through "cmd /c".`, fix: 'win-shim' });
    } else if (isBare(cmd) && !/^cmd(\.exe)?$/i.test(cmd) && !plat.which(cmd)) {
      const hint = /^(npx|node|npm|pnpm|yarn|bunx?)$/i.test(cmd) ? ' Install Node.js from nodejs.org.' : /^(uvx?|python3?|pip)$/i.test(cmd) ? ' Install uv (docs.astral.sh/uv) or Python.' : /^docker$/i.test(cmd) ? ' Install and start Docker Desktop.' : '';
      issues.push({ level: 'error', code: 'not-found', message: `"${cmd}" was not found on this PC.${hint}` });
    }
    if (!s.cwd && ((s.args as string[]) || []).some((a) => /^\.\.?[\\/]/.test(a) || /^[^-][^\\/:]*\.(js|mjs|cjs|py|ts)$/i.test(a))) {
      issues.push({
        level: 'warn',
        code: 'relative',
        message: kind === 'workspace' ? 'Relative paths start from the Antigravity program folder, not this project. ARA can set "cwd" to the project folder.' : 'Relative paths start from the Antigravity program folder. Use full paths or set "cwd".',
        fix: kind === 'workspace' ? 'set-cwd' : undefined,
      });
    }
  }
  const blob = JSON.stringify([s.args, s.env, s.headers, s.serverUrl, s.url]);
  if (PLACEHOLDER.test(blob)) issues.push({ level: 'warn', code: 'placeholder', message: 'Contains a ${…} placeholder from VS Code/Cursor. Antigravity does not fill these in; put the real value.' });
  for (const [k, v] of Object.entries((s.env as Record<string, unknown>) || {})) {
    if (v === '' || v === null || /^(your|<|xxx|YOUR_)/i.test(String(v))) issues.push({ level: 'warn', code: 'env-empty', message: `Environment value "${k}" looks empty or like a placeholder.` });
  }
  if (s.type !== undefined && s.type !== 'sse') issues.push({ level: 'info', code: 'type', message: '"type" is a VS Code field; Antigravity ignores it.' });
  return issues;
}

export function inspectFile(file: string, label: string, kind: McpFile['kind'], plat: Platform, workspace?: string): McpFile {
  const raw = readConfig(file);
  const issues: Issue[] = [];
  if (raw.exists && raw.empty) issues.push({ level: 'error', code: 'empty', message: 'The file is empty. Antigravity and other tools cannot read it.', fix: 'init-file' });
  if (raw.error) issues.push({ level: 'error', code: 'json', message: `Not valid JSON: ${raw.error}` });
  if (raw.exists && !raw.error && !raw.empty && raw.data.mcpServers === undefined) {
    if (raw.data.servers && typeof raw.data.servers === 'object') issues.push({ level: 'error', code: 'vscode', message: 'Uses VS Code\'s "servers" key. Antigravity reads "mcpServers".', fix: 'convert-file' });
    else issues.push({ level: 'warn', code: 'no-servers', message: 'No "mcpServers" section.' });
  }
  const servers = Object.entries(serversOf(raw.data)).map(([name, server]) => {
    const iss = checkServer(name, server, plat, kind);
    const off = !!(server && (server as McpServer).disabled);
    return { name, server, transport: transportOf(server), status: off ? 'off' : worst(iss), issues: iss } as McpEntry;
  });
  return { label, file, kind, workspace, exists: raw.exists, issues, servers };
}

/** Every MCP config Antigravity may read, plus the legacy file. */
export function listMcp(plat: Platform = hostPlatform()): McpFile[] {
  const out: McpFile[] = [inspectFile(path.join(globalRoot(), 'mcp_config.json'), 'Global (all projects)', 'global', plat)];
  const legacy = path.join(legacyRoot(), 'mcp_config.json');
  if (fs.existsSync(legacy)) {
    const f = inspectFile(legacy, 'Old location (not read by Antigravity 2.x)', 'legacy', plat);
    const current = Object.keys(serversOf(readConfig(path.join(globalRoot(), 'mcp_config.json')).data));
    const missing = f.servers.filter((s) => !current.includes(s.name)).map((s) => s.name);
    if (missing.length) f.issues.push({ level: 'warn', code: 'legacy', message: `${missing.length} server(s) here are ignored by Antigravity 2.x: ${missing.join(', ')}. ARA can copy them to the global file.`, fix: 'migrate-legacy' });
    out.push(f);
  }
  for (const ws of listWorkspaces()) out.push(inspectFile(path.join(ws, '.agents', 'mcp_config.json'), path.basename(ws), 'workspace', plat, ws));
  return out;
}

// ─── Import: any snippet → Antigravity entries ────────────────────────────

export interface ImportResult {
  servers: Record<string, McpServer>;
  notes: string[];
}

/** Split a command line with simple quote rules (works for snippets people paste). */
export function splitCommandLine(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q: string | null = null;
  let has = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q) q = null;
      else if (c === '\\' && q === '"' && (s[i + 1] === '"' || s[i + 1] === '\\')) cur += s[++i];
      else cur += c;
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      has = true;
      continue;
    }
    if (/\s/.test(c)) {
      if (cur || has) out.push(cur);
      cur = '';
      has = false;
      continue;
    }
    cur += c;
  }
  if (q) throw new Error('Unbalanced quotes in the command.');
  if (cur || has) out.push(cur);
  return out;
}

/** "@scope/server-github@latest" → "github"; "mcp-server-fetch" → "fetch". */
export function nameFromPackage(pkg: string): string {
  let n = pkg.trim();
  const at = n.lastIndexOf('@');
  if (at > 0) n = n.slice(0, at);
  n = n.replace(/^@[^/]+\//, '');
  n = n.replace(/^(mcp-server-|server-|mcp-)/, '').replace(/(-mcp-server|-mcp|_mcp)$/, '');
  return (n || 'server').toLowerCase().replace(/[^a-z0-9_.-]+/g, '-');
}

function nameFromUrl(u: string): string {
  try {
    const h = new URL(u).hostname.replace(/^(www|api|mcp)\./, '');
    return h.split('.')[0] || 'remote';
  } catch {
    return 'remote';
  }
}

/** Options of "claude/gemini/codex mcp add" that take a value. */
const ADD_VALUE_OPTS = new Set(['-s', '--scope', '-t', '--transport', '-e', '--env', '-H', '--header', '--url', '--bearer-token-env-var', '--timeout', '--trust', '--description', '--include-tools', '--exclude-tools']);

function fromCommandLine(line: string): { name?: string; server: McpServer } {
  const cli = /^\s*(claude|gemini|codex)\s+mcp\s+add\s+/.exec(line);
  const words = splitCommandLine(cli ? line.slice(cli[0].length) : line.replace(/^\s*\$\s*/, ''));
  const env: Record<string, string> = {};
  const headers: Record<string, string> = {};
  const addEnv = (kv: string) => {
    const eq = kv.indexOf('=');
    if (eq > 0) env[kv.slice(0, eq)] = kv.slice(eq + 1);
  };
  if (cli) {
    // claude mcp add [opts] <name> [--] <command|url> [args…]
    let transport = '';
    let url = '';
    const rest: string[] = [];
    let name: string | undefined;
    let dashed = false;
    while (words.length) {
      const w = words.shift()!;
      if (!dashed && w === '--') {
        dashed = true;
        continue;
      }
      if (!dashed && w.startsWith('-') && (rest.length === 0 || /^https?:\/\//i.test(rest[0]))) {
        const [flag, inline] = w.includes('=') && w.startsWith('--') ? [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)] : [w, undefined];
        if (ADD_VALUE_OPTS.has(flag)) {
          const v = inline ?? words.shift() ?? '';
          if (flag === '-e' || flag === '--env') addEnv(v);
          else if (flag === '-H' || flag === '--header') {
            const c = v.indexOf(':');
            if (c > 0) headers[v.slice(0, c).trim()] = v.slice(c + 1).trim();
          } else if (flag === '-t' || flag === '--transport') transport = v;
          else if (flag === '--url') url = v;
        }
        continue;
      }
      if (!name && !dashed) {
        name = w;
        continue;
      }
      rest.push(w);
    }
    if (!url && rest.length && /^https?:\/\//i.test(rest[0])) url = rest.shift()!;
    if (url) {
      const server: McpServer = transport === 'sse' ? { type: 'sse', url } : { serverUrl: url };
      if (Object.keys(headers).length) server.headers = headers;
      return { name, server };
    }
    while (rest.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(rest[0])) addEnv(rest.shift()!);
    if (!rest.length) throw new Error('No command found after the server name.');
    const server: McpServer = { command: rest[0], args: rest.slice(1) };
    if (Object.keys(env).length) server.env = env;
    return { name, server };
  }
  while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) addEnv(words.shift()!);
  if (words[0] === 'env') words.shift();
  while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) addEnv(words.shift()!);
  if (!words.length) throw new Error('No command found.');
  const server: McpServer = { command: words[0], args: words.slice(1) };
  if (Object.keys(env).length) server.env = env;
  return { server };
}

function guessName(s: McpServer): string {
  const url = (s.serverUrl || s.url) as string | undefined;
  if (url) return nameFromUrl(url);
  const args = ((s.args as string[]) || []).filter((a) => !a.startsWith('-') && a !== '/c');
  const runners = /^(npx|bunx|uvx|pnpx|cmd|pipx|dlx|run|exec)$/i;
  const pkg = args.find((a) => !runners.test(a) && !/^(dlx|run)$/.test(a));
  if (s.command && !runners.test(path.basename(s.command as string, path.extname(s.command as string))) && !/^(node|python3?|docker)$/i.test(s.command as string)) {
    return nameFromPackage(path.basename(s.command as string, path.extname(s.command as string)));
  }
  if (s.command === 'docker') {
    const img = args.filter((a) => a !== 'run').pop();
    if (img) return nameFromPackage(img.split('/').pop()!.split(':')[0]);
  }
  return pkg ? nameFromPackage(path.basename(pkg)) : 'server';
}

/** Make one server entry Antigravity-shaped. */
export function convertServer(input: McpServer, plat: Platform, notes: string[]): McpServer {
  const s: McpServer = { ...input };
  const type = typeof s.type === 'string' ? s.type.toLowerCase() : '';
  const url = (s.serverUrl || s.url || s.httpUrl) as string | undefined;
  delete s.type;
  delete s.transport;
  delete s.httpUrl;
  if (url && (type === 'sse' || /\/sse\/?(\?.*)?$/.test(url))) {
    notes.push(`${url}: old SSE server, connected through the mcp-remote bridge.`);
    return { ...sseBridge(url, s.headers as Record<string, string>, plat), ...(s.env ? { env: s.env } : {}) };
  }
  if (url) {
    delete s.url;
    s.serverUrl = url;
    delete s.command;
    delete s.args;
  }
  if (s.envFile) {
    notes.push('"envFile" is not supported; copy the variables into "env".');
    delete s.envFile;
  }
  const fixed = windowsFix(s, plat);
  if (fixed) {
    notes.push(`"${s.command}" runs through "cmd /c" so Windows can start it.`);
    return fixed;
  }
  return s;
}

/**
 * Read whatever the user pasted: a Claude/Cursor/Antigravity config
 * ("mcpServers"), a VS Code config ("servers" or "mcp.servers"), a single
 * server object, a bare command line ("npx -y @upstash/context7-mcp"), a
 * "claude mcp add …" line, or a URL.
 */
export function importSnippet(text: string, plat: Platform = hostPlatform(), nameHint?: string): ImportResult {
  const t = text.trim();
  if (!t) throw new Error('Paste a config, a command or a URL.');
  const notes: string[] = [];
  let found: Record<string, McpServer> = {};
  if (t.startsWith('{') || t.startsWith('"')) {
    let data = parseLooseJson(t.startsWith('"') ? `{${t}}` : t) as Record<string, unknown>;
    if (data.mcp && typeof data.mcp === 'object') data = data.mcp as Record<string, unknown>;
    const block = (data.mcpServers || data.servers || data.context_servers) as Record<string, McpServer> | undefined;
    if (data.inputs) notes.push('VS Code "inputs" are not supported; type the real values in.');
    if (block && typeof block === 'object') found = { ...block };
    else if (data.command || data.url || data.serverUrl || data.httpUrl) found = { [nameHint || guessName(data as McpServer)]: data as McpServer };
    else {
      for (const [k, v] of Object.entries(data)) if (v && typeof v === 'object' && ((v as McpServer).command || (v as McpServer).url || (v as McpServer).serverUrl)) found[k] = v as McpServer;
    }
    if (!Object.keys(found).length) throw new Error('No MCP server found in this JSON.');
  } else if (/^https?:\/\//i.test(t)) {
    found = { [nameHint || nameFromUrl(t)]: { serverUrl: t } };
  } else {
    const line = t.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).join(' ').replace(/\s*[\\^`]\s+/g, ' ');
    const r = fromCommandLine(line);
    found = { [nameHint || r.name || guessName(r.server)]: r.server };
  }
  const servers: Record<string, McpServer> = {};
  for (const [name, s] of Object.entries(found)) {
    if (!s || typeof s !== 'object') continue;
    const clean = name.trim().replace(/\s+/g, '-');
    servers[clean] = convertServer(s, plat, notes);
  }
  return { servers, notes: [...new Set(notes)] };
}

// ─── Writes ───────────────────────────────────────────────────────────────

function load(file: string): Record<string, unknown> {
  const raw = readConfig(file);
  if (raw.error) throw new Error(`${file} is not valid JSON (${raw.error}). Fix or reset it first.`);
  return raw.data;
}

function save(file: string, data: Record<string, unknown>): void {
  if (!data.mcpServers || typeof data.mcpServers !== 'object') data.mcpServers = {};
  writeFileSafe(file, JSON.stringify(data, null, 2) + '\n');
}

export function addServers(t: Target, servers: Record<string, McpServer>, overwrite = false): string[] {
  const file = mcpFileFor(t);
  const data = load(file);
  const cur = { ...serversOf(data) };
  const added: string[] = [];
  for (const [name, s0] of Object.entries(servers)) {
    if (cur[name] && !overwrite) throw new Error(`A server named "${name}" already exists. Pick another name or delete it first.`);
    const s = { ...s0 };
    if (t.scope === 'workspace' && s.command && !s.cwd) s.cwd = t.workspace;
    cur[name] = s;
    added.push(name);
  }
  data.mcpServers = cur;
  save(file, data);
  return added;
}

/** Only files ARA lists may be edited. */
export function knownFile(file: string): boolean {
  const abs = path.resolve(file);
  return listMcp().some((f) => path.resolve(f.file) === abs);
}

export function updateServer(file: string, name: string, change: (s: McpServer) => McpServer | null): void {
  const data = load(file);
  const cur = { ...serversOf(data) };
  if (!cur[name]) throw new Error(`No server named "${name}".`);
  const next = change({ ...cur[name] });
  if (next === null) delete cur[name];
  else cur[name] = next;
  data.mcpServers = cur;
  save(file, data);
}

/** Project folder of a <ws>/.agents/mcp_config.json file, if it is one ARA lists. */
function workspaceOf(file: string): string | undefined {
  const abs = path.resolve(file);
  return listWorkspaces().find((w) => path.resolve(w, '.agents', 'mcp_config.json') === abs);
}

/** Set (add or replace) one server in a file. */
export function putServer(file: string, name: string, server: McpServer): void {
  const data = load(file);
  data.mcpServers = { ...serversOf(data), [name]: server };
  save(file, data);
}

export function applyFix(file: string, name: string | undefined, fix: string, plat: Platform = hostPlatform()): string {
  if (fix === 'init-file') {
    writeFileSafe(file, JSON.stringify({ mcpServers: {} }, null, 2) + '\n');
    return 'Wrote an empty server list.';
  }
  if (fix === 'convert-file') {
    const data = load(file);
    const notes: string[] = [];
    const converted: Record<string, McpServer> = {};
    const ws = workspaceOf(file);
    for (const [n, s] of Object.entries((data.servers as Record<string, McpServer>) || {})) {
      converted[n] = convertServer(s, plat, notes);
      if (ws && converted[n].command && !converted[n].cwd) converted[n].cwd = ws;
    }
    delete data.servers;
    delete data.inputs;
    data.mcpServers = { ...serversOf(data), ...converted };
    save(file, data);
    return `Converted ${Object.keys(converted).length} server(s).`;
  }
  if (fix === 'migrate-legacy') {
    const legacy = serversOf(readConfig(path.join(legacyRoot(), 'mcp_config.json')).data);
    const target = path.join(globalRoot(), 'mcp_config.json');
    const data = load(target);
    const cur = { ...serversOf(data) };
    let n = 0;
    for (const [k, v] of Object.entries(legacy)) {
      if (!cur[k]) {
        cur[k] = v;
        n++;
      }
    }
    data.mcpServers = cur;
    save(target, data);
    return `Copied ${n} server(s) to ${target}.`;
  }
  if (!name) throw new Error('Server name missing.');
  if (fix === 'set-cwd') {
    const ws = workspaceOf(file);
    if (!ws) throw new Error('Only project MCP files can use the project folder.');
    updateServer(file, name, (s) => ({ ...s, cwd: ws }));
    return `Runs in ${ws} now.`;
  }
  if (fix === 'win-shim') {
    updateServer(file, name, (s) => windowsFix(s, plat) || s);
    return 'Now runs through cmd /c.';
  }
  if (fix === 'sse-bridge') {
    updateServer(file, name, (s) => {
      const url = (s.serverUrl || s.url) as string;
      return { ...sseBridge(url, s.headers as Record<string, string>, plat), ...(s.env ? { env: s.env } : {}) };
    });
    return 'Now connects through mcp-remote.';
  }
  throw new Error(`Unknown fix "${fix}".`);
}

// ─── Test a server for real ───────────────────────────────────────────────

export interface McpTestResult {
  ok: boolean;
  ms: number;
  serverName?: string;
  serverVersion?: string;
  tools: { name: string; description: string }[];
  error?: string;
  log?: string;
}

const INIT = (id: number) => ({
  jsonrpc: '2.0',
  id,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'ara-gateway', version: '3' } },
});

function toolList(result: unknown): { name: string; description: string }[] {
  const tools = ((result as { tools?: unknown[] })?.tools || []) as { name?: string; description?: string }[];
  return tools.filter((t) => t && t.name).map((t) => ({ name: String(t.name), description: String(t.description || '').slice(0, 200) }));
}

function killTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

export function testStdio(s: McpServer, timeoutMs = 60_000): Promise<McpTestResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    let log = '';
    let buf = '';
    let done = false;
    let info: { name?: string; version?: string } = {};
    const tools: { name: string; description: string }[] = [];
    let child: ReturnType<typeof spawn>;
    const finish = (r: Partial<McpTestResult>) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      killTree(child?.pid);
      resolve({ ok: false, ms: Date.now() - started, tools, serverName: info.name, serverVersion: info.version, log: log.slice(-1500), ...r });
    };
    const timer = setTimeout(() => finish({ error: `No answer within ${Math.round(timeoutMs / 1000)} s.` }), timeoutMs);
    try {
      child = spawn(s.command as string, (s.args as string[]) || [], {
        cwd: (s.cwd as string) || undefined,
        env: { ...process.env, ...((s.env as Record<string, string>) || {}) },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        detached: process.platform !== 'win32',
      });
    } catch (e) {
      finish({ error: (e as Error).message });
      return;
    }
    const send = (m: unknown) => {
      try {
        child.stdin!.write(JSON.stringify(m) + '\n');
      } catch {
        /* closed */
      }
    };
    child.on('error', (e) => finish({ error: (e as NodeJS.ErrnoException).code === 'ENOENT' ? `Could not start "${s.command}" (not found).` : e.message }));
    child.on('close', (code) => finish({ error: `The server exited (code ${code}) before it answered.` }));
    child.stderr!.on('data', (d: Buffer) => {
      log += d.toString();
    });
    let cursor: string | undefined;
    let pages = 0;
    child.stdout!.on('data', (d: Buffer) => {
      buf += d.toString();
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let msg: { id?: number; result?: unknown; error?: { message?: string } };
        try {
          msg = JSON.parse(line);
        } catch {
          log += `[stdout] ${line}\n`;
          continue;
        }
        if (msg.error) {
          finish({ error: `Server error: ${msg.error.message || JSON.stringify(msg.error)}` });
          return;
        }
        if (msg.id === 1) {
          info = ((msg.result as { serverInfo?: typeof info })?.serverInfo || {}) as typeof info;
          send({ jsonrpc: '2.0', method: 'notifications/initialized' });
          send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
        } else if (typeof msg.id === 'number' && msg.id >= 2) {
          tools.push(...toolList(msg.result));
          cursor = (msg.result as { nextCursor?: string })?.nextCursor;
          if (cursor && ++pages < 10) send({ jsonrpc: '2.0', id: msg.id + 1, method: 'tools/list', params: { cursor } });
          else finish({ ok: true, error: undefined });
        }
      }
    });
    send(INIT(1));
  });
}

async function readRpc(res: Response, id: number): Promise<{ result?: unknown; error?: { message?: string } }> {
  const ct = res.headers.get('content-type') || '';
  const text = await res.text();
  if (ct.includes('text/event-stream')) {
    for (const block of text.split(/\n\n/)) {
      const data = block
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .join('\n');
      if (!data) continue;
      try {
        const m = JSON.parse(data);
        if (m.id === id) return m;
      } catch {
        /* keep looking */
      }
    }
    throw new Error('No answer in the event stream.');
  }
  return JSON.parse(text);
}

export async function testHttp(s: McpServer, timeoutMs = 20_000): Promise<McpTestResult> {
  const started = Date.now();
  const url = (s.serverUrl || s.url) as string;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...((s.headers as Record<string, string>) || {}),
  };
  const post = (body: unknown) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  try {
    const r1 = await post(INIT(1));
    if (r1.status === 401 || r1.status === 403) {
      return { ok: false, ms: Date.now() - started, tools: [], error: `HTTP ${r1.status}: the server wants a sign-in. Add an "Authorization" header (API key / token), or let Antigravity do the OAuth sign-in.` };
    }
    if (r1.status === 404 || r1.status === 405) {
      return { ok: false, ms: Date.now() - started, tools: [], error: `HTTP ${r1.status}: not a Streamable HTTP endpoint. Check the URL (often ends in /mcp); for old /sse servers use the bridge.` };
    }
    if (!r1.ok) return { ok: false, ms: Date.now() - started, tools: [], error: `HTTP ${r1.status}: ${(await r1.text()).slice(0, 200)}` };
    const sid = r1.headers.get('mcp-session-id');
    if (sid) headers['Mcp-Session-Id'] = sid;
    const init = await readRpc(r1, 1);
    if (init.error) return { ok: false, ms: Date.now() - started, tools: [], error: `Server error: ${init.error.message}` };
    const info = ((init.result as { serverInfo?: { name?: string; version?: string } })?.serverInfo || {}) as { name?: string; version?: string };
    headers['MCP-Protocol-Version'] = String((init.result as { protocolVersion?: string })?.protocolVersion || '2025-06-18');
    await post({ jsonrpc: '2.0', method: 'notifications/initialized' }).then((r) => r.text()).catch(() => undefined);
    const r2 = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const list = await readRpc(r2, 2);
    if (list.error) return { ok: false, ms: Date.now() - started, tools: [], serverName: info.name, error: `Server error: ${list.error.message}` };
    return { ok: true, ms: Date.now() - started, tools: toolList(list.result), serverName: info.name, serverVersion: info.version };
  } catch (e) {
    return { ok: false, ms: Date.now() - started, tools: [], error: (e as Error).message };
  }
}

export function testServer(s: McpServer, timeoutMs?: number): Promise<McpTestResult> {
  if (typeof s.command === 'string' && s.command.trim()) return testStdio(s, timeoutMs);
  if (typeof s.serverUrl === 'string' || typeof s.url === 'string') return testHttp(s, timeoutMs);
  return Promise.resolve({ ok: false, ms: 0, tools: [], error: 'Needs "command" or "serverUrl".' });
}

// ─── Ready-made servers ───────────────────────────────────────────────────

export interface McpPreset {
  id: string;
  label: string;
  description: string;
  /** Command line or URL; {FIELD} parts are filled from the fields. */
  template: string;
  fields?: { key: string; label: string; kind: 'arg' | 'env' | 'header'; placeholder?: string; secret?: boolean }[];
  needs?: string;
}

export const MCP_PRESETS: McpPreset[] = [
  { id: 'context7', label: 'Context7', description: 'Up-to-date docs and code examples for any library.', template: 'https://mcp.context7.com/mcp' },
  { id: 'playwright', label: 'Playwright', description: 'Drive a real browser: open pages, click, fill forms, take screenshots.', template: 'npx -y @playwright/mcp@latest', needs: 'Node.js' },
  { id: 'chrome-devtools', label: 'Chrome DevTools', description: 'Debug pages in Chrome: console, network, performance traces.', template: 'npx -y chrome-devtools-mcp@latest', needs: 'Node.js + Chrome' },
  {
    id: 'github',
    label: 'GitHub',
    description: 'Issues, pull requests, code search and repos (official remote server).',
    template: 'https://api.githubcopilot.com/mcp/',
    fields: [{ key: 'Authorization', label: 'GitHub token (ghp_… or github_pat_…)', kind: 'header', placeholder: 'ghp_…', secret: true }],
  },
  {
    id: 'filesystem',
    label: 'Filesystem',
    description: 'Read and write files in the folders you allow.',
    template: 'npx -y @modelcontextprotocol/server-filesystem {DIR}',
    fields: [{ key: 'DIR', label: 'Allowed folder', kind: 'arg', placeholder: 'E:\\Projects' }],
    needs: 'Node.js',
  },
  { id: 'memory', label: 'Memory', description: 'A knowledge graph the agent keeps between chats.', template: 'npx -y @modelcontextprotocol/server-memory', needs: 'Node.js' },
  { id: 'sequential-thinking', label: 'Sequential Thinking', description: 'Step-by-step reasoning tool for hard problems.', template: 'npx -y @modelcontextprotocol/server-sequential-thinking', needs: 'Node.js' },
  { id: 'fetch', label: 'Fetch', description: 'Fetch a web page and turn it into clean Markdown.', template: 'uvx mcp-server-fetch', needs: 'uv' },
  {
    id: 'brave-search',
    label: 'Brave Search',
    description: 'Web and news search with a free Brave API key.',
    template: 'npx -y @brave/brave-search-mcp-server',
    fields: [{ key: 'BRAVE_API_KEY', label: 'Brave API key', kind: 'env', secret: true }],
    needs: 'Node.js',
  },
  {
    id: 'firecrawl',
    label: 'Firecrawl',
    description: 'Scrape and crawl websites into Markdown.',
    template: 'npx -y firecrawl-mcp',
    fields: [{ key: 'FIRECRAWL_API_KEY', label: 'Firecrawl API key', kind: 'env', secret: true }],
    needs: 'Node.js',
  },
];

export function presetServer(id: string, values: Record<string, string>, plat: Platform = hostPlatform()): { name: string; server: McpServer } {
  const p = MCP_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown preset "${id}".`);
  let tpl = p.template;
  const env: Record<string, string> = {};
  const headers: Record<string, string> = {};
  for (const f of p.fields || []) {
    const v = (values[f.key] || '').trim();
    if (!v) throw new Error(`${f.label} is required.`);
    if (f.kind === 'arg') tpl = tpl.replace(`{${f.key}}`, /\s/.test(v) ? `"${v}"` : v);
    else if (f.kind === 'env') env[f.key] = v;
    else headers[f.key] = f.key === 'Authorization' && !/^(Bearer|Basic|token)\s/i.test(v) ? `Bearer ${v}` : v;
  }
  const { servers } = importSnippet(tpl, plat, p.id);
  const server = servers[p.id];
  if (Object.keys(env).length) server.env = { ...(server.env || {}), ...env };
  if (Object.keys(headers).length) server.headers = { ...(server.headers || {}), ...headers };
  return { name: p.id, server };
}
