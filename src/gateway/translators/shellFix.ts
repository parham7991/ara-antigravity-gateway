/**
 * Safe ssh commands on Windows PowerShell.
 *
 * Models write remote commands with POSIX quoting (\" escapes, nested
 * ssh hops, heredocs). Windows PowerShell 5.1 does not understand any of
 * that: backslash is not an escape character, and embedded double quotes
 * are stripped when arguments are passed to native programs. The result is
 * "unexpected EOF", "The ampersand (&) character is not allowed" or a file
 * written without its quotes.
 *
 * This module reads the command the way the model meant it (POSIX rules),
 * takes the remote part, and sends it base64-encoded so it reaches the
 * remote shell byte for byte. The PowerShell side only ever sees a single
 * quoted string made of letters, digits and a few safe symbols.
 */

const WRAP_PREFIX = 'echo ';
/** Windows limits a command line to 32767 characters; base64 adds a third. */
const MAX_REMOTE_CHARS = 20000;
const WRAP_MARK = '|base64 -d>/tmp/.ara_';
// echo <b64>|base64 -d>/tmp/.ara_<id>.sh;bash /tmp/.ara_<id>.sh</dev/null;r=$?;rm -f /tmp/.ara_<id>.sh;exit $r
const WRAP_RE = /^echo ([A-Za-z0-9+/=]+)\|base64 -d>\/tmp\/\.ara_([a-z0-9]+)\.sh;bash \/tmp\/\.ara_\2\.sh<\/dev\/null;r=\$\?;rm -f \/tmp\/\.ara_\2\.sh;exit \$r$/;

/** ssh options that take a value (from the OpenSSH manual). */
const SSH_OPTS_WITH_ARG = new Set('BbcDEeFIiJLlmOoPpQRSWw'.split(''));

/** Characters that never need quoting in a POSIX shell word. */
const SAFE_WORD = /^[A-Za-z0-9_\-./:=@%+,]+$/;

type Token = ({ kind: 'word'; value: string } | { kind: 'op'; value: string }) & { start?: number; end?: number };

/**
 * Split a command line using POSIX shell rules (the rules the model wrote
 * it with). Returns null when quotes are unbalanced or the line uses
 * features we do not try to reproduce (heredoc at the top level).
 */
export function posixSplit(input: string): Token[] | null {
  const out: Token[] = [];
  let i = 0;
  let cur = '';
  let inWord = false;
  let wordStart = 0;
  const push = () => {
    if (inWord) out.push({ kind: 'word', value: cur, start: wordStart, end: i });
    cur = '';
    inWord = false;
  };
  const op = (value: string, start: number, end: number) => out.push({ kind: 'op', value, start, end });
  while (i < input.length) {
    const c = input[i];
    if (!inWord && c !== ' ' && c !== '\t' && c !== '\r' && c !== '\n') wordStart = i;
    if (c === "'") {
      const end = input.indexOf("'", i + 1);
      if (end < 0) return null;
      cur += input.slice(i + 1, end);
      inWord = true;
      i = end + 1;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let buf = '';
      let closed = false;
      while (j < input.length) {
        const d = input[j];
        if (d === '\\' && j + 1 < input.length) {
          const n = input[j + 1];
          if (n === '"' || n === '\\' || n === '$' || n === '`') {
            buf += n;
            j += 2;
            continue;
          }
          if (n === '\n') {
            j += 2;
            continue;
          }
          buf += d;
          j += 1;
          continue;
        }
        if (d === '"') {
          closed = true;
          break;
        }
        buf += d;
        j += 1;
      }
      if (!closed) return null;
      cur += buf;
      inWord = true;
      i = j + 1;
      continue;
    }
    if (c === '\\') {
      if (i + 1 >= input.length) return null;
      if (input[i + 1] !== '\n') {
        cur += input[i + 1];
        inWord = true;
      }
      i += 2;
      continue;
    }
    if (c === ' ' || c === '\t') {
      push();
      i += 1;
      continue;
    }
    if (c === '\r') {
      i += 1;
      continue;
    }
    if (c === '\n') {
      push();
      op(';', i, i + 1);
      i += 1;
      continue;
    }
    // fd redirections such as 2>&1, 2>/dev/null, 1>>log
    if (!inWord && /[0-9]/.test(c)) {
      const m = /^[0-9]+(>>|>&|<&|>|<)/.exec(input.slice(i));
      if (m) {
        push();
        const at = i;
        let v = m[0];
        i += v.length;
        if (v.endsWith('&')) {
          const t = /^[0-9-]+/.exec(input.slice(i));
          if (t) {
            v += t[0];
            i += t[0].length;
          }
        }
        op(v, at, i);
        continue;
      }
    }
    const two = input.slice(i, i + 2);
    if (two === '<<') return null;
    if (two === '&&' || two === '||' || two === '>>' || two === '&>' || two === '>&') {
      push();
      op(two, i, i + 2);
      i += 2;
      continue;
    }
    if (c === '|' || c === ';' || c === '&' || c === '>' || c === '<') {
      push();
      op(c, i, i + 1);
      i += 1;
      continue;
    }
    cur += c;
    inWord = true;
    i += 1;
  }
  push();
  return out;
}

