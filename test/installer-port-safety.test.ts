import * as http from 'node:http';
import * as net from 'node:net';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { freePort, isLoopbackPortFree } from '../src/installer/system';

let child: ChildProcessWithoutNullStreams | null = null;
let server: http.Server | null = null;
afterEach(async () => {
  if (child && child.exitCode === null) { child.kill(); await once(child, 'exit').catch(() => undefined); }
  child = null;
  if (server?.listening) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = null;
});

describe('installer port safety (loopback fixtures)', () => {
  it('does not kill or send shutdown to an unrelated Node listener', async () => {
    const code = `const http=require('http');let shutdown=false;const s=http.createServer((q,r)=>{if(q.url==='/ara/health'){r.end(JSON.stringify({service:'unrelated'}));}else if(q.url==='/ara/shutdown'){shutdown=true;r.statusCode=500;r.end('SHUTDOWN');}else r.end(shutdown?'shutdown-requested':'alive');});s.listen(0,'127.0.0.1',()=>console.log(s.address().port));`;
    child = spawn(process.execPath, ['-e', code], { stdio: ['pipe', 'pipe', 'pipe'] });
    const [chunk] = await once(child.stdout, 'data');
    const port = Number(String(chunk).trim());
    expect(port).toBeGreaterThan(0);
    expect(await isLoopbackPortFree(port)).toBe(false);
    const result = await freePort(port);
    expect(result.freed).toBe(false);
    expect(child.exitCode).toBeNull();
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('alive');
    // If the unrelated service got a shutdown POST it would answer 500; it is
    // never accepted as the gateway and the child is still alive above.
  });

  it('requests graceful shutdown of an identifying fixture without killing it', async () => {
    let shutdowns = 0;
    server = http.createServer((req, res) => {
      if (req.url === '/ara/health') return res.end(JSON.stringify({ service: 'ara-gateway' }));
      if (req.url === '/ara/shutdown' && req.method === 'POST') {
        shutdowns++; res.statusCode = 202; res.end(); server!.close(); return;
      }
      res.statusCode = 404; res.end();
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const port = (server.address() as net.AddressInfo).port;
    expect((await freePort(port)).freed).toBe(true);
    expect(shutdowns).toBe(1);
    expect(await isLoopbackPortFree(port)).toBe(true);
  });

  it('returns unavailable for a non-HTTP listener and leaves it running', async () => {
    const raw = net.createServer((socket) => socket.destroy());
    raw.listen(0, '127.0.0.1'); await once(raw, 'listening');
    try {
      const port = (raw.address() as net.AddressInfo).port;
      expect((await freePort(port)).freed).toBe(false);
      expect(raw.listening).toBe(true);
    } finally { await new Promise<void>((resolve) => raw.close(() => resolve())); }
  });
});
