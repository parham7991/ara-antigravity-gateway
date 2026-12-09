import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resetKeyCache } from '../src/platform/keystore';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as net from 'net';
import * as http from 'http';
import { spawn } from 'child_process';
import {
  setPhoneSettingsFile,
  setChatsDir,
  setTelegramTransport,
  savePhoneSettings,
  loadPhoneSettings,
  updatePhoneSettings,
  PHONE_DEFAULTS,
  handleHookEvent,
  handleUpdate,
  listChats,
  normWorkspace,
  releaseAll,
  maskToken,
} from '../src/gateway/phone/hub';
import { digestTranscript, startNote } from '../src/gateway/phone/transcript';
import { openTunnel } from '../src/gateway/phone/telegram';
import { bridgeScript, hookEntry, hookCommand } from '../src/gateway/phone/install';
import { setGuardSettingsFile, updateGuardSettings } from '../src/gateway/guardSettings';
import { resetBrakes, resetHookSeen, recentBrakes } from '../src/gateway/commandGuard';

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'ara-phone-'));
let storeFixture: string;
beforeEach(() => { storeFixture = tmp(); vi.stubEnv('ARA_DATA_DIR', storeFixture); vi.stubEnv('ARA_KEYRING_FILE', path.join(storeFixture, 'keyring.key')); resetKeyCache(); });
afterEach(() => { resetKeyCache(); vi.unstubAllEnvs(); fs.rmSync(storeFixture, { recursive: true, force: true }); });

function transcript(): string {
  const L = [
    { created_at: '2026-12-01T10:00:00Z', source: 'USER_EXPLICIT', type: 'USER_INPUT', content: '<USER_REQUEST>Build the login page</USER_REQUEST><ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>' },
    { created_at: '2026-12-01T10:00:05Z', source: 'MODEL', type: 'PLANNER_RESPONSE', model: 'free-elite', content: 'Starting.', tool_calls: [{ name: 'write_to_file', args: { TargetFile: '"E:\\\\app\\\\login.tsx"', CodeContent: 'x' } }] },
    { created_at: '2026-12-01T10:00:09Z', source: 'MODEL', type: 'PLANNER_RESPONSE', content: '', tool_calls: [{ name: 'run_command', args: { CommandLine: 'npm test', Cwd: 'E:\\app' } }] },
    { created_at: '2026-12-01T10:01:00Z', source: 'SYSTEM', type: 'USER_INPUT', content: 'internal task' },
    { created_at: '2026-12-01T10:02:00Z', source: 'MODEL', type: 'PLANNER_RESPONSE', content: 'The login page is ready and tests pass.' },
  ];
  return L.map((x) => JSON.stringify(x)).join('\n') + '\nnot json\n';
}

interface Sent {
  method: string;
  params: Record<string, unknown>;
}

