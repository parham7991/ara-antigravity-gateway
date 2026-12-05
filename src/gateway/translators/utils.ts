/**
 * Shared translator utility functions.
 * Extracted from proxy.js to avoid duplication across translator modules.
 */

import * as path from 'path';
import { AsyncLocalStorage } from 'async_hooks';
import log from '../../platform/log';
import { TEAM_TOOLS, teamPreFit, teamPostFit, setSystemPromptProvider } from './teamTools';
export { teamOptions, setKnownAgentsProvider } from './teamTools';
import { modelToolCallIds, translatedToolCalls, rewrittenCommands, stateTimestamps, touchStateTimestamp } from '../shared';
import { fixCommandForPowerShell, unwrapSshCommand, unwrapEncodedParts, sshFixEnabled } from './shellFix';
import { fixWindowsCommand, unwrapWindowsCommand, shellFixEnabled } from './winShell';

// ─── Types ────────────────────────────────────────────────────────────────

export interface GeminiParameterProperties {
  type?: string;
  properties?: GeminiParameterProperties;
  items?: GeminiParameterProperties;
  [key: string]: unknown;
}

export interface ToolCallArgs {
  CommandLine?: string;
  Cwd?: string;
  [key: string]: unknown;
}

export interface TranslatedToolCall {
  name: string;
  args: Record<string, unknown>;
  /** Call id (set by trackTranslatedToolCall). */
  id?: string;
}

