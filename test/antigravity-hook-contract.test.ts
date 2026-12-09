import { it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { bridgeScript, hookEntry } from '../src/gateway/phone/install';
import { handleHookEvent, setPhoneSettingsFile } from '../src/gateway/phone/hub';
import { setGuardSettingsFile, updateGuardSettings } from '../src/gateway/guardSettings';

it('runs the generated bridge with synthetic documented tool payloads over loopback', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-hook-contract-'));
  setPhoneSettingsFile(path.join(dir, 'phone.json'));
  setGuardSettingsFile(path.join(dir, 'guards.json'));
  updateGuardSettings({ commandBrake: true, brakeRules: 'deny path: private-area => restricted' });
  const server = http.createServer((req, res) => {
    let body = ''; req.setEncoding('utf8'); req.on('data', chunk => body += chunk);
    req.on('end', () => { void handleHookEvent('PreToolUse', JSON.parse(body)).then(result => {
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(result));
    }); });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as net.AddressInfo).port;
    const file = path.join(dir, 'bridge.js'); fs.writeFileSync(file, bridgeScript(port));
    const entry = hookEntry({ port, waitMinutes: 1, approveCommands: false, brake: true });
    const matchers = (entry.PreToolUse as { matcher: string }[]).map(e => e.matcher);
    async function run(name: string, args: Record<string, string>): Promise<Record<string, string>> {
      expect(matchers).toContain(name);
      return await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [file, 'PreToolUse']); let output = '';
        child.stdout.on('data', c => output += String(c)); child.on('error', reject);
        child.on('close', code => { if (code !== 0) return reject(new Error(`bridge exit ${code}`)); try { resolve(JSON.parse(output)); } catch (e) { reject(e); } });
        child.stdin.end(JSON.stringify({ hookEventName: 'PreToolUse', toolCall: { name, args } }));
      });
    }
    expect((await run('write_file', { Path: 'private-area/test.txt', Content: 'fictional' })).decision).toBe('deny');
    expect((await run('edit_file', { Path: 'safe.txt', Target: 'private-area', Replacement: 'fictional' })).decision).toBe('allow');
    expect((await run('edit_file', { Path: 'private-area/test.txt', Target: 'x', Replacement: 'y' })).decision).toBe('deny');
    expect((await run('write_to_file', { TargetFile: 'private-area/test.txt', CodeContent: 'fictional' })).decision).toBe('deny');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    setPhoneSettingsFile(null); setGuardSettingsFile(null); fs.rmSync(dir, { recursive: true, force: true });
  }
}, 15_000);
