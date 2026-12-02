/**
 * Shared translator utility functions.
 * Extracted from proxy.js to avoid duplication across translator modules.
 */

import * as path from 'path';
import log from '../../platform/log';
import { modelToolCallIds, translatedToolCalls, stateTimestamps, touchStateTimestamp } from '../shared';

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
// Antigravity versions differ in their tool parameter names: older builds use
// write_file{AbsolutePath}, newer ones write_file{Path}, read_file{Path}, and
// there is no view_file/list_dir at all. The tools the IDE declares in each
// request are the source of truth, so arguments are fitted to that schema
// whenever it is known; the static alias tables are only a fallback.

export interface DeclaredTool {
  props: string[];
  required: string[];
}

const declaredTools = new Map<string, DeclaredTool>();

interface DeclLike {
  name?: string;
  parameters?: { properties?: Record<string, unknown>; required?: unknown } | null;
}

/** Records the tool schemas of the latest request (called by the request translators). */
export function rememberDeclaredTools(groups: { functionDeclarations?: DeclLike[] }[] | null | undefined): void {
  if (!Array.isArray(groups)) return;
  const next = new Map<string, DeclaredTool>();
  for (const g of groups) {
    for (const f of g?.functionDeclarations || []) {
      if (!f || typeof f.name !== 'string') continue;
      const props = Object.keys(f.parameters?.properties || {});
      const required = Array.isArray(f.parameters?.required)
        ? (f.parameters!.required as unknown[]).filter((r): r is string => typeof r === 'string')
        : [];
      next.set(f.name, { props, required });
    }
  }
  if (next.size === 0) return;
  declaredTools.clear();
  for (const [k, v] of next) declaredTools.set(k, v);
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
  declaredTools.clear();
}

const squash = (k: string): string => k.toLowerCase().replace(/[_\-\s]/g, '');

// Keys that all mean "the file this tool works on".
const PATH_FAMILY = new Set([
  'path',
  'absolutepath',
  'filepath',
  'file',
  'filename',
  'targetfile',
  'target_file',
  'fullpath',
  'uri',
]);
// Keys that all mean "the text to write".
const CONTENT_FAMILY = new Set(['content', 'contents', 'codecontent', 'text', 'data', 'body', 'filecontent']);
const DIR_FAMILY = new Set(['directorypath', 'dirpath', 'dir', 'directory', 'folder', 'folderpath', 'searchpath']);

function family(k: string): string | undefined {
  const q = squash(k);
  if (PATH_FAMILY.has(q)) return 'path';
  if (CONTENT_FAMILY.has(q)) return 'content';
  if (DIR_FAMILY.has(q)) return 'dir';
  return undefined;
}

function fitToSchema(name: string, args: Record<string, unknown>, schema: DeclaredTool): Record<string, unknown> {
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
    const target =
      free.find((p) => squash(p) === squash(k)) ||
      (family(k) ? free.find((p) => family(p) === family(k)) : undefined) ||
      (() => {
        const canon = TOOL_ALIAS.get(`${name}.${k}`) || UNIVERSAL_ALIAS[k];
        return canon ? free.find((p) => p === canon || family(p) === family(canon)) : undefined;
      })();
    if (target) {
      out[target] = v;
      log.info(`[Utils] "${name}": argument "${k}" -> "${target}" (IDE schema)`);
    } else {
      unmatched.push([k, v]);
    }
  }

  // A required path still missing: take a path-looking leftover, never the content.
  for (const req of schema.required) {
    if (req in out || family(req) !== 'path') continue;
    const found = unmatched.find(
      ([k, v]) => family(k) !== 'content' && typeof v === 'string' && v.length < 1024 && !v.includes('\n') && /[\\/.]/.test(v),
    );
    if (found) {
      out[req] = found[1];
      unmatched.splice(unmatched.indexOf(found), 1);
      log.info(`[Utils] "${name}": filled required "${req}" from "${found[0]}"`);
    }
  }

  // Unknown keys are passed through unchanged; the IDE decides.
  for (const [k, v] of unmatched) out[k] = v;
  return out;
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
  if (schema && schema.props.length > 0) {
    if (Array.isArray(args)) {
      const first = schema.required[0] || schema.props[0];
      return args.length > 0 && typeof args[0] === 'string' ? { [first]: args[0] } : {};
    }
    return fitToSchema(name, args, schema);
  }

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

  for (const [, value] of Object.entries(args)) {
    if (typeof value === 'string' && (value.includes('/') || value.includes('\\') || value.includes('.'))) {
      result['AbsolutePath'] = value;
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
export function fixParamTypes(properties: Record<string, unknown> | undefined): void {
  if (!properties) return;
  for (const key of Object.keys(properties)) {
    const val = properties[key];
    if (val && typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      if (typeof obj.type === 'string') {
        obj.type = (obj.type as string).toLowerCase();
      }
      if (obj.properties && typeof obj.properties === 'object') {
        fixParamTypes(obj.properties as Record<string, unknown>);
      }
      if (obj.items && typeof obj.items === 'object') {
        const items = obj.items as Record<string, unknown>;
        if (typeof items.type === 'string') {
          items.type = (items.type as string).toLowerCase();
        }
        if (items.properties && typeof items.properties === 'object') {
          fixParamTypes(items.properties as Record<string, unknown>);
        }
      }
    }
  }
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
  const translated = translateToolCallToNative(origName, normalizedArgs);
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