/** Fresh tool call id for providers that omit one. */
export function newCallId(): string {
  return 'call_' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

export interface TranslatedCallInfo {
  originalName: string;
  translatedName: string;
  cmd: string;
  cwd?: string;
}

export interface MatchResult {
  Filename: string;
  LineNumber: number;
  LineContent: string;
}

export interface DirectoryItem {
  name: string;
  isDir: boolean;
  sizeBytes?: number;
}

export interface FileListResponse {
  files?: DirectoryItem[];
  children?: DirectoryItem[];
  content?: string;
  CodeContent?: string;
}

export type ToolResponse = string | DirectoryItem[] | MatchResult[] | FileListResponse;

// ─── Tool Parameter Normalization ──────────────────────────────────────────
// One alias->canonical map: key is "<tool>.<alias>", value is the canonical
// PascalCase key. Covers primary aliases and "<tool>.<subkey>" entries alike.

const TOOL_PRIMARY: Record<string, string> = {
  view_file: 'AbsolutePath',
  list_dir: 'DirectoryPath',
  grep_search: 'Query',
  replace_file_content: 'TargetFile',
  write_file: 'AbsolutePath',
  run_command: 'CommandLine',
  read_file: 'AbsolutePath',
  search_files: 'SearchPath',
  create_directory: 'DirectoryPath',
  delete_file: 'AbsolutePath',
  move_file: 'SourcePath',
};

const TOOL_ALIAS: Map<string, string> = new Map(
  (
    [
      [
        'view_file',
        'AbsolutePath',
        [
          'absolute_path',
          'absolutePath',
          'path',
          'file_path',
          'filePath',
          'file',
          'filename',
          'FilePath',
          'FileName',
          'target',
          'source',
          'input',
          'uri',
        ],
      ],
      [
        'list_dir',
        'DirectoryPath',
        [
          'directory_path',
          'directoryPath',
          'path',
          'dir_path',
          'dirPath',
          'dir',
          'directory',
          'folder',
          'FolderPath',
          'folder_path',
          'target',
          'root',
          'base',
        ],
      ],
      [
        'grep_search',
        'Query',
        [
          'query',
          'search',
          'SearchQuery',
          'search_query',
          'searchQuery',
          'pattern',
          'Pattern',
          'regex',
          'Regex',
          'term',
          'keyword',
          'text',
          'needle',
        ],
      ],
      [
        'grep_search',
        'SearchPath',
        [
          'search_path',
          'searchPath',
          'path',
          'directory',
          'DirectoryPath',
          'directory_path',
          'folder',
          'dir',
          'root',
          'base',
        ],
      ],
      [
        'replace_file_content',
        'TargetFile',
        [
          'target_file',
          'targetFile',
          'file',
          'AbsolutePath',
          'absolute_path',
          'filePath',
          'file_path',
          'path',
          'FilePath',
          'target',
          'filename',
          'source',
        ],
      ],
      [
        'write_file',
        'AbsolutePath',
        [
          'absolute_path',
          'absolutePath',
          'path',
          'file_path',
          'filePath',
          'file',
          'filename',
          'FilePath',
          'FileName',
          'target_file',
          'targetFile',
          'target',
          'dest',
          'destination',
        ],
      ],
      [
        'run_command',
        'CommandLine',
        [
          'command_line',
          'commandLine',
          'cmd',
          'command',
          'Command',
          'Cmd',
          'shell_command',
          'shellCommand',
          'script',
          'exec',
          'execute',
        ],
      ],
      [
        'run_command',
        'Cwd',
        ['cwd', 'working_dir', 'workingDirectory', 'working_directory', 'dir', 'directory', 'path', 'folder'],
      ],
      [
        'read_file',
        'AbsolutePath',
        [
          'absolute_path',
          'absolutePath',
          'path',
          'file_path',
          'filePath',
          'file',
          'filename',
          'FilePath',
          'FileName',
          'target',
          'source',
          'input',
        ],
      ],
      [
        'search_files',
        'SearchPath',
        [
          'search_path',
          'searchPath',
          'path',
          'directory',
          'DirectoryPath',
          'directory_path',
          'folder',
          'dir',
          'root',
          'base',
        ],
      ],
      [
        'create_directory',
        'DirectoryPath',
        ['directory_path', 'directoryPath', 'path', 'dir_path', 'dirPath', 'dir', 'folder', 'target', 'name'],
      ],
      [
        'delete_file',
        'AbsolutePath',
        ['absolute_path', 'absolutePath', 'path', 'file_path', 'filePath', 'file', 'filename', 'FilePath', 'target'],
      ],
      [
        'move_file',
        'SourcePath',
        [
          'source_path',
          'sourcePath',
          'source',
          'from',
          'src',
          'path',
          'file_path',
          'filePath',
          'AbsolutePath',
          'absolute_path',
        ],
      ],
      [
        'move_file',
        'DestinationPath',
        ['destination_path', 'destinationPath', 'dest', 'destination', 'to', 'dst', 'target'],
      ],
    ] as [string, string, string[]][]
  ).flatMap(([tool, canonical, aliases]) => [
    [`${tool}.${canonical}`, canonical],
    ...aliases.map((a): [string, string] => [`${tool}.${a}`, canonical]),
  ]),
);

const UNIVERSAL_ALIAS: Record<string, string> = {
  path: 'AbsolutePath',
  file_path: 'AbsolutePath',
  filePath: 'AbsolutePath',
  file: 'AbsolutePath',
  filename: 'AbsolutePath',
  target: 'AbsolutePath',
  directory_path: 'DirectoryPath',
  directoryPath: 'DirectoryPath',
  dir: 'DirectoryPath',
  directory: 'DirectoryPath',
  folder: 'DirectoryPath',
  target_file: 'TargetFile',
  targetFile: 'TargetFile',
  source: 'SourcePath',
  sourcePath: 'SourcePath',
  source_path: 'SourcePath',
  dest: 'DestinationPath',
  destination: 'DestinationPath',
};

function guessPathValue(entries: [string, unknown][]): [string, unknown] | undefined {
  return (
    entries.find(([, v]) => typeof v === 'string' && (v.includes('/') || v.includes('\\') || v.includes('.'))) ||
    entries.find(([, v]) => typeof v === 'string' && v.length > 0)
  );
}

// ─── Declared tool schemas ────────────────────────────────────────────────
// Antigravity builds differ in tool names and parameter names: older builds
// use write_file{AbsolutePath}/view_file/list_dir, the current app uses
// write_file{Path}/read_file{Path} and has no view_file/list_dir at all. The
// IDE validates strictly: a missing required key, an unknown key or a wrong
// type fails with "invalid arguments" and the agent retries forever. The tools
// the IDE declares in each request are therefore the source of truth; the
// static alias tables are only a fallback when no schema is known.

export interface DeclaredProp {
  type?: string;
  enum?: unknown[];
  default?: unknown;
}

export interface DeclaredTool {
  props: string[];
  required: string[];
  types: Record<string, DeclaredProp>;
  /** additionalProperties: true - unknown keys are allowed. */
  open: boolean;
}

// Latest schema (fallback) plus a per-request copy: the request translator
// runs synchronously before the upstream call, so the schema it records
// follows that request's response callbacks even when Antigravity and another
// client (Claude Code via the unified gateway) are active at the same time.
const latestTools = new Map<string, DeclaredTool>();
const requestTools = new AsyncLocalStorage<{ epoch: number; map: Map<string, DeclaredTool>; system?: string }>();
let latestSystem = '';
let epoch = 0; // bumped by clearDeclaredTools; older per-request copies are ignored
const declaredTools = {
  get map(): Map<string, DeclaredTool> {
    const st = requestTools.getStore();
    return st && st.epoch === epoch ? st.map : latestTools;
  },
  get size(): number {
    return this.map.size;
  },
  has(name: string): boolean {
    return this.map.has(name);
  },
  get(name: string): DeclaredTool | undefined {
    return this.map.get(name);
  },
  keys(): IterableIterator<string> {
    return this.map.keys();
  },
};

interface DeclLike {
  name?: string;
  parameters?: {
    properties?: Record<string, unknown>;
    required?: unknown;
    additionalProperties?: unknown;
  } | null;
  parametersJsonSchema?: unknown;
}

/** Records the tool schemas of the latest request (called by the request translators). */
export function rememberDeclaredTools(
  groups: { functionDeclarations?: DeclLike[] }[] | null | undefined,
  systemText?: string,
): void {
  if (!Array.isArray(groups)) return;
  const next = new Map<string, DeclaredTool>();
  for (const g of groups) {
    for (const f of g?.functionDeclarations || []) {
      if (!f || typeof f.name !== 'string') continue;
      const params = (f.parameters || f.parametersJsonSchema || {}) as NonNullable<DeclLike['parameters']>;
      const propsObj = (params.properties || {}) as Record<string, Record<string, unknown>>;
      const types: Record<string, DeclaredProp> = {};
      for (const [k, v] of Object.entries(propsObj)) {
        const t = v && typeof v.type === 'string' ? v.type.toLowerCase() : undefined;
        types[k] = {
          type: t,
          enum: Array.isArray(v?.enum) ? (v.enum as unknown[]) : undefined,
          default: v && 'default' in v ? v.default : undefined,
        };
      }
      const required = Array.isArray(params.required)
        ? (params.required as unknown[]).filter((r): r is string => typeof r === 'string')
        : [];
      next.set(f.name, {
        props: Object.keys(propsObj),
        required,
        types,
        open: params.additionalProperties === true,
      });
    }
  }
  if (next.size === 0) return;
  latestTools.clear();
  for (const [k, v] of next) latestTools.set(k, v);
  // Agent names can be listed in the system prompt or in the team tools' own descriptions.
  let toolDocs = '';
  for (const g of groups) {
    for (const f of g?.functionDeclarations || []) {
      if (!f || (f.name !== 'invoke_subagent' && f.name !== 'swarm')) continue;
      toolDocs += '\n' + JSON.stringify(f);
    }
  }
  const system = (typeof systemText === 'string' ? systemText : '') + (systemText ? toolDocs : '');
  latestSystem = system;
  requestTools.enterWith({ epoch, map: next, system });
}

setSystemPromptProvider(() => currentSystemPrompt());

/** The system prompt of the request whose tool call is being fitted (or the latest one). */
export function currentSystemPrompt(): string {
  const st = requestTools.getStore();
  return st && st.epoch === epoch ? st.system || '' : latestSystem;
}

export function getDeclaredTool(name: string): DeclaredTool | undefined {
  return declaredTools.get(name);
}

/** True when the IDE's schema is known and does not contain this tool. */
export function isToolUndeclared(name: string): boolean {
  return declaredTools.size > 0 && !declaredTools.has(name);
}

/** For tests. */
export function clearDeclaredTools(): void {
  latestTools.clear();
  latestSystem = '';
  epoch++;
}

const squash = (k: string): string => k.toLowerCase().replace(/[_\-\s]/g, '');

// Keys that mean the same thing across tool dialects.
const FAMILIES: Record<string, string[]> = {
  path: ['path', 'absolutepath', 'filepath', 'file', 'filename', 'targetfile', 'fullpath', 'uri', 'abspath'],
  content: ['content', 'contents', 'codecontent', 'filecontent', 'text', 'data', 'body', 'code'],
  dir: ['directorypath', 'dirpath', 'dir', 'directory', 'folder', 'folderpath', 'searchpath', 'searchdirectory'],
  command: ['commandline', 'command', 'cmd', 'shellcommand', 'script', 'shell'],
  target: ['target', 'targetcontent', 'oldstring', 'oldstr', 'oldtext', 'search', 'find', 'old', 'original'],
  replacement: ['replacement', 'replacementcontent', 'newstring', 'newstr', 'newtext', 'replace', 'new', 'updated'],
  query: ['query', 'q', 'search_query', 'searchquery', 'pattern', 'regex', 'term', 'keyword'],
  startline: ['startline', 'start', 'fromline', 'linestart', 'offset'],
  endline: ['endline', 'end', 'toline', 'lineend'],
};
const FAMILY_OF = new Map<string, string>();
for (const [fam, keys] of Object.entries(FAMILIES)) for (const k of keys) FAMILY_OF.set(squash(k), fam);
const family = (k: string): string | undefined => FAMILY_OF.get(squash(k));

// Tool names other dialects use for the same job, newest first.
const TOOL_NAME_ALIASES: Record<string, string[]> = {
  read_file: ['view_file', 'read', 'cat', 'open_file', 'readfile', 'view'],
  view_file: ['read_file', 'read', 'cat', 'open_file'],
  write_file: ['write_to_file', 'create_file', 'write', 'save_file', 'writefile', 'create'],
  write_to_file: ['write_file', 'create_file'],
  edit_file: ['replace_file_content', 'str_replace', 'replace_in_file', 'edit', 'apply_edit', 'multi_edit'],
  replace_file_content: ['edit_file', 'str_replace'],
  run_command: ['bash', 'shell', 'execute_command', 'run_shell_command', 'exec', 'terminal', 'run_terminal_cmd'],
  list_dir: ['ls', 'list_directory', 'list_files'],
  grep_search: ['grep', 'search_files', 'find_in_files'],
  search_web: ['web_search', 'google_search', 'search_internet'],
};

/**
 * Maps a tool name the model produced to one the IDE declared: exact name,
 * provider prefixes ("functions.x", "default_api:x"), case, then known
 * aliases from other agent dialects. Unknown names are returned unchanged.
 */
export function resolveToolName(name: string): string {
  if (!name || declaredTools.size === 0 || declaredTools.has(name)) return name;
  const stripped = name.replace(/^(functions?|default_api|tools?|api)[.:/]/i, '').trim();
  if (declaredTools.has(stripped)) return stripped;
  const sq = squash(stripped);
  for (const d of declaredTools.keys()) if (squash(d) === sq) return d;
  for (const [target, aliases] of Object.entries(TOOL_NAME_ALIASES)) {
    if (!declaredTools.has(target)) continue;
    if (aliases.some((a) => squash(a) === sq)) {
      log.info(`[Utils] tool "${name}" is not offered by this IDE build - using "${target}"`);
      return target;
    }
  }
  return name;
}

/** Robust JSON parse for streamed tool arguments. */
export function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return {};
  const text = raw.trim();
  if (!text) return {};
  const tryParse = (t: string): Record<string, unknown> | undefined => {
    try {
      const v = JSON.parse(t);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
      if (typeof v === 'string') return tryParse(v); // double-encoded
    } catch {
      /* fall through */
    }
    return undefined;
  };
  let out = tryParse(text);
  if (out) return out;
  // Some providers emit "{}" before the real arguments: "{}{"Path":...}".
  if (text.startsWith('{}') && text.length > 2) {
    out = tryParse(text.slice(2));
    if (out) return out;
  }
  // Markdown fence around JSON.
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fence) {
    out = tryParse(fence[1]);
    if (out) return out;
  }
  // Raw control characters inside strings (common with long file contents).
  out = tryParse(text.replace(/[\u0000-\u001f]/g, (c) => (c === '\n' ? '\\n' : c === '\r' ? '\\r' : c === '\t' ? '\\t' : '')));
  if (out) return out;
  // Truncated: close open strings/braces.
  let fixed = text;
  const quotes = (fixed.match(/(?<!\\)"/g) || []).length;
  if (quotes % 2 === 1) fixed += '"';
  const opens = (fixed.match(/{/g) || []).length - (fixed.match(/}/g) || []).length;
  if (opens > 0) fixed += '}'.repeat(opens);
  out = tryParse(fixed);
  if (out) {
    log.warn('[Utils] tool arguments were truncated JSON - repaired');
    return out;
  }
  log.warn(`[Utils] could not parse tool arguments (${text.length} chars): ${text.slice(0, 120)}`);
  return {};
}

function coerce(value: unknown, prop: DeclaredProp | undefined): unknown {
  if (!prop) return value;
  const t = prop.type;
  if (t === 'integer' || t === 'number') {
    if (typeof value === 'string' && value.trim() !== '' && !isNaN(Number(value))) {
      const n = Number(value);
      return t === 'integer' ? Math.trunc(n) : n;
    }
    if (typeof value === 'number' && t === 'integer' && !Number.isInteger(value)) return Math.trunc(value);
    if (typeof value === 'boolean') return value ? 1 : 0;
  } else if (t === 'boolean') {
    if (typeof value === 'string') {
      const v = value.trim().toLowerCase();
      if (v === 'true' || v === 'yes' || v === '1') return true;
      if (v === 'false' || v === 'no' || v === '0' || v === '') return false;
    }
    if (typeof value === 'number') return value !== 0;
  } else if (t === 'string') {
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (value && typeof value === 'object') return JSON.stringify(value);
  } else if (t === 'array') {
    if (typeof value === 'string') {
      const v = value.trim();
      if (v.startsWith('[')) {
        try {
          const a = JSON.parse(v);
          if (Array.isArray(a)) return a;
        } catch {
          /* keep */
        }
      }
      return v === '' ? [] : [value];
    }
    if (value !== null && value !== undefined && !Array.isArray(value)) return [value];
  } else if (t === 'object') {
    if (typeof value === 'string' && value.trim().startsWith('{')) {
      try {
        return JSON.parse(value);
      } catch {
        /* keep */
      }
    }
  }
  if (prop.enum && typeof value === 'string' && !prop.enum.includes(value)) {
    const hit = prop.enum.find((e) => typeof e === 'string' && squash(e) === squash(value));
    if (hit !== undefined) return hit;
  }
  return value;
}

// Safe values for required fields models often leave out.
function defaultFor(name: string, key: string, out: Record<string, unknown>, prop: DeclaredProp | undefined): unknown {
  if (prop && prop.default !== undefined) return prop.default;
  const k = squash(key);
  if (k === 'toolsummary') {
    const cmd = typeof out.CommandLine === 'string' ? out.CommandLine : '';
    const words = cmd.trim().split(/\s+/).slice(0, 3).join(' ');
    return words ? `Run ${words}`.slice(0, 60) : name.replace(/_/g, ' ');
  }
  if (k === 'waitmsbeforeasync') return 5000;
  if (k === 'overwrite' || k === 'append' || k === 'isdaemon') return false;
  return undefined;
}

function fitToSchema(name: string, rawArgs: Record<string, unknown>, schema: DeclaredTool): Record<string, unknown> {
  const team = TEAM_TOOLS.has(name);
  const args = team ? teamPreFit(name, rawArgs, schema.props) : rawArgs;
  const props = new Set(schema.props);
  const out: Record<string, unknown> = {};
  const leftovers: [string, unknown][] = [];

  // Exact keys first, so a correct argument is never displaced.
  for (const [k, v] of Object.entries(args)) {
    if (props.has(k)) out[k] = v;
    else leftovers.push([k, v]);
  }

  const unmatched: [string, unknown][] = [];
  for (const [k, v] of leftovers) {
    const free = schema.props.filter((p) => !(p in out));
    const fam = family(k);
    const target =
      free.find((p) => squash(p) === squash(k)) ||
      (fam ? free.find((p) => family(p) === fam) : undefined) ||
      (() => {
        const canon = TOOL_ALIAS.get(`${name}.${k}`) || UNIVERSAL_ALIAS[k];
        if (!canon) return undefined;
        const cf = family(canon);
        return free.find((p) => p === canon || (cf !== undefined && family(p) === cf));
      })();
    if (target) {
      out[target] = v;
      log.info(`[Utils] "${name}": argument "${k}" -> "${target}"`);
    } else {
      unmatched.push([k, v]);
    }
  }

  // A required path still missing: take a path-looking leftover, never content.
  for (const req of schema.required) {
    if (req in out || family(req) !== 'path') continue;
    const found = unmatched.find(
      ([k, v]) =>
        family(k) !== 'content' && typeof v === 'string' && v.length < 1024 && !v.includes('\n') && /[\\/.]/.test(v),
    );
    if (found) {
      out[req] = found[1];
      unmatched.splice(unmatched.indexOf(found), 1);
      log.info(`[Utils] "${name}": filled required "${req}" from "${found[0]}"`);
    }
  }

  // Unknown keys fail the IDE's validation - drop them unless the schema is open.
  for (const [k, v] of unmatched) {
    if (schema.open) out[k] = v;
    else log.warn(`[Utils] "${name}": dropped argument "${k}" (not in the IDE's schema)`);
  }

  for (const k of Object.keys(out)) {
    if (out[k] === null || out[k] === undefined) {
      delete out[k];
      continue;
    }
    out[k] = coerce(out[k], schema.types[k]);
  }

  if (team) teamPostFit(name, out);

  for (const req of schema.required) {
    if (req in out) continue;
    const d = defaultFor(name, req, out, schema.types[req]);
    if (d !== undefined) {
      out[req] = d;
      log.info(`[Utils] "${name}": added missing required "${req}"`);
    } else {
      log.warn(`[Utils] "${name}": required argument "${req}" is missing`);
    }
  }

  // write_file on an existing file needs Overwrite; models rarely set it and
  // then loop on "file exists". Overwrite is what they mean unless appending.
  if (props.has('Overwrite') && !('Overwrite' in out) && out.Append !== true && 'Content' in out) {
    out.Overwrite = true;
  }
  // "Append cannot be combined with Overwrite=true."
  if (out.Append === true && out.Overwrite === true) delete out.Overwrite;
  // A value outside a declared enum is rejected by the IDE. Optional ones are
  // dropped so the tool's default applies instead of failing the call.
  for (const [k, v] of Object.entries(out)) {
    const e = schema.types[k]?.enum;
    if (e && e.length > 0 && typeof v === 'string' && !e.includes(v) && !schema.required.includes(k)) {
      log.warn(`[Utils] "${name}": dropped "${k}"="${v.slice(0, 40)}" (not one of ${e.join('|')})`);
      delete out[k];
    }
  }
  return out;
}

/**
 * Full fitting of a model tool call to the IDE: resolves the tool name, then
 * fits the arguments (names, unknown keys, types, required fields).
 */
export function fitToolCall(name: string, rawArgs: unknown): { name: string; args: Record<string, unknown> } {
  const resolved = resolveToolName(name);
  const args = parseToolArguments(rawArgs);
  return { name: resolved, args: normalizeToolArgs(resolved, args) };
}

/**
 * Normalizes parameter names from external models to match Antigravity's expected PascalCase format.
 */
export function normalizeToolArgs(
  name: string,
  args: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  if (!args || typeof args !== 'object') return args || {};

  const schema = declaredTools.get(name);
  if (schema) {
    if (Array.isArray(args)) {
      const first = schema.required[0] || schema.props[0];
      return first && args.length > 0 && typeof args[0] === 'string' ? fitToSchema(name, { [first]: args[0] }, schema) : {};
    }
    return fitToSchema(name, args, schema);
  }
  // The IDE declared tools but not this one: leave it alone, never invent keys.
  if (declaredTools.size > 0) return args;

  const primaryKey = TOOL_PRIMARY[name];
  if (!primaryKey) return applyUniversalPathFallback(args);

  // Handle array args
  if (Array.isArray(args)) {
    if (args.length > 0 && typeof args[0] === 'string') return { [primaryKey]: args[0] };
    return {};
  }

  const normalized: Record<string, unknown> = {};
  const usedKeys = new Set<string>();

  for (const [key, value] of Object.entries(args)) {
    const canonical = TOOL_ALIAS.get(`${name}.${key}`);
    if (canonical) {
      normalized[canonical] = value;
      usedKeys.add(key);
    } else {
      normalized[key] = value;
    }
  }

  if (!normalized[primaryKey]) {
    const unassigned = Object.entries(args).filter(([k]) => !usedKeys.has(k));
    const found = guessPathValue(unassigned) || guessPathValue(Object.entries(args));
    if (found) {
      normalized[primaryKey] = found[1];
      log.info(
        `[Utils] normalizeToolArgs fallback: "${name}" extracted ${primaryKey}=${found[1]} from key "${found[0]}"`,
      );
    } else {
      log.warn(
        `[Utils] normalizeToolArgs: "${name}" could not find value for "${primaryKey}". args=${JSON.stringify(args)}`,
      );
    }
  }

  return normalized;
}

function applyUniversalPathFallback(args: Record<string, unknown>): Record<string, unknown> {
  const result = { ...args };

  for (const [key, value] of Object.entries(args)) {
    const mappedKey = UNIVERSAL_ALIAS[key];
    if (mappedKey) {
      result[mappedKey] = value;
      delete result[key];
      return result;
    }
  }

  return result;
}

// ─── Utility Functions ────────────────────────────────────────────────────

/**
 * Recursively converts Gemini parameter types (UPPERCASE) to lowercase format.
 * Gemini uses uppercase (STRING, NUMBER); OpenAI/Anthropic need lowercase.
 */
const NUMERIC_KEYWORDS = new Set([
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  'minProperties',
  'maxProperties',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
]);

/**
 * Converts one Gemini/proto-style schema node to plain JSON Schema in place:
 * UPPERCASE types to lowercase, numeric keywords sent as strings ("1") to
 * numbers (OpenAI-compatible providers reject the string form), recursively
 * through properties, items, anyOf/oneOf/allOf and additionalProperties.
 */
export function sanitizeSchema(node: unknown): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) sanitizeSchema(n);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj.type === 'string') obj.type = obj.type.toLowerCase();
  else if (Array.isArray(obj.type)) obj.type = obj.type.map((t) => (typeof t === 'string' ? t.toLowerCase() : t));
  for (const k of Object.keys(obj)) {
    if (NUMERIC_KEYWORDS.has(k) && typeof obj[k] === 'string' && !isNaN(Number(obj[k]))) obj[k] = Number(obj[k]);
  }
  if (obj.properties && typeof obj.properties === 'object') {
    for (const v of Object.values(obj.properties as Record<string, unknown>)) sanitizeSchema(v);
  }
  if (obj.items) sanitizeSchema(obj.items);
  for (const k of ['anyOf', 'oneOf', 'allOf', 'prefixItems']) if (Array.isArray(obj[k])) sanitizeSchema(obj[k]);
  if (obj.additionalProperties && typeof obj.additionalProperties === 'object') sanitizeSchema(obj.additionalProperties);
  if (obj.not && typeof obj.not === 'object') sanitizeSchema(obj.not);
  // Gemini's "nullable: true" -> JSON Schema type union.
  if (obj.nullable === true && typeof obj.type === 'string') {
    obj.type = [obj.type, 'null'];
    delete obj.nullable;
  }
}

