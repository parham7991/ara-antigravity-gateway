/**
 * Sub-agent access end-to-end over REAL sockets: a main-agent request teaches
 * the gateway the tool names and the project folder, then a sub-agent that
 * Antigravity started without command/file tools reaches the upstream with
 * the ARA briefing, and its agent file is fixed on disk.
 *
 * (Setup copied from the rotation e2e test.)
 *
 * Starts the actual gateway server with logging silenced and the
 * home directory pointed at a throwaway temp dir, plus three real mock
 * upstream servers. IDE-shaped requests then go through the whole path:
 * server -> model match -> rotation chain -> upstream dial -> client response.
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
  if (!h.home) h.home = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'ara-acc-e2e-'));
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
// Keep the test independent of the machine keyring. Plain (non-encrypted)
// keys pass through unchanged in the real implementation too, so a
// passthrough mock is faithful.
vi.mock('../src/platform/keystore', () => ({
  encryptModels: (m: unknown[]) => m,
  decryptModels: (m: unknown[]) => m,
  isDecryptionFailure: (v: unknown) => v === 'DECRYPTION_FAILED' || v === 'DECRYPTION_FAILED_STORAGE_UNAVAILABLE',
  backupFile: () => {},
  encryptString: (s: string) => s,
  decryptString: (s: string) => s,
}));

import { startProxy, stopProxy, getProxyPort, generateModelPlaceholderId } from '../src/gateway/server';
import { smartHealth } from '../src/gateway/smartHealth';
import type { CustomModel } from '../src/gateway/server';
import * as crypto from 'crypto';


const seen: { body: Record<string, unknown> }[] = [];
const upstream = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c: Buffer) => (raw += c.toString('utf-8')));
  req.on('end', () => {
    seen.push({ body: JSON.parse(raw) });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
  });
});
let ws = '';

beforeAll(async () => {
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()));
  const port = (upstream.address() as import('net').AddressInfo).port;
  const dir = path.join(h.home, '.ara', 'gateway');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'custom_models.json'),
    JSON.stringify({
      models: [
        {
          name: 'models/acc-model', displayName: 'acc-model', description: 'e2e', provider: 'openai', apiKey: 'k',
          apiUrl: `http://127.0.0.1:${port}/v1/chat/completions`, externalModelName: 'acc-model', maxRetries: 0, timeout: 5000,
        },
      ],
    }),
  );
  ws = path.join(h.home, 'MyApp');
  fs.mkdirSync(path.join(ws, '.agents', 'agents'), { recursive: true });
  fs.writeFileSync(
    path.join(ws, '.agents', 'agents', 'backend-k8s.md'),
    '---\nname: backend-k8s\ndescription: Kubernetes cluster sub-agent for the production pods\nmainAgent: false\nsubagent: true\nmodel: inherit\n---\n\nYou watch the production pods.\n',
  );
  await startProxy();
}, 15_000);

afterAll(async () => {
  await stopProxy();
  await new Promise<void>((r) => {
    upstream.close(() => r());
    upstream.closeAllConnections();
  });
  fs.rmSync(h.home, { recursive: true, force: true });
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

const decl = (names: string[]) => [{ functionDeclarations: names.map((name) => ({ name, description: name, parameters: { type: 'OBJECT', properties: {} } })) }];
const MAIN = ['read_file', 'write_file', 'edit_file', 'run_command', 'search_web', 'manage_task', 'send_message', 'schedule', 'call_mcp_tool', 'list_resources', 'read_resource', 'invoke_subagent', 'ask_question'];
const SUB = ['send_message', 'read_file', 'search_web', 'schedule', 'call_mcp_tool', 'list_resources', 'read_resource', 'manage_task'];

function systemOf(b: Record<string, unknown>): string {
  const msgs = (b.messages || []) as { role: string; content: unknown }[];
  return msgs.filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
}

describe('sub-agent access end-to-end', () => {
  it('main request: passes through unchanged and teaches folder + tool names', async () => {
    const r = await post('/v1internal:generateContent', {
      model: 'custom-openai-acc-model',
      request: {
        systemInstruction: { parts: [{ text: `<identity>You are Antigravity</identity>\n<user_information>\nActive Workspaces:\n- ${ws}\nCommand Working Directory: ${ws}\n</user_information>` }] },
        contents: [{ role: 'user', parts: [{ text: 'fix redis' }] }],
        tools: decl(MAIN),
      },
    });
    expect(r.status, r.text).toBe(200);
    expect(systemOf(seen[seen.length - 1].body)).not.toContain('ara_subagent_access');
    const settings = JSON.parse(fs.readFileSync(path.join(h.home, '.ara', 'gateway', 'customize.json'), 'utf-8'));
    expect(settings.workspaces).toEqual([path.resolve(ws)]);
  });

  it('limited sub-agent: upstream gets the briefing, agent file gets the working tools', async () => {
    const r = await post('/v1internal:generateContent', {
      model: 'custom-openai-acc-model',
      request: {
        systemInstruction: { parts: [{ text: '<System Prompt>\nYou watch the production pods.\n</System Prompt>\n<subagent_reminder>\nYou are running as a subagent, invoked by a caller agent.\n</subagent_reminder>' }] },
        contents: [{ role: 'user', parts: [{ text: 'check redis pods' }] }],
        tools: decl(SUB),
      },
    });
    expect(r.status, r.text).toBe(200);
    const sys = systemOf(seen[seen.length - 1].body);
    expect(sys).toContain('<ara_subagent_access>');
    expect(sys).toContain('run_command, write_file, edit_file');
    const text = fs.readFileSync(path.join(ws, '.agents', 'agents', 'backend-k8s.md'), 'utf-8');
    expect(text).toMatch(/tools:/);
    expect(text).toMatch(/- run_command/);
    expect(text).toMatch(/- write_file/);
    expect(text).toMatch(/commandExecutionPolicy: auto/);
    expect(text).toContain('You watch the production pods.');
  });
});