/**
 * Rough POSIX syntax check: quotes are balanced, heredoc bodies skipped.
 * Used to choose between two readings of a command the model wrote.
 */
export function quotesBalanced(script: string): boolean {
  let i = 0;
  const pending: string[] = [];
  while (i < script.length) {
    const c = script[i];
    if (c === '\n' && pending.length) {
      // Skip heredoc bodies up to their delimiter lines.
      let pos = i + 1;
      while (pending.length) {
        const delim = pending.shift() as string;
        let found = false;
        while (pos <= script.length) {
          const nl = script.indexOf('\n', pos);
          const line = script.slice(pos, nl < 0 ? script.length : nl);
          pos = nl < 0 ? script.length + 1 : nl + 1;
          if (line.replace(/^\t+/, '').trimEnd() === delim) {
            found = true;
            break;
          }
        }
        if (!found) return false;
      }
      i = pos;
      continue;
    }
    if (c === "'") {
      const end = script.indexOf("'", i + 1);
      if (end < 0) return false;
      i = end + 1;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < script.length && script[j] !== '"') j += script[j] === '\\' ? 2 : 1;
      if (j >= script.length) return false;
      i = j + 1;
      continue;
    }
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '<' && script[i + 1] === '<' && script[i + 2] !== '<') {
      const m = /^<<-?[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(script.slice(i));
      if (m) {
        pending.push(m[2]);
        i += m[0].length;
        continue;
      }
    }
    i += 1;
  }
  return pending.length === 0;
}

/**
 * Second reading for `ssh ... host "<everything>"`: models often leave inner
 * double quotes unescaped and mean the outer pair to wrap the whole rest.
 * Take the text between the first and the last quote, undoing only the
 * escapes a POSIX shell would undo inside double quotes.
 */
