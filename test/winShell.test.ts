/**
 * Everyday commands made to work on Windows PowerShell 5.1.
 *
 * The samples are commands that failed in real Antigravity sessions on
 * Windows. When PowerShell (pwsh) is installed the rewritten lines are also
 * executed, so the checks cover behaviour and not only the text.
 */
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fixWindowsCommand, unwrapWindowsCommand, shellFixEnabled } from '../src/gateway/translators/winShell';
import { trackTranslatedToolCall, restoreRewrittenArgs } from '../src/gateway/translators/utils';
import { rewrittenCommands } from '../src/gateway/shared';

const NO_TOOLS = { has: () => false };
const ALL_TOOLS = { has: () => true };

const PWSH = (() => {
  for (const p of ['pwsh', '/tmp/pwsh/pwsh']) {
    try {
      const r = spawnSync(p, ['-NoProfile', '-Command', '1'], { encoding: 'utf8' });
      if (r.status === 0) return p;
    } catch {
      /* not installed */
    }
  }
  return '';
})();
const HAS_PY = spawnSync('python3', ['-c', 'pass']).status === 0;

function fix(cmd: string, tools = NO_TOOLS): string {
  const out = fixWindowsCommand(cmd, 't', tools);
  expect(out, cmd).not.toBeNull();
  return out as string;
}
/** Rewritten line without the trailing comment that carries the original. */
function body(cmd: string, tools = NO_TOOLS): string {
  return fix(cmd, tools).replace(/ # ara-original:[A-Za-z0-9+/=]+$/, '');
}
const IS_WIN = process.platform === 'win32';
/** Windows PowerShell 5.1 on Windows (what Antigravity uses), pwsh elsewhere. */
const SHELL = IS_WIN ? 'powershell.exe' : PWSH;
function run(cmd: string): { rc: number | null; out: string } {
  const r = spawnSync(SHELL, ['-NoProfile', '-NonInteractive', '-Command', fix(cmd)], { encoding: 'utf8' });
  return { rc: r.status, out: (r.stdout || '').replace(/\x1b\[[0-9;]*m/g, '').trim() };
}

describe('fixWindowsCommand: rewrites', () => {
  it('curl becomes curl.exe (PowerShell maps curl to Invoke-WebRequest)', () => {
    expect(body('curl -X GET https://agent.example.com/api/info --max-time 10')).toBe(
      'curl.exe -X GET https://agent.example.com/api/info --max-time 10',
    );
    expect(body('curl -s "https://h/x?a=1&b=2" -H "PRIVATE-TOKEN: t"')).toBe('curl.exe -s "https://h/x?a=1&b=2" -H "PRIVATE-TOKEN: t"');
  });

  it('ls -la, rm -rf, mkdir -p and cp -r get PowerShell forms', () => {
    expect(body('ls -la e:/AI/ANTI/OFFL/')).toBe('Get-ChildItem -Force e:/AI/ANTI/OFFL/');
    expect(body('ls -laR src')).toBe('Get-ChildItem -Force -Recurse src');
    expect(body('mkdir -p dist/assets')).toBe('New-Item -ItemType Directory -Force -Path dist/assets | Out-Null');
    expect(body('cp -r a b')).toBe('Copy-Item -Recurse -Force a b');
    expect(body('rm -rf dist build')).toBe('Remove-Item -Recurse -Force -ErrorAction SilentlyContinue dist,build');
  });

  it('never rewrites rm on / or *', () => {
    expect(fixWindowsCommand('rm -rf /', 't', NO_TOOLS)).toBeNull();
    expect(fixWindowsCommand('rm -rf *', 't', NO_TOOLS)).toBeNull();
  });

  it('&& and || become flag-tracked statements', () => {
    expect(body('cd "e:/AI/x y" && git status')).toBe(
      'cd "e:/AI/x y"; $ara_ok=$?; if ($ara_ok) { git status; $ara_ok=$? }; if (-not $ara_ok) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }',
    );
    expect(body('a || b')).toContain('if (-not $ara_ok) { b; $ara_ok=$? }');
  });

  it('/dev/null redirections become $null', () => {
    expect(body('npm run build 2>/dev/null')).toBe('npm run build 2>$null');
    expect(body('node x.js > /dev/null')).toBe('node x.js > $null');
    expect(body('node x.js &>/dev/null')).toBe('node x.js *> $null');
  });

  it('head, tail, grep, wc after a pipe use cmdlets when the tools are missing', () => {
    expect(body('git log --oneline | head -5')).toBe('git log --oneline | Select-Object -First 5');
    expect(body('npm ls | tail -n 20')).toBe('npm ls | Select-Object -Last 20');
    expect(body('docker ps | grep -i web')).toBe("docker ps | Select-String -Pattern 'web'");
    expect(body('docker ps | grep -v web')).toBe("docker ps | Select-String -Pattern 'web' -CaseSensitive -NotMatch");
    expect(body('git status | wc -l')).toBe('git status | Measure-Object -Line | Select-Object -ExpandProperty Lines');
    expect(body('head -n 30 app.log')).toBe('Get-Content app.log -TotalCount 30');
    expect(body('tail -50 app.log')).toBe('Get-Content app.log -Tail 50');
  });

  it('keeps head, grep and friends when the real tools are installed', () => {
    expect(fixWindowsCommand('git log | head -5', 't', ALL_TOOLS)).toBeNull();
    expect(fixWindowsCommand('git log | grep fix', 't', ALL_TOOLS)).toBeNull();
  });

  it('export sets $env: variables', () => {
    expect(body('export NODE_ENV=production DEBUG="a b"')).toBe("$env:NODE_ENV='production'; $env:DEBUG='a b'");
  });

  it('inline python with quotes runs from a temp file', () => {
    const out = body('python -c "import json; print(json.dumps({\\"a\\": 1}))"');
    expect(out).toMatch(/^\$ara_s1=\[IO\.Path\]::Combine\(\[IO\.Path\]::GetTempPath\(\),'ara_t_1\.py'\); \[IO\.File\]::WriteAllBytes/);
    expect(out).toContain('; python $ara_s1; $ara_rc=$LASTEXITCODE; Remove-Item $ara_s1');
    const b64 = /FromBase64String\('([^']+)'\)/.exec(out)![1];
    expect(Buffer.from(b64, 'base64').toString('utf8')).toBe('import json; print(json.dumps({"a": 1}))');
  });

  it('simple inline scripts and plain PowerShell lines are left alone', () => {
    for (const c of [
      'python -c print(1)',
      'python script.py',
      'Get-ChildItem -Recurse | Select-Object Name',
      'git status # just looking',
      'npm start &',
      '',
    ]) {
      expect(fixWindowsCommand(c, 't', NO_TOOLS), c).toBeNull();
    }
  });

  it('keeps the original command for the history view', () => {
    const cmd = 'cd app && npm test | tail -n 5';
    expect(unwrapWindowsCommand(fix(cmd))).toBe(cmd);
    expect(unwrapWindowsCommand('Get-ChildItem')).toBeNull();
    expect(fixWindowsCommand(fix(cmd), 't', NO_TOOLS)).toBeNull();
  });
});

describe.skipIf(!SHELL)('fixWindowsCommand: rewritten lines run in PowerShell (node only, also on Windows)', { timeout: 60_000 }, () => {
  const tmp = path.join(os.tmpdir(), `ara_ws_${process.pid}`);
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('&& / || keep POSIX meaning and exit codes', () => {
    expect(run('node -e "process.exit(1)" && echo no || echo yes')).toEqual({ rc: 0, out: 'yes' });
    expect(run('echo A && node -e "process.exit(4)"')).toEqual({ rc: 4, out: 'A' });
  });

  it('inline node scripts keep their quotes and exit code', () => {
    expect(run('node -e "console.log(\\"a\\" + \'b\')"')).toEqual({ rc: 0, out: 'ab' });
    expect(run('node -e "console.log(\\"x\\"); process.exit(3)"')).toEqual({ rc: 3, out: 'x' });
  });

  it('rm -rf, mkdir -p, ls -la, /dev/null and head', () => {
    const r = run(`rm -rf '${tmp}${path.sep}missing' && mkdir -p '${tmp}${path.sep}a${path.sep}b' && echo made`);
    expect(r).toEqual({ rc: 0, out: 'made' });
    expect(fs.existsSync(path.join(tmp, 'a', 'b'))).toBe(true);
    expect(run(`ls -la '${tmp}'`).out).toContain('a');
    expect(run('echo hi > /dev/null && echo done').out).toBe('done');
    expect(run('node -e "console.log(\\"1\\\\n2\\\\n3\\")" | head -n 2').out.split(/\r?\n/)).toEqual(['1', '2']);
  });

  it.skipIf(!IS_WIN)('curl works through curl.exe', () => {
    const r = run('curl --version');
    expect(r.rc).toBe(0);
    expect(r.out).toMatch(/^curl /);
  });
});

describe.skipIf(!PWSH || IS_WIN)('fixWindowsCommand: rewritten lines really run in PowerShell', { timeout: 60_000 }, () => {
  it('&& / || keep POSIX meaning and exit codes', () => {
    expect(run('false && echo no || echo yes')).toEqual({ rc: 0, out: 'yes' });
    expect(run('true && echo A && false')).toEqual({ rc: 1, out: 'A' });
  });

  it('rm -rf of a missing path still counts as success', () => {
    const dir = `/tmp/ara_ws_${process.pid}`;
    const r = run(`rm -rf ${dir}/missing && mkdir -p ${dir}/a/b && echo made`);
    expect(r).toEqual({ rc: 0, out: 'made' });
    expect(fs.existsSync(`${dir}/a/b`)).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('pipes into head / tail / grep / wc', () => {
    expect(run('printf "a\\nb\\nc\\n" | head -n 2').out).toBe('a\nb');
    expect(run('printf "a\\nb\\nc\\n" | tail -1').out).toBe('c');
    expect(run('printf "a\\nb\\nc\\n" | wc -l').out).toBe('3');
    expect(run('echo hi > /dev/null && echo done').out).toBe('done');
  });

  it.skipIf(!HAS_PY)('inline python keeps quotes, $ and exit codes; temp file is removed', () => {
    expect(run('python3 -c "\nd = {\\"a\\": 1}\nprint(f\\"value: {d[\'a\']} \\$HOME\\")\n"')).toEqual({ rc: 0, out: 'value: 1 $HOME' });
    expect(run('python3 -c "import sys; print(\\"x\\"); sys.exit(3)"')).toEqual({ rc: 3, out: 'x' });
    expect(run('echo \'{"n":"ok"}\' | python3 -c "import sys,json; print(json.load(sys.stdin)[\\"n\\"])"').out).toBe('ok');
    expect(run('export FOO=bar && python3 -c "import os; print(\\"FOO=\\" + os.environ[\\"FOO\\"])"').out).toBe('FOO=bar');
    expect(fs.readdirSync(os.tmpdir()).some((f) => f.startsWith('ara_t_'))).toBe(false);
  });
});

describe('run_command integration', () => {
  const saved = { ssh: process.env.ARA_SSH_FIX, shell: process.env.ARA_SHELL_FIX };
  afterEach(() => {
    process.env.ARA_SSH_FIX = saved.ssh;
    process.env.ARA_SHELL_FIX = saved.shell;
    if (saved.ssh === undefined) delete process.env.ARA_SSH_FIX;
    if (saved.shell === undefined) delete process.env.ARA_SHELL_FIX;
    rewrittenCommands.clear();
  });

  it('ARA_SHELL_FIX switches the everyday fixes on and off', () => {
    process.env.ARA_SHELL_FIX = '0';
    expect(shellFixEnabled()).toBe(false);
    process.env.ARA_SHELL_FIX = '1';
    expect(shellFixEnabled()).toBe(true);
  });

  it('a translated run_command is rewritten and shows the original in history', () => {
    process.env.ARA_SHELL_FIX = '1';
    const cmd = 'cd web && curl -s http://localhost:3000/health';
    const tc = trackTranslatedToolCall('m', 'run_command', { CommandLine: cmd, Cwd: 'C:\\w' }, 'call-ws-1');
    const ran = String((tc.args as Record<string, unknown>).CommandLine);
    expect(ran).toContain('curl.exe -s http://localhost:3000/health');
    expect(ran).toContain('$ara_ok');
    expect((restoreRewrittenArgs('call-ws-1', 'run_command', tc.args) as Record<string, unknown>).CommandLine).toBe(cmd);
    rewrittenCommands.clear(); // after a gateway restart
    expect((restoreRewrittenArgs('call-ws-1', 'run_command', tc.args) as Record<string, unknown>).CommandLine).toBe(cmd);
  });

  it('ssh lines still go through the ssh fix first', () => {
    process.env.ARA_SHELL_FIX = '1';
    process.env.ARA_SSH_FIX = '1';
    const tc = trackTranslatedToolCall('m', 'run_command', { CommandLine: 'sleep 2 && ssh root@h "uptime"' }, 'call-ws-2');
    const ran = String((tc.args as Record<string, unknown>).CommandLine);
    expect(ran.startsWith('ssh root@h ')).toBe(true);
    expect(ran).not.toContain('$ara_ok');
  });

  it('nothing changes when both fixes are off', () => {
    process.env.ARA_SHELL_FIX = '0';
    process.env.ARA_SSH_FIX = '0';
    const tc = trackTranslatedToolCall('m', 'run_command', { CommandLine: 'ls -la && git status' }, 'call-ws-3');
    expect((tc.args as Record<string, unknown>).CommandLine).toBe('ls -la && git status');
  });
});
