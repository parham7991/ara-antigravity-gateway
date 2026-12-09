/**
 * v3.7 guards end-to-end over REAL sockets: the actual gateway server, a
 * mock OpenAI-style upstream, IDE-shaped requests.
 *
 *  - language guard: an Arabic answer to a Persian question is replaced
 *    (stream and non-stream) and the retry carries the language reminder;
 *  - command brake: a force push in the model's answer reaches the IDE as a
 *    question, not as a tool call; "yes" lets it through;
 *  - slim prompt: the upstream gets the shorter skill list;
 *  - task routes: "@ara:model" sends the turn to that model;
 *  - budget: a model over its daily limit hands over to a free model.
 * Nothing here touches the user's real ~/.ara/gateway config.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';

const h = vi.hoisted(() => ({ home: '' }));

vi.mock('../src/platform/paths', async () => {
  const fsMod = await import('fs');
  const osMod = await import('os');
  const pathMod = await import('path');
  if (!h.home) h.home = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'ara-guards-e2e-'));
  process.env.ARA_UNIFIED_KEY_FILE = pathMod.join(h.home, 'unified_key.json');
  const dataDir = () => {
    const d = pathMod.join(h.home, '.ara', 'gateway');
    fsMod.mkdirSync(d, { recursive: true });
    return d;
  };
  return {
    homeDir: () => h.home,
    dataDir,
    dataFile: (n: string) => pathMod.join(dataDir(), n),
    logDir: () => pathMod.join(dataDir(), 'logs'),
    migrateLegacyData: () => [],
  };
});
vi.mock('../src/platform/log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../src/platform/keystore', () => ({
  keyringProtectionMode: () => 'plain',
  encryptModels: (m: unknown[]) => m,
  decryptModels: (m: unknown[]) => m,
  isDecryptionFailure: (v: unknown) => v === 'DECRYPTION_FAILED' || v === 'DECRYPTION_FAILED_STORAGE_UNAVAILABLE',
  backupFile: () => {},
  encryptString: (s: string) => s,
  decryptString: (s: string) => s,
}));

import { startProxy, stopProxy, getProxyPort } from '../src/gateway/server';
import { setGuardSettingsFile } from '../src/gateway/guardSettings';
import { BRAKE_MARK } from '../src/gateway/commandGuard';
import { LANG_MARK } from '../src/gateway/langGuard';
import { setUsageFile, usageSnapshot, flushUsage, recordUsage } from '../src/gateway/usage';

const FA = 'سلام، فایل تنظیمات را بررسی کردم و مشکل در اتصال ردیس بود. حالا درست شده و سرویس دوباره کار می‌کند.';
const AR = 'مرحبا، لقد قمت بفحص ملف الإعدادات وكانت المشكلة في الاتصال. يمكنك الآن تشغيل الخدمة مرة أخرى، هذا هو الحل.';

const seen: Record<string, unknown>[] = [];

function systemOf(b: Record<string, unknown>): string {
  const msgs = (b.messages || []) as { role: string; content: unknown }[];
  return msgs.filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
}
function lastUser(b: Record<string, unknown>): string {
  const msgs = (b.messages || []) as { role: string; content: unknown }[];
  const u = msgs.filter((m) => m.role === 'user').pop();
  return u ? (typeof u.content === 'string' ? u.content : JSON.stringify(u.content)) : '';
}

const upstream = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c: Buffer) => (raw += c.toString('utf-8')));
  req.on('end', () => {
    const body = JSON.parse(raw) as Record<string, unknown>;
    seen.push(body);
    const model = String(body.model);
    const wantsPush = /push/i.test(lastUser(body));
    const text = model === 'arabic' && !systemOf(body).includes(LANG_MARK) ? AR : FA;
    const call = model === 'helper' && wantsPush;
    if (body.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const send = (o: unknown): boolean => res.write(`data: ${JSON.stringify(o)}\n\n`);
      if (call) {
        send({ model, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'run_command', arguments: '{"CommandLine":"git push --force origin main","Cwd":"/r"}' } }] } }] });
        send({ model, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] });
      } else {
        for (const piece of text.match(/.{1,12}/gsu) || []) send({ model, choices: [{ index: 0, delta: { content: piece } }] });
        send({ model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
      }
      res.end('data: [DONE]\n\n');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify(
        call
          ? { model, choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'run_command', arguments: '{"CommandLine":"git push --force origin main","Cwd":"/r"}' } }] }, finish_reason: 'tool_calls' }] }
          : { model, choices: [{ message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 600 } } },
      ),
    );
  });
});

const dir = (): string => path.join(h.home, '.ara', 'gateway');
function writeGuards(g: Record<string, unknown>): void {
  fs.writeFileSync(path.join(dir(), 'guards.json'), JSON.stringify(g));
  setGuardSettingsFile(null); // drop the 1 s cache
}

beforeAll(async () => {
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()));
  const port = (upstream.address() as import('net').AddressInfo).port;
  fs.mkdirSync(dir(), { recursive: true });
  const m = (displayName: string, externalModelName: string) => ({
    name: `models/${displayName}`, displayName, description: 'e2e', provider: 'openai', apiKey: 'k',
    apiUrl: `http://127.0.0.1:${port}/v1/chat/completions`, externalModelName, maxRetries: 0, timeout: 5000,
  });
  fs.writeFileSync(path.join(dir(), 'custom_models.json'), JSON.stringify({ models: [m('ar-model', 'arabic'), m('helper-free', 'helper')] }));
  await startProxy();
}, 15_000);

afterAll(async () => {
  await stopProxy();
  await new Promise<void>((r) => {
    upstream.close(() => r());
    upstream.closeAllConnections();
  });
  setUsageFile(null);
  fs.rmSync(h.home, { recursive: true, force: true });
});

beforeEach(() => {
  seen.length = 0;
  writeGuards({});
});

function post(urlPath: string, body: unknown): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const req = http.request(
      { host: '127.0.0.1', port: getProxyPort(), path: urlPath, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': data.length } },
      (res) => {
        let out = '';
        res.on('data', (c: Buffer) => (out += c.toString('utf-8')));
        res.on('end', () => resolve({ status: res.statusCode || 0, text: out }));
      },
    );
    req.on('error', reject);
    req.end(data);
  });
}

const STREAM = '/v1internal:streamGenerateContent?alt=sse';
const ONCE = '/v1internal:generateContent';

function ide(model: string, contents: unknown[], system = '<identity>You are Antigravity</identity>') {
  return {
    model: `custom-openai-${model}`,
    request: {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      tools: [{ functionDeclarations: [{ name: 'run_command', description: 'run', parameters: { type: 'OBJECT', properties: { CommandLine: { type: 'STRING' }, Cwd: { type: 'STRING' } } } }] }],
    },
  };
}
const ask = (text: string) => [{ role: 'user', parts: [{ text: `<USER_REQUEST>${text}</USER_REQUEST>` }] }];

/** Answer text and tool calls from an SSE or JSON gateway response. */
function readAnswer(raw: string): { text: string; calls: string[] } {
  const chunks = raw.trim().startsWith('{') ? [JSON.parse(raw)] : raw.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)));
  let text = '';
  const calls: string[] = [];
  for (const c of chunks) {
    for (const cand of c.response?.candidates || []) {
      for (const p of cand.content?.parts || []) {
        if (typeof p.text === 'string' && !p.thought) text += p.text;
        if (p.functionCall) calls.push(JSON.stringify(p.functionCall));
      }
    }
  }
  return { text, calls };
}

