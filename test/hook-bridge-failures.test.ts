import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { bridgeScript } from '../src/gateway/phone/install';

describe('hook bridge response boundaries', () => {
  it('falls open on non-200, malformed or non-object JSON, but forwards objects without decision validation', async () => {
    let status = 200, body = '';
    const server = http.createServer((_req, res) => { res.writeHead(status); res.end(body); });
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ara-hook-boundary-'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const port = (server.address() as net.AddressInfo).port;
      const file = path.join(dir, 'bridge.js');
      writeFileSync(file, bridgeScript(port));
      const run = (): Promise<string> => new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [file, 'PreToolUse']);
        let output = '';
        child.stdout.on('data', (chunk) => { output += chunk; });
        child.on('error', reject);
        child.on('close', (code) => code === 0 ? resolve(output) : reject(new Error(`bridge exited ${code}`)));
        child.stdin.end('{}');
      });
      for (const [responseStatus, responseBody] of [[503, '{"decision":"deny"}'], [200, '{broken'], [200, '"deny"'], [200, '0']] as const) {
        status = responseStatus; body = responseBody;
        expect(await run()).toBe('{"decision":"allow"}');
      }
      status = 200;
      for (const responseBody of ['null', '{}', '{"decision":"deny"}']) {
        body = responseBody;
        expect(await run()).toBe(responseBody);
      }
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);
});
