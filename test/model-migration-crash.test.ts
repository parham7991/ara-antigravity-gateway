import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import ts from 'typescript';
import { expect, it } from 'vitest';
it('retains source files when a migration process is killed after its first backup fsync', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-migration-crash-'));
  const compile = (name: string) => {
    const source = fs.readFileSync(path.resolve('src/platform', name + '.ts'), 'utf8');
    fs.writeFileSync(path.join(root, name + '.js'), ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
  };
  for (const name of ['paths', 'jsonSafety', 'dpapi', 'keystore', 'modelMigration']) compile(name);
  const file = path.join(root, 'models.json'); const ring = path.join(root, 'keyring.key'); const out = path.join(root, 'out');
  const data = '{"models":[{"apiKey":"synthetic-secret"}]}'; const key = Buffer.alloc(32, 5).toString('base64');
  fs.writeFileSync(file, data); fs.writeFileSync(ring, key);
  const worker = path.join(root, 'worker.cjs');
  fs.writeFileSync(worker, `const fs=require('fs');const sync=fs.fsyncSync;let n=0;fs.fsyncSync=(fd)=>{sync(fd);if(++n===1){fs.writeSync(1,'READY\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10000)}};require('./modelMigration').migrateModelCopy(process.argv[2],process.argv[3],process.argv[4]);`);
  const c = spawn(process.execPath, [worker, file, ring, out], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('child did not reach the crash point')), 8000);
      c.stdout!.once('data', () => { clearTimeout(timer); resolve(); });
      c.once('error', (e) => { clearTimeout(timer); reject(e); });
      c.once('exit', () => { clearTimeout(timer); reject(new Error('child exited before crash point')); });
    });
    c.kill('SIGKILL'); await new Promise<void>((resolve) => c.once('exit', () => resolve()));
    expect(fs.readFileSync(file, 'utf8')).toBe(data); expect(fs.readFileSync(ring, 'utf8')).toBe(key);
    expect(fs.readFileSync(path.join(out, 'original-models.json'), 'utf8')).toBe(data);
    expect(fs.existsSync(path.join(out, 'manifest.json'))).toBe(false);
  } finally {
    if (c.exitCode === null && c.signalCode === null) { c.kill(); await new Promise<void>((resolve) => c.once('exit', () => resolve())); }
    fs.rmSync(root, { recursive: true, force: true });
  }
}, 15000);