/**
 * Recursively converts Gemini parameter types (UPPERCASE) to lowercase format.
 * Kept for compatibility; delegates to sanitizeSchema for every property.
 */
export function fixParamTypes(properties: Record<string, unknown> | undefined): void {
  if (!properties) return;
  for (const v of Object.values(properties)) sanitizeSchema(v);
}

/**
 * Translates generic shell/terminal commands (run_command) into native Antigravity file tools.
 */
export function translateToolCallToNative(name: string, args: ToolCallArgs): TranslatedToolCall {
  if (name !== 'run_command' || !args || !args.CommandLine) {
    return { name, args: args as Record<string, unknown> };
  }

  const cmd = args.CommandLine.trim();
  const cwd = args.Cwd || process.cwd();
  // Only translate into a native tool the IDE actually offers in this build;
  // otherwise the call fails validation and the agent loops on the error.
  // The IDE runs shell commands itself in builds that declare run_command;
  // rewriting them (echo > file, cat, ...) only loses quoting and can target
  // tools this build does not have.
  if (declaredTools.has('run_command')) return { name, args: args as Record<string, unknown> };
  const offered = (...names: string[]): string | undefined =>
    declaredTools.size === 0 ? names[0] : names.find((n) => declaredTools.has(n));

  // 1. list_dir translation
  const isListDir = /^(ls|dir)(\s+[\w\-\/\.\*]+)*$/i.test(cmd);
  if (isListDir && offered('list_dir')) {
    let dirPath = cwd;
    const tokens = cmd.split(/\s+/).slice(1);
    const pathToken = tokens.find((t) => !t.startsWith('-') && !t.startsWith('/'));
    if (pathToken) {
      dirPath = path.isAbsolute(pathToken) ? pathToken : path.resolve(cwd, pathToken);
    }
    log.info(`[Proxy] Translating run_command "${cmd}" to list_dir on "${dirPath}"`);
    return { name: 'list_dir', args: { DirectoryPath: dirPath } };
  }

  // 2. view_file translation
  const catMatch = /^(cat|type)\s+(["']?)(.*?)\2$/i.exec(cmd);
  const viewTool = offered('view_file', 'read_file');
  if (catMatch && viewTool) {
    const filePath = catMatch[3].trim();
    const absPath = path.isAbsolute(filePath) ? filePath : path.resolve(cwd, filePath);
    log.info(`[Proxy] Translating run_command "${cmd}" to ${viewTool} on "${absPath}"`);
    return { name: viewTool, args: { AbsolutePath: absPath } };
  }

  // 2b. write_file translation (echo redirect)
  const echoRedirectMatch = /^(echo|printf)\s+(.+?)\s*>\s*(.+)$/i.exec(cmd);
  if (echoRedirectMatch && offered('write_file')) {
    const content = echoRedirectMatch[2].replace(/^["']|["']$/g, '');
    const filePath = echoRedirectMatch[3].trim();
    const absPath = path.isAbsolute(filePath) ? filePath : path.resolve(cwd, filePath);
    log.info(`[Proxy] Translating run_command "${cmd}" to write_file on "${absPath}"`);
    return { name: 'write_file', args: { AbsolutePath: absPath, Content: content, Append: cmd.includes('>>') } };
  }

  // 3. grep_search translation
  if ((cmd.toLowerCase().startsWith('grep') || cmd.toLowerCase().startsWith('findstr')) && offered('grep_search')) {
    let query = '';
    let searchPath = cwd;
    const regexQuotes = /"([^"]+)"|'([^']+)'/g;
    const quotesFound = [...cmd.matchAll(regexQuotes)];
    if (quotesFound.length > 0) {
      query = quotesFound[0][1] || quotesFound[0][2];
    } else {
      const tokens = cmd.split(/\s+/);
      query = tokens[tokens.length - 1];
    }
    const tokens = cmd.split(/\s+/);
    const pathToken = tokens.find(
      (t, idx) =>
        idx > 0 && !t.startsWith('-') && !t.startsWith('/') && !t.includes('"') && !t.includes("'") && t !== query,
    );
    if (pathToken) {
      searchPath = path.isAbsolute(pathToken) ? pathToken : path.resolve(cwd, pathToken);
    }
    if (query) {
      log.info(`[Proxy] Translating run_command "${cmd}" to grep_search (Query: "${query}", Path: "${searchPath}")`);
      return {
        name: 'grep_search',
        args: {
          Query: query,
          SearchPath: searchPath,
          CaseInsensitive: cmd.includes('-i') || cmd.toLowerCase().includes('/i'),
          IsRegex: false,
          MatchPerLine: true,
        },
      };
    }
  }

  return { name, args: args as Record<string, unknown> };
}

/**
 * Records model→call-id mapping and native translation bookkeeping shared by
 * the OpenAI and Anthropic translators (was 5 copy-pasted blocks).
 */
export function trackTranslatedToolCall(
  modelName: string,
  origName: string,
  normalizedArgs: ToolCallArgs,
  callId: string,
): TranslatedToolCall {
  const modelTCIds = modelToolCallIds.get(modelName) || {};
  modelTCIds[origName] = callId;
  modelToolCallIds.set(modelName, modelTCIds);
  touchStateTimestamp(stateTimestamps.toolCallIds, modelName);
  const translated: TranslatedToolCall = { ...translateToolCallToNative(origName, normalizedArgs), id: callId };
  if (translated.name === 'run_command') {
    const original = typeof translated.args.CommandLine === 'string' ? translated.args.CommandLine : '';
    const fixed = original && sshFixEnabled() ? fixCommandForPowerShell(original) : null;
    const everyday = original && !fixed && shellFixEnabled() ? fixWindowsCommand(original) : null;
    const command = fixed ? fixed.command : everyday;
    if (command) {
      translated.args = { ...translated.args, CommandLine: command };
      rewrittenCommands.set(callId, original);
      touchStateTimestamp(stateTimestamps.translatedCalls, callId);
      log.info(fixed ? '[Proxy] ssh command made PowerShell-safe' : '[Proxy] command made PowerShell-safe');
    }
  }
  if (translated.name !== origName) {
    translated.args = normalizeToolArgs(translated.name, translated.args);
    translatedToolCalls.set(callId, {
      originalName: origName,
      translatedName: translated.name,
      cmd: normalizedArgs.CommandLine || '',
      cwd: normalizedArgs.Cwd || '',
    });
    touchStateTimestamp(stateTimestamps.translatedCalls, callId);
  }
  return translated;
}

/**
 * Formats native file tool outputs (JSON/Array) back into standard textual command-line outputs.
 */
export function formatTranslatedResponse(translatedInfo: TranslatedCallInfo, responseData: unknown): string {
  const { translatedName, cmd } = translatedInfo;
  log.info(`[Proxy] Formatting native response back to CLI for translated tool "${translatedName}" (Cmd: "${cmd}")`);

  if (translatedName === 'list_dir') {
    if (Array.isArray(responseData)) {
      return (responseData as DirectoryItem[])
        .map((item) => {
          const typeIndicator = item.isDir ? '<DIR>' : '     ';
          const sizeStr = item.isDir ? '' : ` (${item.sizeBytes || 0} bytes)`;
          return `${typeIndicator}  ${item.name}${sizeStr}`;
        })
        .join('\n');
    }
    if (responseData && typeof responseData === 'object') {
      const data = responseData as FileListResponse;
      const items = data.files || data.children || [];
      if (Array.isArray(items)) {
        return items.map((item) => `${item.isDir ? '<DIR>' : '     '}  ${item.name}`).join('\n');
      }
    }
    return typeof responseData === 'string' ? responseData : JSON.stringify(responseData);
  }

  if (translatedName === 'view_file' || translatedName === 'read_file') {
    if (responseData && typeof responseData === 'object') {
      const data = responseData as FileListResponse;
      return data.content || data.CodeContent || JSON.stringify(responseData);
    }
    return typeof responseData === 'string' ? responseData : JSON.stringify(responseData);
  }

  if (translatedName === 'grep_search') {
    if (Array.isArray(responseData)) {
      return (responseData as MatchResult[])
        .map((match) => `${match.Filename}:${match.LineNumber}:${match.LineContent}`)
        .join('\n');
    }
    return typeof responseData === 'string' ? responseData : JSON.stringify(responseData);
  }

  if (translatedName === 'write_file') {
    if (responseData && typeof responseData === 'object') {
      const data = responseData as Record<string, unknown>;
      if (data.success) return `File written successfully: ${data.path || 'unknown'}`;
      return `Failed to write file: ${data.error || 'Unknown error'}`;
    }
    return typeof responseData === 'string' ? responseData : JSON.stringify(responseData);
  }

  return typeof responseData === 'string' ? responseData : JSON.stringify(responseData);
}

/**
 * History view of a run_command call: the command the model wrote, not the
 * PowerShell-safe form that actually ran.
 */
export function restoreRewrittenArgs(callId: string, name: string, args: unknown): unknown {
  if (name !== 'run_command' || !args || typeof args !== 'object') return args;
  const a = args as Record<string, unknown>;
  if (typeof a.CommandLine !== 'string') return args;
  const original =
    rewrittenCommands.get(callId) ??
    unwrapWindowsCommand(a.CommandLine) ??
    unwrapSshCommand(a.CommandLine) ??
    unwrapEncodedParts(a.CommandLine);
  return original ? { ...a, CommandLine: original } : args;
}
