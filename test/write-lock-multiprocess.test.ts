/** Runs the actual lock implementation in separate Node processes on disposable files. */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import ts from 'typescript';
import { withWriteLock } from '../src/platform/writeLock';

const source = fs.readFileSync(path.resolve('src/platform/writeLock.ts'), 'utf8');
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-lock-process-'));
  const mod = path.join(dir, 'writeLock.js');
  fs.writeFileSync(mod, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
  const worker = path.join(dir, 'worker.cjs');
  fs.writeFileSync(worker, `const fs = require('fs'); const {withWriteLock} = require(process.argv[2]);\ntry { withWriteLock(process.argv[3], () => { fs.writeSync(1, 'LOCKED\\n'); if (process.argv[4] === 'hold') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000); }); } catch(e) { fs.writeSync(2, 'LOCKED-OUT\\n'); process.exitCode = 2; }\n`);
  return { dir, file: path.join(dir, 'settings.json'), mod, worker };
}
function started(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('child did not acquire lock')), 6000);
    child.stdout!.once('data', () => { clearTimeout(timeout); resolve(); });
    child.once('error', (e) => { clearTimeout(timeout); reject(e); });
    child.once('exit', (code) => { if (code !== 0) { clearTimeout(timeout); reject(new Error('worker exited before acquiring lock')); } });
  });
}
function exited(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => { if (child.exitCode !== null || child.signalCode !== null) resolve(); else child.once('exit', () => resolve()); });
}
describe('cooperative cross-process locking', () => {
  it('excludes a second real Node process and releases after success', async () => {
    const t = setup(); const a = spawn(process.execPath, [t.worker, t.mod, t.file, 'hold'], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      await started(a);
      const b = spawnSync(process.execPath, [t.worker, t.mod, t.file, 'try'], { encoding: 'utf8', timeout: 5000 });
      expect(b.status).toBe(2); expect(b.stderr).toContain('LOCKED-OUT');
      await exited(a); expect(a.exitCode).toBe(0);
      expect(fs.existsSync(t.file + '.lock')).toBe(false);
      expect(withWriteLock(t.file, () => 'ok')).toBe('ok');
    } finally { if (a.exitCode === null && a.signalCode === null) { a.kill(); await exited(a); } fs.rmSync(t.dir, { recursive: true, force: true }); }
  }, 10000);
  it('retains a crashed process lock and refuses to guess it is stale', async () => {
    const t = setup(); const a = spawn(process.execPath, [t.worker, t.mod, t.file, 'hold'], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      await started(a); a.kill('SIGKILL'); await exited(a);
      expect(fs.existsSync(t.file + '.lock')).toBe(true);
      expect(() => withWriteLock(t.file, () => 'unsafe')).toThrow('locked');
      expect(fs.existsSync(t.file + '.lock')).toBe(true);
    } finally { if (a.exitCode === null && a.signalCode === null) { a.kill(); await exited(a); } fs.rmSync(t.dir, { recursive: true, force: true }); }
  }, 10000);
});
