/**
 * ssh commands made safe for Windows PowerShell.
 *
 * The samples follow the shapes that failed in real sessions: nested ssh
 * hops, \" escapes, heredocs, & in URLs and unescaped inner quotes.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'child_process';
import {
  posixSplit,
  quotesBalanced,
  rewriteSshForPowerShell,
  fixCommandForPowerShell,
  unwrapSshCommand,
  unwrapEncodedParts,
  sshFixEnabled,
} from '../src/gateway/translators/shellFix';
import { trackTranslatedToolCall, restoreRewrittenArgs } from '../src/gateway/translators/utils';
import { rewrittenCommands } from '../src/gateway/shared';

const HAS_BASH = (() => {
  try {
    execFileSync('bash', ['-c', 'true']);
    return true;
  } catch {
    return false;
  }
})();

/** What PowerShell hands to ssh.exe for our output: plain words + one single-quoted string. */
function powershellArgs(command: string): string[] {
  const out: string[] = [];
  const re = /'((?:[^']|'')*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(command))) out.push(m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]);
  return out;
}

/** Decode the base64 script inside a rewritten command. */
function decoded(command: string): string {
  const wrapper = powershellArgs(command).at(-1) as string;
  const b64 = /^echo ([A-Za-z0-9+/=]+)\|/.exec(wrapper)?.[1] as string;
  return Buffer.from(b64, 'base64').toString('utf8');
}

describe('posixSplit', () => {
  it('handles quotes, escapes and operators', () => {
    const t = posixSplit(`ssh h -p 22 "a \\"b\\" 'c'" | head -5; echo done 2>&1`);
    expect(t).toMatchObject([
      { kind: 'word', value: 'ssh' },
      { kind: 'word', value: 'h' },
      { kind: 'word', value: '-p' },
      { kind: 'word', value: '22' },
      { kind: 'word', value: `a "b" 'c'` },
      { kind: 'op', value: '|' },
      { kind: 'word', value: 'head' },
      { kind: 'word', value: '-5' },
      { kind: 'op', value: ';' },
      { kind: 'word', value: 'echo' },
      { kind: 'word', value: 'done' },
      { kind: 'op', value: '2>&1' },
    ]);
  });

  it('returns null for unbalanced quotes', () => {
    expect(posixSplit(`ssh h "abc`)).toBeNull();
    expect(posixSplit(`ssh h 'abc`)).toBeNull();
  });
});

describe('quotesBalanced', () => {
  it('skips heredoc bodies', () => {
    expect(quotesBalanced(`cat > f << 'EOF'\nit's fine "here\nEOF\necho ok`)).toBe(true);
  });
  it('detects broken quoting', () => {
    expect(quotesBalanced(`echo 'abc`)).toBe(false);
    expect(quotesBalanced(`echo "abc`)).toBe(false);
    expect(quotesBalanced(`cat << EOF\nno end`)).toBe(false);
  });
});

