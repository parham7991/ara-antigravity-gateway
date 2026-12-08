import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path'; import { spawn, type ChildProcess } from 'node:child_process'; import ts from 'typescript'; import { expect, it } from 'vitest';
import { migrateModelCopy } from '../src/platform/modelMigration'; import { resetKeyCache } from '../src/platform/keystore';
it('concurrent offline model apply processes cannot both publish the same snapshot', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-apply-process-')); const file = path.join(dir, 'models.json'), key = path.join(dir, 'keyring.key'), prepared = path.join(dir, 'prepared'), barrier = path.join(dir, 'go');
  for (const name of ['writeLock', 'modelMigrationApply']) fs.writeFileSync(path.join(dir, name + '.js'), ts.transpileModule(fs.readFileSync(path.resolve('src/platform', name + '.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
  fs.writeFileSync(file, '{"models":[{"apiKey":"synthetic-key"}]}'); fs.writeFileSync(key, Buffer.alloc(32, 9).toString('base64')); migrateModelCopy(file, key, prepared);
  const worker = path.join(dir, 'worker.cjs'); fs.writeFileSync(worker, `const fs=require('fs');const m=require('./modelMigrationApply');fs.writeSync(1,'READY\\n');while(!fs.existsSync(process.argv[2]))Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);try{m.applyModelMigration(process.argv[3],process.argv[4],process.argv[5]);process.exitCode=0}catch(e){process.exitCode=1}`);
  const children: ChildProcess[] = []; const done: Promise<number>[] = []; const ready: Promise<void>[] = [];
  try {
    for (let i = 0; i < 2; i++) {
      const c = spawn(process.execPath, [worker, barrier, prepared, file, key], { stdio: ['ignore', 'pipe', 'pipe'] }); children.push(c);
      ready.push(new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('worker did not start')), 10000); c.stdout!.once('data', () => { clearTimeout(timer); resolve(); }); c.once('error', e => { clearTimeout(timer); reject(e); }); c.once('exit', () => { clearTimeout(timer); reject(new Error('worker exited early')); }); }));
      done.push(new Promise((resolve, reject) => { c.once('error', reject); c.once('exit', code => resolve(code ?? -1)); }));
    }
    await Promise.all(ready); fs.writeFileSync(barrier, 'go'); const codes = await Promise.all(done);
    expect(codes.sort()).toEqual([0, 1]); expect(fs.readFileSync(file)).toEqual(fs.readFileSync(path.join(prepared, 'migrated-models.json')));
    expect(fs.readFileSync(key)).toEqual(fs.readFileSync(path.join(prepared, 'original-keyring.key')));
  } finally { for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill(); await Promise.allSettled(done); resetKeyCache(); fs.rmSync(dir, { recursive: true, force: true }); }
}, 20000);