describe('phone + chat memory', () => {
  let dir: string;
  let sent: Sent[];
  let nextId: number;

  beforeEach(() => {
    dir = tmp();
    setPhoneSettingsFile(path.join(dir, 'phone.json'));
    setGuardSettingsFile(path.join(dir, 'guards.json'));
    resetBrakes();
    resetHookSeen();
    setChatsDir(path.join(dir, 'chats'));
    sent = [];
    nextId = 100;
    setTelegramTransport((async (_cfg: unknown, method: string, params: Record<string, unknown> = {}) => {
      sent.push({ method, params });
      if (method === 'sendMessage') return { message_id: nextId++, chat: { id: 42 } };
      if (method === 'getMe') return { username: 'ara_test_bot' };
      return true;
    }) as never);
  });
  afterEach(() => {
    releaseAll();
    setTelegramTransport(null);
    setPhoneSettingsFile(null);
    setGuardSettingsFile(null);
    setChatsDir(null);
  });

  it('reads an Antigravity transcript', () => {
    const d = digestTranscript(transcript());
    expect(d.title).toBe('Build the login page');
    expect(d.userMessages.length).toBe(1); // system input skipped
    expect(d.files).toEqual(['E:\\app\\login.tsx']);
    expect(d.commands).toEqual(['npm test']);
    expect(d.lastAnswer).toBe('The login page is ready and tests pass.');
    expect(d.models).toEqual(['free-elite']);
    expect(startNote([{ digest: d, updated: Date.UTC(2026, 11, 1) }])).toContain('Build the login page');
  });

  it('stores the token encrypted and keeps it on a masked save', () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: '123456789:AAsecretsecret', chatId: '42' });
    const raw = fs.readFileSync(path.join(dir, 'phone.json'), 'utf8');
    expect(raw).not.toContain('AAsecretsecret');
    expect(loadPhoneSettings().token).toBe('123456789:AAsecretsecret');
    updatePhoneSettings({ token: maskToken('123456789:AAsecretsecret'), waitMinutes: 999 });
    expect(loadPhoneSettings().token).toBe('123456789:AAsecretsecret');
    expect(loadPhoneSettings().chatId).toBe('42');
    expect(loadPhoneSettings().waitMinutes).toBe(240);
    expect(() => updatePhoneSettings({ proxy: 'ftp://x' })).toThrow();
    expect(() => updatePhoneSettings({ chatId: 'abc' })).toThrow();
  });

  it('Stop: backs up the chat and sends "done" (not away = no waiting)', async () => {
    const tp = path.join(dir, 'transcript.jsonl');
    fs.writeFileSync(tp, transcript());
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 't:1', chatId: '42' });
    const out = await handleHookEvent('Stop', { conversationId: 'abc-123', transcriptPath: tp, workspacePaths: ['file:///e:/app'], terminationReason: 'NO_TOOL_CALL' });
    expect(out).toEqual({});
    const chats = listChats();
    expect(chats.length).toBe(1);
    expect(chats[0].title).toBe('Build the login page');
    expect(fs.existsSync(path.join(dir, 'chats', 'abc-123', 'summary.md'))).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'chats', 'abc-123', 'chat.md'), 'utf8')).toContain('npm test');
    expect(sent.length).toBe(1);
    expect(String(sent[0].params.text)).toContain('✅ Done · Build the login page');
    expect(String(sent[0].params.text)).toContain('tests pass');
  });

  it('Stop in away mode: the owner reply becomes the next instruction', async () => {
    const tp = path.join(dir, 'transcript.jsonl');
    fs.writeFileSync(tp, transcript());
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 't:1', chatId: '42', away: true });
    const p = handleHookEvent('Stop', { conversationId: 'c1', transcriptPath: tp, terminationReason: 'NO_TOOL_CALL' });
    await new Promise((r) => setTimeout(r, 20));
    expect(sent[0].method).toBe('sendMessage');
    const mid = 100;
    // a stranger is ignored
    await handleUpdate({ update_id: 1, message: { message_id: 5, chat: { id: 999, type: 'private' }, text: 'rm -rf /' } });
    await handleUpdate({ update_id: 2, message: { message_id: 6, chat: { id: 42, type: 'private' }, text: 'now add a logout button', reply_to_message: { message_id: mid } } });
    const out = await p;
    expect(out.decision).toBe('continue');
    expect(String(out.reason)).toContain('now add a logout button');
    expect(String(out.reason)).not.toContain('rm -rf');
  });

  it('Stop in away mode: the "done for now" button lets the chat stop', async () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 't:1', chatId: '42', away: true, backup: false });
    const p = handleHookEvent('Stop', { conversationId: 'c2', lastUserInput: 'deploy', terminationReason: 'NO_TOOL_CALL' });
    await new Promise((r) => setTimeout(r, 20));
    await handleUpdate({ update_id: 3, callback_query: { id: 'q', from: { id: 42 }, message: { message_id: 100, chat: { id: 42 } }, data: 'stop' } });
    expect(await p).toEqual({});
  });

  it('user cancel never notifies; errors say why', async () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 't:1', chatId: '42', backup: false });
    await handleHookEvent('Stop', { conversationId: 'c3', terminationReason: 'USER_CANCELED' });
    expect(sent.length).toBe(0);
    await handleHookEvent('Stop', { conversationId: 'c3', lastUserInput: 'big job', terminationReason: 'MAX_TOKEN_BUDGET_EXCEEDED' });
    expect(String(sent[0].params.text)).toContain('⚠️ Stopped');
    expect(String(sent[0].params.text)).toContain('MAX_TOKEN_BUDGET_EXCEEDED');
  });

  it('PreToolUse: allow when not away; phone approval when away', async () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 't:1', chatId: '42', approveCommands: true });
    const call = { conversationId: 'c4', toolCall: { name: 'run_command', args: { CommandLine: 'git push --force' } } };
    // not away: the command brake makes Antigravity ask (force push is risky)
    const asked = await handleHookEvent('PreToolUse', call);
    expect(asked.decision).toBe('ask');
    expect(String(asked.reason)).toContain('force push');
    expect(await handleHookEvent('PreToolUse', { ...call, toolCall: { name: 'run_command', args: { CommandLine: 'git status' } } })).toEqual({ decision: 'allow' });
    savePhoneSettings({ ...loadPhoneSettings(), away: true });
    expect(await handleHookEvent('PreToolUse', { ...call, toolCall: { name: 'view_file', args: {} } })).toEqual({ decision: 'allow' });
    const p = handleHookEvent('PreToolUse', call);
    await new Promise((r) => setTimeout(r, 20));
    expect(String(sent[0].params.text)).toContain('git push --force');
    await handleUpdate({ update_id: 4, callback_query: { id: 'q', from: { id: 42 }, message: { message_id: 100, chat: { id: 42 } }, data: 'allow' } });
    expect(await p).toEqual({ decision: 'auto_approve' });
    const p2 = handleHookEvent('PreToolUse', call);
    await new Promise((r) => setTimeout(r, 20));
    await handleUpdate({ update_id: 5, message: { message_id: 9, chat: { id: 42 }, text: 'no, push to a branch' } });
    const d = await p2;
    expect(d.decision).toBe('deny');
    expect(String(d.reason)).toContain('push to a branch');
  });

  it('/back releases waiting chats and turns away mode off', async () => {
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 't:1', chatId: '42', away: true, backup: false });
    const p = handleHookEvent('Stop', { conversationId: 'c5', terminationReason: 'NO_TOOL_CALL' });
    await new Promise((r) => setTimeout(r, 20));
    await handleUpdate({ update_id: 6, message: { message_id: 10, chat: { id: 42 }, text: '/back' } });
    expect(await p).toEqual({});
    expect(loadPhoneSettings().away).toBe(false);
  });

  it('SessionStart: a new chat hears about the last chats of the same project only', async () => {
    const tp = path.join(dir, 'transcript.jsonl');
    fs.writeFileSync(tp, transcript());
    savePhoneSettings({ ...PHONE_DEFAULTS });
    await handleHookEvent('Stop', { conversationId: 'old-1', transcriptPath: tp, workspacePaths: ['E:\\App\\'] });
    const out = (await handleHookEvent('SessionStart', { conversationId: 'new-1', workspacePaths: ['file:///e:/app'] })) as { injectSteps?: { systemMessage: { systemMessage: string } }[] };
    expect(out.injectSteps?.[0].systemMessage.systemMessage).toContain('Build the login page');
    expect(await handleHookEvent('SessionStart', { conversationId: 'new-2', workspacePaths: ['file:///e:/other'] })).toEqual({});
    savePhoneSettings({ ...PHONE_DEFAULTS, startSummary: false });
    expect(await handleHookEvent('SessionStart', { conversationId: 'new-3', workspacePaths: ['file:///e:/app'] })).toEqual({});
    expect(normWorkspace('file:///E:/My%20App/')).toBe('e:/my app');
  });

  it('unknown events and bad input still get a valid answer', async () => {
    expect(await handleHookEvent('PostToolUse', {})).toEqual({});
    expect(await handleHookEvent('PreToolUse', {})).toEqual({ decision: 'allow' });
  });

  it('pairing: only while pairing is on, the first /start sets the chat id', async () => {
    const { startPairing } = await import('../src/gateway/phone/hub');
    savePhoneSettings({ ...PHONE_DEFAULTS, token: 't:1' });
    await handleUpdate({ update_id: 7, message: { message_id: 1, chat: { id: 77, type: 'private' }, text: '/start' } });
    expect(loadPhoneSettings().chatId).toBe('');
    startPairing();
    await handleUpdate({ update_id: 8, message: { message_id: 2, chat: { id: 77, type: 'private' }, text: '/start' } });
    expect(loadPhoneSettings().chatId).toBe('77');
  });
});