describe('guards end-to-end', () => {
  it('language guard (stream): an Arabic answer never reaches the IDE', async () => {
    const r = await post(STREAM, ide('arabic', ask('ردیس رو درست کن لطفا')));
    expect(r.status).toBe(200);
    const a = readAnswer(r.text);
    expect(a.text).toBe(FA);
    expect(a.text).not.toContain('لقد');
    expect(seen.length).toBe(2);
    expect(systemOf(seen[1])).toContain(LANG_MARK);
  });

  it('language guard (non-stream): same, and off means off', async () => {
    const r = await post(ONCE, ide('arabic', ask('ردیس رو درست کن لطفا')));
    expect(readAnswer(r.text).text).toBe(FA);
    expect(seen.length).toBe(2);
    seen.length = 0;
    writeGuards({ languageGuard: false });
    const r2 = await post(ONCE, ide('arabic', ask('ردیس رو درست کن لطفا')));
    expect(readAnswer(r2.text).text).toBe(AR);
    expect(seen.length).toBe(1);
  });

  it('language guard leaves a right-language answer alone (one upstream call)', async () => {
    const r = await post(STREAM, ide('helper', ask('سرور رو چک کن')));
    expect(readAnswer(r.text).text).toBe(FA);
    expect(seen.length).toBe(1);
  });

  it('command brake: a force push comes back as a question, "yes" lets it run', async () => {
    for (const url of [STREAM, ONCE]) {
      const r = await post(url, ide('helper', ask('push my fix')));
      const a = readAnswer(r.text);
      expect(a.calls, url).toEqual([]);
      expect(a.text).toContain(BRAKE_MARK);
      expect(a.text).toContain('git push --force origin main');
    }
    const approved = [
      ...ask('push my fix'),
      { role: 'model', parts: [{ text: `${BRAKE_MARK} I stopped before a risky step` }] },
      { role: 'user', parts: [{ text: '<USER_REQUEST>yes, push it</USER_REQUEST>' }] },
    ];
    const r = await post(STREAM, ide('helper', approved));
    const a = readAnswer(r.text);
    expect(a.calls).toHaveLength(1);
    expect(a.calls[0]).toContain('git push --force origin main');
  });

  it('command brake off: the call goes through untouched', async () => {
    writeGuards({ commandBrake: false });
    const a = readAnswer((await post(STREAM, ide('helper', ask('push my fix')))).text);
    expect(a.calls).toHaveLength(1);
  });

  it('slim prompt: the upstream gets the short skill list', async () => {
    const skills = Array.from({ length: 30 }, (_, i) => `- s${i} (C:\\s\\s${i}\\SKILL.md): Skill ${i} does a thing well. ${'More detail. '.repeat(20)}`).join('\n');
    const sys = `<identity>You are Antigravity</identity>\n<skills>\nAvailable skills:\n${skills}\n</skills>\n<user_rules>keep this</user_rules>`;
    await post(ONCE, ide('helper', ask('سلام دوست من'), sys));
    const got = systemOf(seen[0]);
    expect(got).toContain('- s29 (C:\\s\\s29\\SKILL.md): Skill 29 does a thing well.');
    expect(got).not.toContain('More detail.');
    expect(got).toContain('<user_rules>keep this</user_rules>');
    expect(got.length).toBeLessThan(sys.length / 3);
  });

  it('prompt cache: cached tokens reach the usage page', async () => {
    const before = usageSnapshot().total.cached || 0;
    await post(ONCE, ide('helper', ask('سرور رو چک کن')));
    flushUsage();
    expect((usageSnapshot().total.cached || 0) - before).toBe(600);
  });

  it('task route: @ara:model sends the turn to that model', async () => {
    const r = await post(ONCE, ide('arabic', ask('سرور رو چک کن @ara:helper-free')));
    expect(readAnswer(r.text).text).toBe(FA);
    expect(seen.map((b) => b.model)).toEqual(['helper']);
  });

  it('task route: a sub-agent goes to its route model', async () => {
    writeGuards({ routes: { subagent: 'helper-free' } });
    const sys = '<System Prompt>\nWorker.\n</System Prompt>\n<subagent_reminder>\nYou are running as a subagent.\n</subagent_reminder>';
    await post(ONCE, ide('arabic', ask('سرور رو چک کن'), sys));
    expect(seen[0].model).toBe('helper');
  });

  it('budget: a model over its daily limit hands over to a free model', async () => {
    writeGuards({ budget: { perModel: { 'ar-model': 1 } } });
    await post(ONCE, ide('arabic', ask('سرور رو چک کن'))); // uses some tokens (maybe already over)
    seen.length = 0;
    await post(ONCE, ide('arabic', ask('سرور رو چک کن')));
    expect(seen.map((b) => b.model)).toEqual(['helper']);
  });

  it("enforces a free-looking model's per-model hard stop even when the global limit is also exceeded", async () => {
    recordUsage({ conv: '', title: '', model: 'helper-free', input: 100, output: 0 });
    writeGuards({ budget: { dailyTokens: 1, perModel: { 'helper-free': 1 }, hardStop: true } });
    const r = await post(ONCE, ide('helper', ask('hello')));
    expect(r.status).toBe(429);
    expect(seen).toHaveLength(0);
  });

  it.each([true, false])('hardStop=%s controls behavior when every fallback is over its cap', async (hardStop) => {
    recordUsage({ conv: '', title: '', model: 'ar-model', input: 100, output: 0 });
    recordUsage({ conv: '', title: '', model: 'helper-free', input: 100, output: 0 });
    writeGuards({ languageGuard: false, budget: { perModel: { 'ar-model': 1, 'helper-free': 1 }, hardStop } });
    const r = await post(ONCE, ide('arabic', ask('hello')));
    if (hardStop) {
      expect(r.status).toBe(429);
      expect(seen).toHaveLength(0);
    } else {
      expect(r.status).toBe(200);
      expect(seen.map((b) => b.model)).toEqual(['arabic']);
    }
  });

  it('dashboard API: read and change the guards', async () => {
    const r = await post('/api/guards', { languageGuard: false, routes: { think: 'helper-free' }, brakeRules: 'deny: npm install' });
    expect(r.status).toBe(200);
    const s = JSON.parse(r.text);
    expect(s.settings.languageGuard).toBe(false);
    expect(s.settings.routes.think).toBe('helper-free');
    expect(s.builtins.length).toBeGreaterThan(20);
    expect(s.models.map((m: { name: string }) => m.name)).toEqual(['ar-model', 'helper-free']);
    expect(s.models[1].free).toBe(true);
  });
});
