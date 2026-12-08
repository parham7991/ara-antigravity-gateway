import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path'; import { spawn } from 'node:child_process'; import ts from 'typescript'; import { expect, it, vi } from 'vitest';
const fault = vi.hoisted(() => ({ fsync: false }));
vi.mock('fs', async original => { const fs = await original<typeof import('fs')>(); return { ...fs, fsyncSync: (fd: number) => { if (fault.fsync) throw new Error('synthetic fsync failure'); fs.fsyncSync(fd); } }; });
import { assertNoClassicOperation, beginClassicOperation } from '../src/installer/operationMarker';
it('keeps a marker on fsync failure and refuses a retry', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-marker-fault-')); const archive = path.join(root, 'app.asar');
  try { fault.fsync = true; expect(() => beginClassicOperation(archive, 'install')).toThrow('fsync'); fault.fsync = false; expect(() => assertNoClassicOperation(archive)).toThrow('interrupted'); expect(fs.existsSync(archive + '.ara-operation')).toBe(true); }
  finally { fault.fsync = false; fs.rmSync(root, { recursive: true, force: true }); }
});
it('does not remove a marker changed by another writer', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-marker-edit-')); const archive = path.join(root, 'app.asar');
  try { const complete = beginClassicOperation(archive, 'install'); fs.writeFileSync(archive + '.ara-operation', 'different'); expect(complete).toThrow('changed'); expect(fs.readFileSync(archive + '.ara-operation', 'utf8')).toBe('different'); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
});
it('retains a marker after real child termination until reviewed', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-marker-kill-')); const archive = path.join(root, 'app.asar');
  fs.writeFileSync(path.join(root, 'operationMarker.js'), ts.transpileModule(fs.readFileSync(path.resolve('src/installer/operationMarker.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
  fs.writeFileSync(path.join(root, 'ui.js'), 'exports.UserError=class UserError extends Error {};');
  const worker = path.join(root, 'worker.cjs'); fs.writeFileSync(worker, `const fs=require('fs');require('./operationMarker').beginClassicOperation(process.argv[2],'install');fs.writeSync(1,'READY\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10000)`);
  const c = spawn(process.execPath, [worker, archive], { stdio: ['ignore', 'pipe', 'pipe'] });
  try { await new Promise<void>((resolve, reject) => { const timer = setTimeout(() => reject(new Error('worker timeout')), 8000); c.stdout!.once('data', () => { clearTimeout(timer); resolve(); }); c.once('error', e => { clearTimeout(timer); reject(e); }); c.once('exit', () => { clearTimeout(timer); reject(new Error('worker exited early')); }); }); c.kill('SIGKILL'); await new Promise<void>(resolve => c.once('exit', () => resolve())); expect(() => assertNoClassicOperation(archive)).toThrow('interrupted'); }
  finally { if (c.exitCode === null && c.signalCode === null) { c.kill(); await new Promise<void>(resolve => c.once('exit', () => resolve())); } fs.rmSync(root, { recursive: true, force: true }); }
}, 15000);