describe('rewriteSshForPowerShell', () => {
  it('leaves simple commands alone', () => {
    expect(rewriteSshForPowerShell('ssh user@host -p 2290 "ls -la /etc/nginx/"')).toBeNull();
    expect(rewriteSshForPowerShell('ssh user@host uptime')).toBeNull();
    expect(rewriteSshForPowerShell('ssh user@host')).toBeNull();
    expect(rewriteSshForPowerShell('git status')).toBeNull();
  });

  it('leaves commands already written for PowerShell alone', () => {
    expect(rewriteSshForPowerShell('ssh h "echo `"hi`""')).toBeNull();
  });

  it('keeps ssh options before and after the host', () => {
    const r = rewriteSshForPowerShell(`ssh jump@10.0.0.1 -p 2290 "ssh app@10.0.0.2 'grep -r \\"x y\\" /srv'"`, 'id1');
    expect(r).not.toBeNull();
    const args = powershellArgs(r!.command);
    expect(args.slice(0, 4)).toEqual(['ssh', 'jump@10.0.0.1', '-p', '2290']);
    expect(r!.remote).toBe(`ssh app@10.0.0.2 'grep -r "x y" /srv'`);
  });

  it('produces a PowerShell argument without any quote characters inside', () => {
    const r = rewriteSshForPowerShell(
      `ssh j@h -p 2290 "ssh a@b 'cat > /tmp/t.py << PYEOF\nimport os\nos.environ[\\"HTTP_PROXY\\"] = \\"socks5h://127.0.0.1:1080\\"\nprint(os.environ[\\"HTTP_PROXY\\"])\nPYEOF\npython3 /tmp/t.py'"`,
      'id2',
    )!;
    const wrapper = powershellArgs(r.command).at(-1)!;
    expect(wrapper).not.toMatch(/["'`]/);
    expect(wrapper).toMatch(/^echo [A-Za-z0-9+/=]+\|base64 -d>\/tmp\/\.ara_id2\.sh;bash \/tmp\/\.ara_id2\.sh<\/dev\/null;r=\$\?;rm -f \/tmp\/\.ara_id2\.sh;exit \$r$/);
    expect(decoded(r.command)).toBe(r.remote + '\n');
    expect(r.remote).toContain(`os.environ["HTTP_PROXY"] = "socks5h://127.0.0.1:1080"`);
  });

  it('keeps & inside URLs and $ variables for the remote side', () => {
    const r = rewriteSshForPowerShell(`ssh h "curl -s \\"https://x.test/a?offset=-5&limit=5\\" -H \\"X: $TOKEN\\""`, 'id3')!;
    expect(r.remote).toBe(`curl -s "https://x.test/a?offset=-5&limit=5" -H "X: $TOKEN"`);
  });

  it('reads unescaped inner double quotes as the model meant them', () => {
    // Inner quotes left unescaped: the outer pair is meant to wrap everything.
    const cmd = `ssh j@h -p 2290 "ssh a@b 'cat > /tmp/c.py << PYEOF\nimport sys\nsys.path.insert(0, "/srv/app")\nprint("a&b")\nPYEOF\npython3 /tmp/c.py'"`;
    const r = rewriteSshForPowerShell(cmd, 'id4')!;
    expect(r).not.toBeNull();
    expect(r.remote).toContain(`sys.path.insert(0, "/srv/app")`);
    expect(r.remote).toContain(`print("a&b")`);
    expect(quotesBalanced(r.remote)).toBe(true);
  });

  it('folds a local tail into the remote script', () => {
    const r = rewriteSshForPowerShell(`ssh h "journalctl -u app --no-pager" | tail -n 20`, 'id5')!;
    expect(r.remote).toBe('journalctl -u app --no-pager | tail -n 20');
  });

  it('does not fold a tail that starts another ssh hop', () => {
    expect(rewriteSshForPowerShell(`ssh a "echo \\"1\\"" && ssh b "echo 2"`)).toBeNull();
  });

  it('skips very large scripts', () => {
    const big = 'x'.repeat(21000);
    expect(rewriteSshForPowerShell(`ssh h "echo \\"${big}\\""`)).toBeNull();
  });

  it('round-trips through unwrapSshCommand', () => {
    const r = rewriteSshForPowerShell(`ssh j@h -p 2290 "ssh a@b 'systemctl status app | grep \\"Active\\"'"`, 'id6')!;
    const back = unwrapSshCommand(r.command)!;
    expect(back.startsWith('ssh j@h -p 2290 ')).toBe(true);
    expect(posixSplit(back)!.at(-1)).toMatchObject({ kind: 'word', value: r.remote });
  });

  it.runIf(HAS_BASH)('runs the decoded script exactly as bash would run the original', () => {
    const cmd = `ssh j@h -p 2290 "printf '%s|' \\"a b\\" 'c d' && echo \\"\\$((1+2))\\""`;
    const r = rewriteSshForPowerShell(cmd, 'id7')!;
    const out = execFileSync('bash', ['-c', r.remote], { encoding: 'utf8' });
    expect(out).toBe('a b|c d|3\n');
  });
});

describe('fixCommandForPowerShell: several steps in one line', () => {
  const show = (c: string) => c.replace(/'echo [A-Za-z0-9+/=]+\|base64[^']*'/g, '<B64>');

  it('runs steps on one server as a single script (keeps &, sleep, new lines)', () => {
    const cmd = `ssh -p 2290 j@h "ssh a@b 'journalctl -f --since \\"10:00\\"'" &\nsleep 3\nssh -p 2290 j@h "ssh a@b 'echo \\"x&y\\"'"`;
    const r = fixCommandForPowerShell(cmd, 'm1')!;
    expect(show(r.command)).toBe('ssh -p 2290 j@h <B64>');
    expect(decoded(r.command)).toBe(
      `set -m\nssh a@b 'journalctl -f --since "10:00"' &\nsleep 3\n{\nssh a@b 'echo "x&y"'\n}\n` +
        '__r=$?; sleep 1; for __p in $(jobs -p); do kill -- -$__p 2>/dev/null; done; exit $__r\n',
    );
  });

  it('turns && between local scp and ssh into PowerShell 5.1 statements', () => {
    const cmd = `scp -P 2290 C:\\Users\\me\\job.py j@h:/tmp/job.py && ssh -p 2290 j@h "python3 /tmp/job.py | grep \\"ok\\""`;
    const r = fixCommandForPowerShell(cmd, 'm2')!;
    expect(show(r.command)).toBe(
      `scp -P 2290 'C:\\Users\\me\\job.py' j@h:/tmp/job.py; if ($LASTEXITCODE -eq 0) { ssh -p 2290 j@h <B64> }; exit $LASTEXITCODE`,
    );
  });

  it('maps || to a failure check', () => {
    const r = fixCommandForPowerShell(`ssh h1 "test -f /x" || ssh h2 "echo \\"missing\\""`, 'm3')!;
    expect(show(r.command)).toBe('ssh h1 <B64>; if ($LASTEXITCODE -ne 0) { ssh h2 <B64> }; exit $LASTEXITCODE');
  });

  it('keeps Windows paths in ssh options', () => {
    const r = fixCommandForPowerShell(`ssh -i C:\\Users\\me\\.ssh\\id h "echo \\"a&b\\""`, 'm4')!;
    expect(show(r.command)).toBe(`ssh -i 'C:\\Users\\me\\.ssh\\id' h <B64>`);
  });

  it('leaves lines without ssh alone', () => {
    expect(fixCommandForPowerShell('git status && git log -1')).toBeNull();
    expect(fixCommandForPowerShell('npm run build')).toBeNull();
  });

  it('does not run background jobs across different machines', () => {
    expect(fixCommandForPowerShell(`ssh h1 "tail -f /x" & ssh h2 "echo \\"y\\""`)).toBeNull();
  });

  it('shows encoded parts as readable text in history', () => {
    const r = fixCommandForPowerShell(`scp a.txt h:/tmp/ && ssh h "cat /tmp/a.txt | grep \\"k\\""`, 'm5')!;
    const back = unwrapEncodedParts(r.command)!;
    expect(back).toContain(`'cat /tmp/a.txt | grep "k"'`);
    expect(back).not.toContain('base64');
  });

  it.runIf(HAS_BASH)('stops background jobs when the last step ends', () => {
    const r = fixCommandForPowerShell(`ssh h "sleep 30; echo late" &\nsleep 0\nssh h "echo done"`, 'm7')!;
    const t0 = Date.now();
    const out = execFileSync('bash', ['-c', decoded(r.command)], { encoding: 'utf8' });
    expect(out).toBe('done\n');
    expect(Date.now() - t0).toBeLessThan(10000);
  });

  it.runIf(HAS_BASH)('the merged script runs in bash with the same output', () => {
    const cmd = `ssh h "echo \\"one & two\\"" && sleep 0 && ssh h "printf '%s\\n' \\"\\$((2*3))\\""`;
    const r = fixCommandForPowerShell(cmd, 'm6')!;
    const out = execFileSync('bash', ['-c', decoded(r.command)], { encoding: 'utf8' });
    expect(out).toBe('one & two\n6\n');
  });
});

describe('gateway integration', () => {
  const prev = process.env.ARA_SSH_FIX;
  afterEach(() => {
    if (prev === undefined) delete process.env.ARA_SSH_FIX;
    else process.env.ARA_SSH_FIX = prev;
    rewrittenCommands.clear();
  });

  it('is on for Windows and can be forced either way', () => {
    process.env.ARA_SSH_FIX = '1';
    expect(sshFixEnabled()).toBe(true);
    process.env.ARA_SSH_FIX = '0';
    expect(sshFixEnabled()).toBe(false);
  });

  it('rewrites run_command calls and shows the model its own command in history', () => {
    process.env.ARA_SSH_FIX = '1';
    const original = `ssh j@h -p 2290 "ssh a@b 'grep -r \\"needle\\" /srv'"`;
    const t = trackTranslatedToolCall('m', 'run_command', { CommandLine: original, WaitMsBeforeAsync: 5000 }, 'call_x1');
    expect(t.name).toBe('run_command');
    expect(t.args.CommandLine).not.toBe(original);
    expect(t.args.WaitMsBeforeAsync).toBe(5000);
    const hist = restoreRewrittenArgs('call_x1', 'run_command', t.args) as Record<string, unknown>;
    expect(hist.CommandLine).toBe(original);
    // After a gateway restart the map is empty: history is decoded from the command itself.
    rewrittenCommands.clear();
    const hist2 = restoreRewrittenArgs('call_x1', 'run_command', t.args) as Record<string, unknown>;
    expect(String(hist2.CommandLine)).toContain('grep -r');
    expect(String(hist2.CommandLine)).not.toContain('base64');
  });

  it('does nothing when switched off', () => {
    process.env.ARA_SSH_FIX = '0';
    const original = `ssh h "echo \\"x\\" | wc -c"`;
    const t = trackTranslatedToolCall('m', 'run_command', { CommandLine: original }, 'call_x2');
    expect(t.args.CommandLine).toBe(original);
  });
});