describe('command brake through the hook', () => {
  let dir: string;
  beforeEach(() => {
    dir = tmp();
    setPhoneSettingsFile(path.join(dir, 'phone.json'));
    setGuardSettingsFile(path.join(dir, 'guards.json'));
    resetBrakes();
    resetHookSeen();
  });
  afterEach(() => {
    setPhoneSettingsFile(null);
    setGuardSettingsFile(null);
  });

  it('asks for risky commands and edits, blocks deny rules, lets the rest run', async () => {
    updateGuardSettings({ brakeRules: 'deny: npm install => no installs on my PC\ndeny path: Modules/Billing => billing is off limits' });
    const pre = (name: string, args: Record<string, unknown>) => handleHookEvent('PreToolUse', { conversationId: 'b1', workspacePaths: [dir], toolCall: { name, args } });
    expect((await pre('run_command', { CommandLine: 'kubectl delete ns prod' })).decision).toBe('ask');
    expect((await pre('write_to_file', { TargetFile: '/home/me/.ssh/config' })).decision).toBe('ask');
    const d = await pre('run_command', { CommandLine: 'npm install left-pad' });
    expect(d.decision).toBe('deny');
    expect(String(d.reason)).toContain('no installs on my PC');
    expect((await pre('replace_file_content', { TargetFile: 'src/Modules/Billing/a.php' })).decision).toBe('deny');
    expect(await pre('run_command', { CommandLine: 'npm test' })).toEqual({ decision: 'allow' });
    expect(await pre('view_file', { AbsolutePath: '/home/me/.ssh/config' })).toEqual({ decision: 'allow' });
    expect(recentBrakes().map((b) => b.layer)).toEqual(['hook', 'hook', 'hook', 'hook']);
  });

  it('handles documented write_file and edit_file Path arguments without treating edit text as a path', async () => {
    updateGuardSettings({ brakeRules: 'deny path: Modules/Billing => billing is off limits' });
    const pre = (name: string, args: Record<string, unknown>) => handleHookEvent('PreToolUse', { toolCall: { name, args } });
    expect((await pre('write_file', { Path: '/repo/.ssh/config', Content: 'hello' })).decision).toBe('ask');
    expect((await pre('edit_file', { Path: 'src/Modules/Billing/a.ts', Target: 'old', Replacement: 'new' })).decision).toBe('deny');
    expect((await pre('edit_file', { Path: 'src/safe.ts', Target: '/repo/.ssh/config', Replacement: 'new' })).decision).toBe('allow');
  });

  it('brake off: everything is allowed (phone approval still works as before)', async () => {
    updateGuardSettings({ commandBrake: false });
    expect(await handleHookEvent('PreToolUse', { toolCall: { name: 'run_command', args: { CommandLine: 'git push --force' } } })).toEqual({ decision: 'allow' });
  });

  it('hooks.json gets PreToolUse for commands and file edits when the brake is on', () => {
    const e = hookEntry({ port: 50999, waitMinutes: 30, approveCommands: false, brake: true, platform: 'linux' }) as Record<string, { matcher?: string; hooks?: { timeout?: number }[] }[]>;
    expect(e.PreToolUse.map((x) => x.matcher)).toEqual(['run_command', 'write_to_file', 'replace_file_content', 'multi_replace_file_content', 'write_file', 'edit_file']);
    expect(e.PreToolUse[0].hooks![0].timeout).toBe(20);
    const e2 = hookEntry({ port: 50999, waitMinutes: 30, approveCommands: true, brake: true, platform: 'linux' }) as typeof e;
    expect(e2.PreToolUse[0].hooks![0].timeout).toBe(30 * 60 + 60);
  });
});

