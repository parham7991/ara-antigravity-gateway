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

type Token = { kind: 'word'; value: string } | { kind: 'op'; value: string };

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
  const push = () => {
    if (inWord) out.push({ kind: 'word', value: cur });
    cur = '';
    inWord = false;
  };
  while (i < input.length) {
    const c = input[i];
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
      out.push({ kind: 'op', value: ';' });
      i += 1;
      continue;
    }
    // fd redirections such as 2>&1, 2>/dev/null, 1>>log
    if (!inWord && /[0-9]/.test(c)) {
      const m = /^[0-9]+(>>|>&|<&|>|<)/.exec(input.slice(i));
      if (m) {
        push();
        let op = m[0];
        i += op.length;
        if (op.endsWith('&')) {
          const t = /^[0-9-]+/.exec(input.slice(i));
          if (t) {
            op += t[0];
            i += t[0].length;
          }
        }
        out.push({ kind: 'op', value: op });
        continue;
      }
    }
    const two = input.slice(i, i + 2);
    if (two === '<<') return null;
    if (two === '&&' || two === '||' || two === '>>' || two === '&>' || two === '>&') {
      push();
      out.push({ kind: 'op', value: two });
      i += 2;
      continue;
    }
    if (c === '|' || c === ';' || c === '&' || c === '>' || c === '<') {
      push();
      out.push({ kind: 'op', value: c });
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
export function rewriteSshForPowerShell(commandLine: string, id: string = randomId()): SshRewrite | null {
  const cmd = commandLine.trim();
  if (!/^ssh(\.exe)?\s/i.test(cmd)) return null;
  // PowerShell-style escapes mean the model already wrote for PowerShell.
  if (/`["$`]/.test(cmd)) return null;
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
  if (firstOp < 0 && /^[A-Za-z0-9_\-./:=@%+, ]+$/.test(remote)) return null;

  if (remote.length > MAX_REMOTE_CHARS) return null;
  return wrap(sshWords.slice(0, start), remote, id);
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

/** True when the gateway runs next to Windows PowerShell and the fix is on. */
export function sshFixEnabled(): boolean {
  if (process.env.ARA_SSH_FIX === '0') return false;
  if (process.env.ARA_SSH_FIX === '1') return true;
  return process.platform === 'win32';
}
