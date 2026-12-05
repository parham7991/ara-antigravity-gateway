/**
 * Everyday commands made to work on Windows PowerShell 5.1.
 *
 * Models write shell commands the way they would on Linux or macOS. On
 * Windows, run_command goes to PowerShell 5.1, and a few habits fail every
 * time. These are the failures seen most in real sessions:
 *
 *   python -c "<script with quotes>"   SyntaxError: PowerShell strips the
 *                                      inner double quotes
 *   a && b, a || b                     "not a valid statement separator"
 *   curl -s -H ... URL                 curl is Invoke-WebRequest here
 *   ls -la, rm -rf, mkdir -p, cp -r    "A parameter cannot be found"
 *   cmd > /dev/null                    "Could not find a part of the path"
 *   ... | head -n 20, | grep x         "not recognized as the name of a cmdlet"
 *   export NAME=value                  "not recognized"
 *
 * Each fix is small and leaves the rest of the line exactly as written.
 * When a line has anything we do not understand, it is left alone.
 * The original command is kept in a trailing comment so the history the
 * model sees later still shows what it wrote.
 */

import * as fs from 'fs';
import * as path from 'path';
import { posixSplit } from './shellFix';

type Token = NonNullable<ReturnType<typeof posixSplit>>[number];

/** Trailing comment that carries the original command (base64, UTF-8). */
const ORIGINAL_MARK = ' # ara-original:';
const ORIGINAL_RE = / # ara-original:([A-Za-z0-9+/=]+)$/;
/** Keep the rewritten line well under the 32767-character Windows limit. */
const MAX_INPUT_CHARS = 12000;

/** Programs that run an inline script, and the flag that introduces it. */
const INLINE: Record<string, { flag: string; ext: string }> = {
  python: { flag: '-c', ext: 'py' },
  python3: { flag: '-c', ext: 'py' },
  py: { flag: '-c', ext: 'py' },
  node: { flag: '-e', ext: 'js' },
};

export interface ToolSet {
  has(name: string): boolean;
}

let cachedTools: ToolSet | null = null;

/** Programs found on PATH (Windows only; elsewhere everything counts as present). */
export function detectTools(): ToolSet {
  if (cachedTools) return cachedTools;
  if (process.platform !== 'win32') {
    cachedTools = { has: () => true };
    return cachedTools;
  }
  const found = new Set<string>();
  const dirs = (process.env.PATH || '').split(';').filter(Boolean);
  for (const name of ['head', 'tail', 'grep', 'wc', 'which']) {
    for (const dir of dirs) {
      try {
        if (fs.existsSync(path.join(dir, name + '.exe'))) {
          found.add(name);
          break;
        }
      } catch {
        /* unreadable PATH entry */
      }
    }
  }
  cachedTools = { has: (n) => found.has(n) };
  return cachedTools;
}