describe('hook bridge', () => {
  it('hooks.json entry has the right events, matcher and timeouts', () => {
    const e = hookEntry({ port: 50999, waitMinutes: 30, approveCommands: false, platform: 'win32' }) as Record<string, { timeout?: number; matcher?: string }[]>;
    expect(e.enabled).toBe(true);
    expect(e.Stop[0].timeout).toBe(30 * 60 + 60);
    expect(e.PreToolUse).toBeUndefined();
    const e2 = hookEntry({ port: 50999, waitMinutes: 5, approveCommands: true, platform: 'linux' }) as Record<string, { matcher?: string }[]>;
    expect(e2.PreToolUse[0].matcher).toBe('run_command');
    expect(hookCommand('Stop', 'win32')).toMatch(/hook\.cmd" Stop$|hook\.cmd Stop$/);
  });

  it('forwards to the gateway and falls back safely when it is down', async () => {
    const d = tmp();
    const srv = http.createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ got: req.url, hook: req.headers['x-ara-hook'], len: b.length }));
      });
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
    const port = (srv.address() as net.AddressInfo).port;
    const run = (p: number, ev: string): Promise<string> => {
      const f = path.join(d, `b${p}.js`);
      fs.writeFileSync(f, bridgeScript(p));
      return new Promise((resolve) => {
        const c = spawn(process.execPath, [f, ev]);
        let out = '';
        c.stdout.on('data', (x) => (out += x));
        c.on('close', () => resolve(out));
        c.stdin.end('{"conversationId":"x"}');
      });
    };
    const ok = JSON.parse(await run(port, 'Stop'));
    expect(ok).toEqual({ got: '/api/phone/event/Stop', hook: '1', len: 22 });
    srv.close();
    // nothing listening -> availability-oriented, fail-open fallback
    expect(await run(port, 'PreToolUse')).toBe('{"decision":"allow"}');
    expect(await run(port, 'Stop')).toBe('{}');
  }, 20000);
});