function literalRemote(cmd: string, headLen: number): string | null {
  const rest = cmd.slice(headLen).trim();
  if (rest.length < 2 || rest[0] !== '"' || rest[rest.length - 1] !== '"') return null;
  return rest.slice(1, -1).replace(/\\(["\\$`])/g, '$1').replace(/\\\r?\n/g, '');
}

/** Index of the quote closing the double-quoted string at text[0], or -1. */
function firstQuoteEnd(text: string): number {
  if (text[0] !== '"') return -1;
  let j = 1;
  while (j < text.length) {
    if (text[j] === '\\') {
      j += 2;
      continue;
    }
    if (text[j] === '"') return j;
    j += 1;
  }
  return -1;
}

/** Quote one word for a POSIX shell. */
export function shQuote(word: string): string {
  if (word !== '' && SAFE_WORD.test(word)) return word;
  return "'" + word.replace(/'/g, `'\\''`) + "'";
}

/**
 * Where the remote command starts in an ssh argv, or -1 when there is no
 * host or no remote command. OpenSSH also accepts options after the host
 * (ssh host -p 2290 cmd), so options are skipped on both sides of it.
 */
function sshCommandStart(words: string[]): number {
  let host = false;
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (w === '--') {
      if (!host) {
        if (i + 1 >= words.length) return -1;
        i += 1; // the host
        host = true;
        continue;
      }
      return i + 1 < words.length ? i + 1 : -1;
    }
    if (w.startsWith('-') && w.length > 1) {
      // A cluster like -tt or -p2290; the first option that takes a value
      // consumes the rest of the cluster, or the next word when nothing is left.
      for (let k = 1; k < w.length; k++) {
        if (SSH_OPTS_WITH_ARG.has(w[k])) {
          if (k === w.length - 1) i += 1;
          break;
        }
      }
      continue;
    }
    if (!host) {
      host = true;
      continue;
    }
    return i;
  }
  return -1;
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10) || 'x';
}

export interface SshRewrite {
  /** The command PowerShell will run. */
  command: string;
  /** The remote script exactly as the model meant it. */
  remote: string;
}

/**
 * Rewrite an ssh command so its remote part survives Windows PowerShell.
 * Returns null when the command is not a single ssh invocation, needs no
 * help, or looks already written for PowerShell.
 */
export function rewriteSshForPowerShell(
  commandLine: string,
  id: string = randomId(),
  opts: { force?: boolean } = {},
): SshRewrite | null {
  const cmd = commandLine.trim();
  if (!/^ssh(\.exe)?\s/i.test(cmd)) return null;
  // PowerShell-style escapes mean the model already wrote for PowerShell.
  if (!opts.force && /`["$`]/.test(cmd)) return null;
  // Already rewritten.
  if (cmd.includes(WRAP_MARK)) return null;

  const tokens = posixSplit(cmd);
  if (!tokens || tokens.length === 0 || tokens[0].kind !== 'word') return literalOnly(cmd, id);

  // Words up to the first operator belong to ssh itself.
  const firstOp = tokens.findIndex((t) => t.kind === 'op');
  const sshWords = (firstOp < 0 ? tokens : tokens.slice(0, firstOp)).map((t) => t.value);
  const start = sshCommandStart(sshWords);
  if (start < 0) return null; // interactive ssh, nothing to send

  // ssh joins the remaining words with single spaces to form the remote command.
  let remote = sshWords.slice(start).join(' ');

  // A local tail (| head, 2>&1, ; echo) is folded into the remote script, which
  // gives the same output. Bail out if the tail starts another ssh/scp hop.
  if (firstOp >= 0) {
    const tail = tokens.slice(firstOp);
    if (tail.some((t) => t.kind === 'word' && /^(ssh|scp|sftp)(\.exe)?$/i.test(t.value))) return null;
    if (tail.some((t) => t.kind === 'op' && t.value === '<')) return null; // local stdin redirect
    remote += ' ' + tail.map((t) => (t.kind === 'op' ? t.value : shQuote(t.value))).join(' ');
  }

  // `ssh ... host "<rest>"` where the first quote does not close at the very
  // end means inner quotes were left unescaped: the model meant the outer
  // pair to wrap everything. Same when the POSIX reading gives broken syntax.
  {
    const headLen = headLength(cmd, start);
    const alt = headLen > 0 ? literalRemote(cmd, headLen) : null;
    if (alt !== null && alt !== remote && quotesBalanced(alt)) {
      const rest = cmd.slice(headLen).trim();
      if (firstQuoteEnd(rest) !== rest.length - 1 || !quotesBalanced(remote)) remote = alt;
    }
  }

  // Simple remote commands work fine as they are.
  if (!opts.force && firstOp < 0 && /^[A-Za-z0-9_\-./:=@%+, ]+$/.test(remote)) return null;

  if (remote.length > MAX_REMOTE_CHARS) return null;
  // ssh options keep Windows paths (-i C:\\Users\\me\\.ssh\\key) as typed when unquoted.
  const headWords = tokens.slice(0, start).map((t) => {
    const raw = t.start !== undefined && t.end !== undefined ? cmd.slice(t.start, t.end) : t.value;
    return /['"]/.test(raw) ? t.value : raw;
  });
  return wrap(headWords, remote, id);
}

/**
 * Character offset where the remote part starts in the raw command line,
 * found by re-reading the first `start` words.
 */
function headLength(cmd: string, start: number): number {
  const re = /\s*(\S+)/g;
  let end = 0;
  for (let n = 0; n < start; n++) {
    const m = re.exec(cmd);
    if (!m) return -1;
    if (/["'\\]/.test(m[1])) return -1; // ssh options are plain words
    end = re.lastIndex;
  }
  return end;
}

/** Fallback when the POSIX reading fails entirely (unbalanced quotes). */
function literalOnly(cmd: string, id: string): SshRewrite | null {
  const words = cmd.split(/\s+/);
  // Plain option words only, up to the first quoted part.
  const plain: string[] = [];
  for (const w of words) {
    if (/["'\\]/.test(w)) break;
    plain.push(w);
  }
  const start = sshCommandStart(plain);
  if (start < 0) return null;
  const headLen = headLength(cmd, start);
  if (headLen < 0) return null;
  const remote = literalRemote(cmd, headLen);
  if (remote === null || !quotesBalanced(remote) || remote.length > MAX_REMOTE_CHARS) return null;
  return wrap(plain.slice(0, start), remote, id);
}

function wrap(headWords: string[], remote: string, id: string): SshRewrite {
  const b64 = Buffer.from(remote.endsWith('\n') ? remote : remote + '\n', 'utf8').toString('base64');
  const f = `/tmp/.ara_${id}.sh`;
  const wrapper = `${WRAP_PREFIX}${b64}${WRAP_MARK}${id}.sh;bash ${f}</dev/null;r=$?;rm -f ${f};exit $r`;
  const head = headWords.map((w) => (SAFE_WORD.test(w) ? w : psQuote(w))).join(' ');
  return { command: `${head} ${psQuote(wrapper)}`, remote };
}

/** Single-quote a string for PowerShell. */
function psQuote(s: string): string {
  return "'" + s.replace(/'/g, "''") + "'";
}

/**
 * Turn a rewritten command back into a readable POSIX form for the model's
 * history, so it keeps seeing the command it wrote rather than base64.
 */
export function unwrapSshCommand(commandLine: string): string | null {
  const m = /^(.*?)\s+'([^']*)'\s*$/.exec(commandLine.trim());
  if (!m) return null;
  const w = WRAP_RE.exec(m[2]);
  if (!w) return null;
  let remote: string;
  try {
    remote = Buffer.from(w[1], 'base64').toString('utf8').replace(/\n$/, '');
  } catch {
    return null;
  }
  const head = m[1].replace(/'((?:[^']|'')*)'/g, (_x, s: string) => shQuote(s.replace(/''/g, "'")));
  return `${head} ${shQuote(remote)}`;
}

// ─── Several commands in one line ─────────────────────────────────────────

/** Separators between commands. */
const SEPARATORS = new Set([';', '&&', '||', '&']);

/** Commands that behave the same on the server, used to merge ssh steps. */
const PORTABLE_GLUE = new Set(['sleep', 'echo', 'printf', 'true', 'false', 'wait', 'date']);

/** Native programs that can run as separate PowerShell statements. */
const NATIVE_OK = new Set(['ssh', 'scp', 'sftp', 'rsync', 'sleep', 'echo', 'git', 'python', 'python3', 'py', 'node', 'npm', 'npx', 'pip']);

const isSshWord = (w: string) => /^ssh(\.exe)?$/i.test(w);
const isWindowsy = (w: string) => /^[A-Za-z]:[\\/]/.test(w) || w.includes('\\');

interface Segment {
  tokens: Token[];
  raw: string;
}

function splitStatements(cmd: string, tokens: Token[]): { segs: Segment[]; seps: string[] } | null {
  const segs: Segment[] = [];
  const seps: string[] = [];
  let cur: Token[] = [];
  const flush = () => {
    if (!cur.length) return false;
    const a = cur[0].start;
    const b = cur[cur.length - 1].end;
    if (a === undefined || b === undefined) return null;
    segs.push({ tokens: cur, raw: cmd.slice(a, b) });
    cur = [];
    return true;
  };
  for (const t of tokens) {
    if (t.kind === 'op' && SEPARATORS.has(t.value)) {
      const had = flush();
      if (had === null) return null;
      if (had) seps.push(t.value);
      else if (t.value !== ';') return null; // "&& x" with nothing before it
      continue;
    }
    cur.push(t);
  }
  if (flush() === null) return null;
  // A separator after the last command: keep a trailing "&", drop a trailing ";".
  while (seps.length >= segs.length) {
    const last = seps.pop() as string;
    if (last === '&') {
      seps.push('&');
      break;
    }
  }
  return { segs, seps };
}

function sshHeadKey(seg: Segment): string | null {
  const words: string[] = [];
  for (const t of seg.tokens) {
    if (t.kind === 'op') break;
    words.push(t.value);
  }
  const start = sshCommandStart(words);
  return start < 0 ? null : words.slice(0, start).join('\u0000');
}

/**
 * Every step goes to the same server (plus sleep/echo glue): run the whole
 * thing there as one script, which keeps &, &&, || and sleep working.
 */
function mergeOnServer(segs: Segment[], seps: string[], id: string): SshRewrite | null {
  let key: string | null = null;
  const parts: string[] = [];
  for (const seg of segs) {
    const first = seg.tokens[0];
    if (first.kind === 'word' && isSshWord(first.value)) {
      const k = sshHeadKey(seg);
      if (k === null || (key !== null && k !== key)) return null;
      key = k;
      const r = rewriteSshForPowerShell(seg.raw, id, { force: true });
      if (!r) return null;
      // Group any step that has its own ; & | or new lines so the separators
      // between steps (&, &&, ||) apply to the whole step.
      parts.push(/[;&|\n]/.test(r.remote) ? `{\n${r.remote}\n}` : r.remote);
      continue;
    }
    if (first.kind !== 'word' || !PORTABLE_GLUE.has(first.value)) return null;
    if (seg.tokens.some((t) => t.kind === 'word' && isWindowsy(t.value))) return null;
    parts.push(seg.tokens.map((t) => (t.kind === 'op' ? t.value : shQuote(t.value))).join(' '));
  }
  if (key === null) return null;
  let script = parts[0];
  for (let k = 1; k < parts.length; k++) {
    const sep = seps[k - 1];
    script += sep === ';' ? '\n' : sep === '&' ? ' &\n' : ` ${sep} `;
    script += parts[k];
  }
  if (seps.length >= parts.length && seps[seps.length - 1] === '&') script += ' &';
  // A job sent to the background mid-line (e.g. `journalctl -f &`) would keep
  // the session open forever; stop it once the last step has finished.
  if (seps.slice(0, parts.length - 1).includes('&')) {
    // set -m gives each job its own process group, so its children stop too.
    script = `set -m\n${script}\n__r=$?; sleep 1; for __p in $(jobs -p); do kill -- -$__p 2>/dev/null; done; exit $__r`;
  }
  if (script.length > MAX_REMOTE_CHARS) return null;
  return wrap(key.split('\u0000'), script, id);
}

/**
 * Split a non-ssh step the way PowerShell sees it: quotes group words,
 * backslashes are literal (Windows paths). Null if it uses \" escapes.
 */
function windowsWords(raw: string): string[] | null {
  if (raw.includes('\\"')) return null;
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  let cur = '';
  let last = -1;
  while ((m = re.exec(raw))) {
    const piece = m[1] ?? m[2] ?? m[3];
    if (m[3] !== undefined && /["']/.test(m[3])) return null; // a quote inside a bare word
    if (last === m.index) cur += piece;
    else {
      if (last !== -1) out.push(cur);
      cur = piece;
    }
    last = re.lastIndex;
  }
  if (last !== -1) out.push(cur);
  return out;
}

/** Steps on different machines: one PowerShell statement per step. */
function asPowerShellStatements(segs: Segment[], seps: string[], id: string): string | null {
  if (seps.includes('&')) return null; // background jobs have no simple PowerShell 5.1 form
  const stmts: string[] = [];
  for (let k = 0; k < segs.length; k++) {
    const seg = segs[k];
    const first = seg.tokens[0];
    if (first.kind !== 'word' || !NATIVE_OK.has(first.value.toLowerCase().replace(/\.exe$/, ''))) return null;
    if (isSshWord(first.value)) {
      const r = rewriteSshForPowerShell(seg.raw, `${id}${k}`, { force: true });
      if (!r) return null;
      stmts.push(r.command);
      continue;
    }
    if (seg.tokens.some((t) => t.kind === 'op')) return null;
    const words = windowsWords(seg.raw);
    if (!words || !words.length) return null;
    if (words.some((w) => w.includes('"'))) return null; // PowerShell 5.1 would strip it
    stmts.push(words.map((w, n) => (n === 0 || SAFE_WORD.test(w) ? w : psQuote(w))).join(' '));
  }
  let out = stmts[0];
  for (let k = 1; k < stmts.length; k++) {
    const sep = seps[k - 1];
    if (sep === ';') out += `; ${stmts[k]}`;
    else if (sep === '&&') out += `; if ($LASTEXITCODE -eq 0) { ${stmts[k]} }`;
    else out += `; if ($LASTEXITCODE -ne 0) { ${stmts[k]} }`;
  }
  if (seps.some((x) => x === '&&' || x === '||')) out += '; exit $LASTEXITCODE';
  return out;
}

export interface CommandFix {
  /** The command PowerShell will run. */
  command: string;
}

/**
 * Make a command that involves ssh run correctly on Windows PowerShell 5.1.
 * Handles a single ssh call, and lines with several steps (`&&`, `||`, `;`,
 * `&`, new lines) such as `scp file host:/tmp && ssh host "..."`.
 * Returns null when nothing needs to change or the line is out of scope.
 */
export function fixCommandForPowerShell(commandLine: string, id: string = randomId()): CommandFix | null {
  const single = rewriteSshForPowerShell(commandLine, id);
  if (single) return { command: single.command };

  const cmd = commandLine.trim();
  if (/`["$`]/.test(cmd) || cmd.includes(WRAP_MARK)) return null;
  const tokens = posixSplit(cmd);
  if (!tokens) return null;
  if (!tokens.some((t) => t.kind === 'word' && isSshWord(t.value))) return null;
  const split = splitStatements(cmd, tokens);
  if (!split || split.segs.length < 2) return null;

  const merged = mergeOnServer(split.segs, split.seps, id);
  if (merged) return { command: merged.command };
  const statements = asPowerShellStatements(split.segs, split.seps, id);
  return statements ? { command: statements } : null;
}

/**
 * Readable form of any encoded parts left in a command (history view after
 * a gateway restart): each encoded script is shown as a quoted POSIX string.
 */
export function unwrapEncodedParts(commandLine: string): string | null {
  const re = /'(echo [A-Za-z0-9+/=]+\|base64 -d>\/tmp\/\.ara_[a-z0-9]+\.sh;bash [^']*)'/g;
  let changed = false;
  const out = commandLine.replace(re, (whole, inner: string) => {
    const w = WRAP_RE.exec(inner);
    if (!w) return whole;
    changed = true;
    return shQuote(Buffer.from(w[1], 'base64').toString('utf8').replace(/\n$/, ''));
  });
  return changed ? out : null;
}

/** True when the gateway runs next to Windows PowerShell and the fix is on. */
export function sshFixEnabled(): boolean {
  if (process.env.ARA_SSH_FIX === '0') return false;
  if (process.env.ARA_SSH_FIX === '1') return true;
  return process.platform === 'win32';
}
