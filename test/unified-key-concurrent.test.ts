/** Synthetic multiple-process creation; no real gateway key or user data. */
import { expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import ts from 'typescript';

it('concurrent cooperating creators never return different persisted unified keys', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-unified-procs-'));
  for (const sub of ['gateway', 'platform']) fs.mkdirSync(path.join(dir, sub));
  for (const name of ['gateway/unifiedGateway', 'platform/paths', 'platform/jsonSafety', 'platform/writeLock', 'platform/keystore', 'platform/dpapi']) {
    const src = fs.readFileSync(path.resolve('src', name + '.ts'), 'utf8');
    const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    fs.writeFileSync(path.join(dir, name + '.js'), out);
  }
  const gate = path.join(dir, 'go'); const keyFile = path.join(dir, 'fixture-key.json');
  const worker = path.join(dir, 'worker.cjs');
  fs.writeFileSync(worker, `const fs=require('fs');const crypto=require('crypto');const u=require('./gateway/unifiedGateway');process.stdout.write('ready\\n');while(!fs.existsSync(process.argv[2])) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);try { const k=u.getUnifiedKey();process.stdout.write(crypto.createHash('sha256').update(k).digest('hex')+'\\n'); } catch(e) { process.exitCode=2; }`);
  const children: ChildProcess[] = []; const outputs: string[] = []; const ready: Promise<void>[] = []; const done: Promise<number>[] = [];
  try {
    for (let i = 0; i < 8; i++) {
      const c = spawn(process.execPath, [worker, gate], { env: { ...process.env, ARA_UNIFIED_KEY_FILE: keyFile, ARA_DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] });
      children.push(c); outputs[i] = '';
      ready.push(new Promise((resolve, reject) => {
        c.stdout!.on('data', (b: Buffer) => { outputs[i] += b.toString(); if (outputs[i].includes('ready\n')) resolve(); });
        c.once('error', reject); c.once('exit', () => { if (!outputs[i].includes('ready\n')) reject(new Error('creator exited before barrier')); });
      }));
      done.push(new Promise((resolve, reject) => { c.once('error', reject); c.once('exit', code => resolve(code ?? -1)); }));
    }
    await Promise.all(ready); fs.writeFileSync(gate, 'go'); const statuses = await Promise.all(done);
    expect(statuses.every(code => code === 0 || code === 2)).toBe(true);
    expect(statuses.filter(code => code === 0).length).toBeGreaterThan(0);
    const key = JSON.parse(fs.readFileSync(keyFile, 'utf8')).key;
    const digest = crypto.createHash('sha256').update(key).digest('hex');
    outputs.forEach((out, i) => { if (statuses[i] === 0) expect(out.trim().split('\n').at(-1)).toBe(digest); });
    expect(fs.readdirSync(dir).filter(n => n.includes('.ara-tmp-'))).toEqual([]);
    expect(fs.existsSync(keyFile + '.lock')).toBe(false);
  } finally {
    children.forEach(c => { if (c.exitCode === null && c.signalCode === null) c.kill(); });
    await Promise.allSettled(done); fs.rmSync(dir, { recursive: true, force: true });
  }
}, 20_000);
