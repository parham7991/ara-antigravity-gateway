/** Real child-process termination at several apply and rollback boundaries. */
import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { spawn } from 'node:child_process'; import ts from 'typescript'; import { expect, it } from 'vitest';
import { migratePhoneCopy } from '../src/platform/phoneMigration'; import { applyPhoneMigration, rollbackPhoneMigration } from '../src/platform/modelMigrationApply'; import { resetKeyCache } from '../src/platform/keystore';
for (const mode of ['apply', 'rollback'] as const) for (const point of [1, 2, 3, 4]) {
  it(`Phone ${mode} survives process kill at boundary ${point} with source or prepared state and recovery copies intact`, async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-phone-apply-kill-'));
    const compile = (name: string) => { const source = fs.readFileSync(path.resolve('src/platform', name + '.ts'), 'utf8'); fs.writeFileSync(path.join(root, name + '.js'), ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText); };
    compile('writeLock'); compile('modelMigrationApply');
    const file = path.join(root, 'phone.json'), key = path.join(root, 'keyring.key'), prepared = path.join(root, 'prepared');
    const original = Buffer.from('{"token":"synthetic-key","away":true}'); const ring = Buffer.from(Buffer.alloc(32, 12).toString('base64'));
    fs.writeFileSync(file, original); fs.writeFileSync(key, ring); migratePhoneCopy(file, key, prepared); const migrated = fs.readFileSync(path.join(prepared, 'migrated-phone.json'));
    if (mode === 'rollback') applyPhoneMigration(prepared, file, key);
    const before = mode === 'apply' ? original : migrated; const after = mode === 'apply' ? migrated : original;
    const worker = path.join(root, 'worker.cjs');
    fs.writeFileSync(worker, `const fs=require('fs');const sync=fs.fsyncSync;const rename=fs.renameSync;let count=0;function halt(){fs.writeSync(1,'READY\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10000)}fs.fsyncSync=(fd)=>{sync(fd);if(++count===Number(process.argv[6]))halt()};fs.renameSync=(a,b)=>{rename(a,b);if(Number(process.argv[6])===4&&b===process.argv[4])halt()};const m=require('./modelMigrationApply');m[process.argv[2]==='apply'?'applyPhoneMigration':'rollbackPhoneMigration'](process.argv[3],process.argv[4],process.argv[5]);`);
    const c = spawn(process.execPath, [worker, mode, prepared, file, key, String(point)], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      await new Promise<void>((resolve, reject) => { const timer = setTimeout(() => reject(new Error('child failed to reach boundary')), 8000); c.stdout!.once('data', () => { clearTimeout(timer); resolve(); }); c.once('error', (e) => { clearTimeout(timer); reject(e); }); c.once('exit', () => { clearTimeout(timer); reject(new Error('child exited before boundary')); }); });
      c.kill('SIGKILL'); await new Promise<void>((resolve) => c.once('exit', () => resolve()));
      expect(fs.readFileSync(file)).toEqual(point === 4 ? after : before); expect(fs.readFileSync(key)).toEqual(ring);
      expect(fs.existsSync(file + '.lock')).toBe(true);
      const recovery = fs.readdirSync(root).filter(n => n.startsWith('phone.json.ara-recovery-')).map(n => path.join(root, n));
      expect(recovery.some(d => fs.existsSync(path.join(d, 'previous-phone.json')) && fs.readFileSync(path.join(d, 'previous-phone.json')).equals(before))).toBe(true);
      // The killed fixture process is known to be gone; no real user lock is removed.
      fs.unlinkSync(file + '.lock');
      if (mode === 'apply' && point === 4) { rollbackPhoneMigration(prepared, file, key); expect(fs.readFileSync(file)).toEqual(original); }
    } finally { if (c.exitCode === null && c.signalCode === null) { c.kill(); await new Promise<void>((resolve) => c.once('exit', () => resolve())); } resetKeyCache(); fs.rmSync(root, { recursive: true, force: true }); }
  }, 15000);
}
