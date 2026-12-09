/** Concurrent first creation by actual independent Node processes, synthetic data only. */
import { expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import ts from 'typescript';
import { decryptString, resetKeyCache } from '../src/platform/keystore';

it('publishes one complete keyring for multiple simultaneous creators', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-keyring-process-'));
  const src = (name: string) => fs.readFileSync(path.resolve('src/platform', name + '.ts'), 'utf8');
  const compile = (name: string) => fs.writeFileSync(path.join(dir, name + '.js'), ts.transpileModule(src(name), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
  compile('paths'); compile('jsonSafety'); compile('dpapi'); compile('keystore');
  const start = path.join(dir, 'start'); const ring = path.join(dir, 'keyring.key');
  const worker = path.join(dir, 'worker.cjs');
  fs.writeFileSync(worker, `const fs=require('fs');const k=require('./keystore');process.stdout.write('ready\\n');while(!fs.existsSync(process.argv[2])) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);try { process.stdout.write(k.encryptString('synthetic-concurrent-secret')+'\\n'); } catch(e) { process.stderr.write('encryption failed\\n');process.exitCode=1; }`);
  const children: ChildProcess[] = []; const outputs: string[] = []; const done: Promise<void>[] = []; const ready: Promise<void>[] = [];
  try {
    for (let i = 0; i < 8; i++) {
      const c = spawn(process.execPath, [worker, start], { env: { ...process.env, ARA_KEYRING_FILE: ring, ARA_DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] }); children.push(c); outputs[i] = '';
      ready.push(new Promise((resolve, reject) => { c.stdout!.on('data', (b: Buffer) => { outputs[i] += b.toString(); if (outputs[i].includes('ready\n')) resolve(); }); c.once('error', reject); c.once('exit', (code) => { if (code !== 0 && !outputs[i].includes('ready\n')) reject(new Error('creator exited before barrier')); }); }));
      done.push(new Promise((resolve, reject) => { c.once('error', reject); c.once('exit', (code) => code === 0 ? resolve() : reject(new Error('creator failed: ' + code))); }));
    }
    await Promise.all(ready); fs.writeFileSync(start, 'go'); await Promise.all(done);
    process.env.ARA_KEYRING_FILE = ring; resetKeyCache();
    for (const output of outputs) { const encrypted = output.trim().split('\n').at(-1)!; expect(encrypted).toMatch(/^ara1:/); expect(decryptString(encrypted)).toBe('synthetic-concurrent-secret'); }
    expect(Buffer.from(fs.readFileSync(ring, 'utf8'), 'base64')).toHaveLength(32);
    expect(fs.readdirSync(dir).filter((name) => name.includes('.ara-tmp-'))).toEqual([]);
  } finally {
    for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill();
    await Promise.allSettled(done); resetKeyCache(); delete process.env.ARA_KEYRING_FILE; fs.rmSync(dir, { recursive: true, force: true });
  }
}, 20000);