/** PowerShell single-quoted string. */
function psq(s: string): string {
  return "'" + s.replace(/'/g, "''") + "'";
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

interface Context {
  cmd: string;
  id: string;
  tools: ToolSet;
  edits: Edit[];
  prelude: string[];
  cleanup: string[];
  scripts: number;
  /** Index of the statement being fixed. */
  seg: number;
  /** Statements that always count as success (rm -f ignores missing files). */
  alwaysOk: Set<number>;
}

const isWord = (t: Token | undefined): t is Token & { kind: 'word' } => !!t && t.kind === 'word';

/** Text of a word exactly as written (quotes included). */
function rawOf(ctx: Context, t: Token): string {
  return ctx.cmd.slice(t.start!, t.end!);
}

/** `python -c "<script>"` → the script is written to a temp file and run from there. */
function fixInlineScript(ctx: Context, el: Token[]): boolean {
  const first = el[0];
  if (!isWord(first)) return false;
  const prog = first.value.toLowerCase().replace(/\.exe$/, '');
  const spec = INLINE[prog];
  if (!spec) return false;
  for (let k = 1; k < el.length; k++) {
    const t = el[k];
    if (!isWord(t)) return false;
    if (t.value === spec.flag) {
      const script = el[k + 1];
      if (!isWord(script)) return false;
      const raw = rawOf(ctx, script);
      // Only scripts PowerShell would damage: quotes, $, or several lines.
      if (!/["$\n]/.test(script.value) && !raw.includes('\\"')) return false;
      if (raw.includes('`')) return false; // written for PowerShell on purpose
      const n = ++ctx.scripts;
      const v = `$ara_s${n}`;
      const b64 = Buffer.from(script.value, 'utf8').toString('base64');
      ctx.prelude.push(
        `${v}=[IO.Path]::Combine([IO.Path]::GetTempPath(),'ara_${ctx.id}_${n}.${spec.ext}'); [IO.File]::WriteAllBytes(${v},[Convert]::FromBase64String('${b64}'))`,
      );
      ctx.cleanup.push(`Remove-Item ${v} -Force -ErrorAction SilentlyContinue`);
      ctx.edits.push({ start: t.start!, end: script.end!, text: v });
      return true;
    }
    // other interpreter flags (-u, -X utf8, -B ...) before -c
    if (!t.value.startsWith('-')) return false;
  }
  return false;
}

/** Number from `-n 20`, `-n20`, `-20`, or the default. Returns [count, tokensUsed] or null. */
function countArg(el: Token[], from: number, fallback: number): [number, number] | null {
  const a = el[from];
  if (!a) return [fallback, 0];
  if (!isWord(a)) return null;
  let m = /^-(\d+)$/.exec(a.value) || /^-n(\d+)$/.exec(a.value) || /^--lines=(\d+)$/.exec(a.value);
  if (m) return [Number(m[1]), 1];
  if (a.value === '-n' || a.value === '--lines') {
    const b = el[from + 1];
    if (isWord(b) && /^\d+$/.test(b.value)) return [Number(b.value), 2];
    return null;
  }
  return [fallback, 0];
}

/** Replace the whole pipeline element (first token to last word) with `text`. */
function replaceElement(ctx: Context, el: Token[], upto: number, text: string): void {
  ctx.edits.push({ start: el[0].start!, end: el[upto - 1].end!, text });
}

function fixPipelineElement(ctx: Context, el: Token[], index: number, segHasBraces: boolean): void {
  const first = el[0];
  if (!isWord(first)) return;
  const name = first.value;
  const words: Token[] = [];
  for (const t of el) {
    if (t.kind === 'op') break;
    words.push(t);
  }
  const rawFirst = rawOf(ctx, first);
  if (rawFirst !== name) return; // quoted program name: leave it

  if (fixInlineScript(ctx, el)) return;

  switch (name) {
    case 'curl':
      // PowerShell 5.1 maps curl to Invoke-WebRequest; curl.exe ships with Windows 10+.
      ctx.edits.push({ start: first.start!, end: first.end!, text: 'curl.exe' });
      return;
    case 'export': {
      // export A=1 B=2  →  $env:A='1'; $env:B='2'
      if (index !== 0 || words.length < 2 || el.length !== words.length) return;
      const parts: string[] = [];
      for (const w of words.slice(1)) {
        const m = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(w.value);
        if (!m) return;
        parts.push(`$env:${m[1]}=${psq(m[2])}`);
      }
      replaceElement(ctx, el, words.length, parts.join('; '));
      return;
    }
    case 'ls': {
      const args = words.slice(1);
      let nf = 0;
      while (nf < args.length && args[nf].value.startsWith('-')) nf++;
      const flags = args.slice(0, nf);
      const rest = args.slice(nf);
      if (!flags.length || flags.some((f) => !/^-[lahtrRS1dF]+$/.test(f.value))) return;
      if (rest.some((w) => w.value.startsWith('-'))) return;
      const recurse = flags.some((f) => f.value.includes('R'));
      const text = ['Get-ChildItem', '-Force', ...(recurse ? ['-Recurse'] : []), ...rest.map((w) => rawOf(ctx, w))].join(' ');
      replaceElement(ctx, el, words.length, text);
      return;
    }
    case 'rm': {
      const args = words.slice(1);
      let nf = 0;
      while (nf < args.length && args[nf].value.startsWith('-')) nf++;
      const flags = args.slice(0, nf);
      const targets = args.slice(nf);
      if (!flags.length || flags.some((f) => !/^-[rRfv]+$/.test(f.value))) return;
      if (!targets.length || targets.some((w) => w.value.startsWith('-') || w.value === '/' || w.value === '*')) return;
      const recurse = flags.some((f) => /[rR]/.test(f.value));
      if (flags.some((f) => f.value.includes('f')) && index === 0 && el.length === words.length) ctx.alwaysOk.add(ctx.seg);
      const text = ['Remove-Item', ...(recurse ? ['-Recurse'] : []), '-Force', '-ErrorAction', 'SilentlyContinue', targets.map((w) => rawOf(ctx, w)).join(',')].join(' ');
      replaceElement(ctx, el, words.length, text);
      return;
    }
    case 'mkdir': {
      if (words.length < 3 || words[1].value !== '-p') return;
      const targets = words.slice(2);
      if (targets.some((w) => w.value.startsWith('-'))) return;
      replaceElement(ctx, el, words.length, `New-Item -ItemType Directory -Force -Path ${targets.map((w) => rawOf(ctx, w)).join(',')} | Out-Null`);
      return;
    }
    case 'cp': {
      const flags = words.slice(1).filter((w) => w.value.startsWith('-'));
      if (!flags.length || flags.some((f) => !/^-[rRaf]+$/.test(f.value))) return;
      const rest = words.slice(1 + flags.length);
      if (rest.length !== 2 || rest.some((w) => w.value.startsWith('-'))) return;
      replaceElement(ctx, el, words.length, `Copy-Item -Recurse -Force ${rawOf(ctx, rest[0])} ${rawOf(ctx, rest[1])}`);
      return;
    }
    case 'head':
    case 'tail': {
      if (ctx.tools.has(name) || segHasBraces) return;
      const c = countArg(words, 1, 10);
      if (!c) return;
      const after = words.slice(1 + c[1]);
      if (index > 0 && after.length === 0) {
        replaceElement(ctx, el, words.length, `Select-Object -${name === 'head' ? 'First' : 'Last'} ${c[0]}`);
      } else if (index === 0 && after.length === 1 && !after[0].value.startsWith('-')) {
        replaceElement(ctx, el, words.length, `Get-Content ${rawOf(ctx, after[0])} -${name === 'head' ? 'TotalCount' : 'Tail'} ${c[0]}`);
      }
      return;
    }
    case 'grep': {
      if (ctx.tools.has('grep') || segHasBraces || index === 0) return;
      let insensitive = false;
      let invert = false;
      let simple = false;
      const rest: Token[] = [];
      for (const w of words.slice(1)) {
        if (/^-[ivFE]+$/.test(w.value) && !rest.length) {
          if (w.value.includes('i')) insensitive = true;
          if (w.value.includes('v')) invert = true;
          if (w.value.includes('F')) simple = true;
          continue;
        }
        rest.push(w);
      }
      if (rest.length !== 1) return;
      const parts = ['Select-String', '-Pattern', psq(rest[0].value)];
      if (!insensitive) parts.push('-CaseSensitive');
      if (invert) parts.push('-NotMatch');
      if (simple) parts.push('-SimpleMatch');
      replaceElement(ctx, el, words.length, parts.join(' '));
      return;
    }
    case 'wc': {
      if (ctx.tools.has('wc') || index === 0 || words.length !== 2 || words[1].value !== '-l') return;
      replaceElement(ctx, el, words.length, 'Measure-Object -Line | Select-Object -ExpandProperty Lines');
      return;
    }
    case 'which': {
      if (ctx.tools.has('which') || index !== 0 || words.length !== 2 || el.length !== 2) return;
      replaceElement(ctx, el, 2, `(Get-Command ${rawOf(ctx, words[1])} -ErrorAction SilentlyContinue).Source`);
      return;
    }
    default:
      return;
  }
}

/** `> /dev/null`, `2>/dev/null`, `&>/dev/null` → PowerShell's $null. */
function fixDevNull(ctx: Context, tokens: Token[]): void {
  for (let k = 0; k + 1 < tokens.length; k++) {
    const op = tokens[k];
    const target = tokens[k + 1];
    if (op.kind !== 'op' || !isWord(target) || target.value !== '/dev/null') continue;
    if (op.value === '&>') {
      ctx.edits.push({ start: op.start!, end: target.end!, text: '*> $null' });
    } else if (/^[0-9]*>>?$/.test(op.value)) {
      ctx.edits.push({ start: target.start!, end: target.end!, text: '$null' });
    }
  }
}

function applyEdits(text: string, offset: number, edits: Edit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) {
    const s = e.start - offset;
    const en = e.end - offset;
    if (s < 0 || en > text.length) continue;
    out = out.slice(0, s) + e.text + out.slice(en);
  }
  return out;
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 8);
}

/**
 * Rewrite a command for Windows PowerShell 5.1. Returns the new command,
 * or null when nothing needed to change or the line is out of scope.
 */
export function fixWindowsCommand(commandLine: string, id: string = randomId(), tools: ToolSet = detectTools()): string | null {
  const cmd = commandLine.replace(/\s+$/, '');
  if (!cmd.trim() || cmd.length > MAX_INPUT_CHARS) return null;
  if (ORIGINAL_RE.test(cmd)) return null; // already ours
  const tokens = posixSplit(cmd);
  if (!tokens || !tokens.length) return null;
  if (tokens.some((t) => t.start === undefined || t.end === undefined)) return null;
  // A trailing "# comment" would swallow anything appended after it.
  if (tokens.some((t) => t.kind === 'word' && cmd[t.start!] === '#')) return null;

  // Statements split on ; && || & and new lines.
  const segs: { tokens: Token[]; start: number; end: number }[] = [];
  const seps: string[] = [];
  let cur: Token[] = [];
  const flush = (): boolean => {
    if (!cur.length) return false;
    segs.push({ tokens: cur, start: cur[0].start!, end: cur[cur.length - 1].end! });
    cur = [];
    return true;
  };
  for (const t of tokens) {
    if (t.kind === 'op' && (t.value === ';' || t.value === '&&' || t.value === '||' || t.value === '&')) {
      if (t.value === '&') return null; // background jobs: no simple PowerShell 5.1 form
      if (flush()) seps.push(t.value);
      else if (t.value !== ';') return null;
      continue;
    }
    cur.push(t);
  }
  flush();
  while (seps.length >= segs.length && seps.length) seps.pop();
  if (!segs.length) return null;

  const ctx: Context = { cmd, id, tools, edits: [], prelude: [], cleanup: [], scripts: 0, seg: 0, alwaysOk: new Set() };
  for (const [si, seg] of segs.entries()) {
    ctx.seg = si;
    const raw = cmd.slice(seg.start, seg.end);
    const braces = /[{}]/.test(raw);
    let el: Token[] = [];
    let index = 0;
    for (const t of [...seg.tokens, null]) {
      if (t === null || (t.kind === 'op' && t.value === '|')) {
        if (el.length) fixPipelineElement(ctx, el, index, braces);
        el = [];
        index++;
        continue;
      }
      el.push(t);
    }
    fixDevNull(ctx, seg.tokens);
  }

  const chained = seps.some((s) => s === '&&' || s === '||');
  if (!ctx.edits.length && !chained) return null;

  const body = segs.map((seg) => applyEdits(cmd.slice(seg.start, seg.end), seg.start, ctx.edits.filter((e) => e.start >= seg.start && e.end <= seg.end)));

  let out: string;
  if (chained) {
    // POSIX && / || are left-associative: track success in a flag.
    const ok = (k: number) => (ctx.alwaysOk.has(k) ? '$ara_ok=$true' : '$ara_ok=$?');
    out = `${body[0]}; ${ok(0)}`;
    for (let k = 1; k < body.length; k++) {
      const sep = seps[k - 1];
      if (sep === ';') out += `; ${body[k]}; ${ok(k)}`;
      else if (sep === '&&') out += `; if ($ara_ok) { ${body[k]}; ${ok(k)} }`;
      else out += `; if (-not $ara_ok) { ${body[k]}; ${ok(k)} }`;
    }
    if (ctx.cleanup.length) out += '; ' + ctx.cleanup.join('; ');
    out += '; if (-not $ara_ok) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }';
  } else {
    out = body.join('; ');
    if (ctx.cleanup.length) out += `; $ara_rc=$LASTEXITCODE; ${ctx.cleanup.join('; ')}; exit $ara_rc`;
  }
  if (ctx.prelude.length) out = ctx.prelude.join('; ') + '; ' + out;
  return out + ORIGINAL_MARK + Buffer.from(commandLine, 'utf8').toString('base64');
}

/** The command the model wrote, recovered from a rewritten line. */
export function unwrapWindowsCommand(commandLine: string): string | null {
  const m = ORIGINAL_RE.exec(commandLine);
  if (!m) return null;
  try {
    return Buffer.from(m[1], 'base64').toString('utf8');
  } catch {
    return null;
  }
}

/** True when everyday command fixes are on (Windows by default; ARA_SHELL_FIX=0/1 overrides). */
export function shellFixEnabled(): boolean {
  if (process.env.ARA_SHELL_FIX === '0') return false;
  if (process.env.ARA_SHELL_FIX === '1') return true;
  return process.platform === 'win32';
}

/** Test hook: forget the cached PATH scan. */
export function resetToolCache(): void {
  cachedTools = null;
}