describe('proxy tunnel', () => {
  async function echoServer(): Promise<net.Server> {
    const s = net.createServer((c) => c.on('data', (d) => c.write(Buffer.concat([Buffer.from('echo:'), d]))));
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
    return s;
  }
  const portOf = (s: net.Server): number => (s.address() as net.AddressInfo).port;

  it('tunnels through a SOCKS5 proxy', async () => {
    const echo = await echoServer();
    const socks = net.createServer((c) => {
      let stage = 0;
      c.on('data', (d) => {
        if (stage === 0) {
          stage = 1;
          c.write(Buffer.from([5, 0]));
          return;
        }
        if (stage === 1) {
          stage = 2;
          const len = d[4];
          const port = d.readUInt16BE(5 + len);
          const up = net.connect(port, '127.0.0.1', () => {
            c.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
            c.pipe(up).pipe(c);
          });
        }
      });
    });
    await new Promise<void>((r) => socks.listen(0, '127.0.0.1', () => r()));
    const sock = await openTunnel(`socks5://127.0.0.1:${portOf(socks)}`, 'localhost', portOf(echo), 3000);
    const got = await new Promise<string>((r) => {
      sock.once('data', (x) => r(x.toString()));
      sock.write('hi');
    });
    expect(got).toBe('echo:hi');
    sock.destroy();
    socks.close();
    echo.close();
  });

  it('tunnels through an HTTP CONNECT proxy and reports refusals', async () => {
    const echo = await echoServer();
    const proxy = net.createServer((c) => {
      c.once('data', (d) => {
        const m = /CONNECT [^:]+:(\d+)/.exec(d.toString());
        if (!m || m[1] === '1') {
          c.end('HTTP/1.1 403 Forbidden\r\n\r\n');
          return;
        }
        const up = net.connect(Number(m[1]), '127.0.0.1', () => {
          c.write('HTTP/1.1 200 Connection established\r\n\r\n');
          c.pipe(up).pipe(c);
        });
      });
    });
    await new Promise<void>((r) => proxy.listen(0, '127.0.0.1', () => r()));
    const sock = await openTunnel(`http://127.0.0.1:${portOf(proxy)}`, 'localhost', portOf(echo), 3000);
    const got = await new Promise<string>((r) => {
      sock.once('data', (x) => r(x.toString()));
      sock.write('yo');
    });
    expect(got).toBe('echo:yo');
    sock.destroy();
    await expect(openTunnel(`http://127.0.0.1:${portOf(proxy)}`, 'localhost', 1, 3000)).rejects.toThrow(/403/);
    proxy.close();
    echo.close();
  });
});
