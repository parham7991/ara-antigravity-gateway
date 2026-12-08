import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path'; import { spawn } from 'node:child_process'; import ts from 'typescript'; import { expect, it } from 'vitest';
for (const n of [1, 2, 3, 4]) it(`preserves archive versions after real process kill at swap boundary ${n}`, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-archive-kill-')); const source = fs.readFileSync(path.resolve('src/installer/archiveRecovery.ts'), 'utf8');
  fs.writeFileSync(path.join(dir, 'archiveRecovery.js'), ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
  fs.writeFileSync(path.join(dir, 'asarTools.js'), 'exports.uncache=()=>{};');
  fs.writeFileSync(path.join(dir, 'ui.js'), 'exports.UserError=class UserError extends Error {};');
  fs.writeFileSync(path.join(dir, 'system.js'), `const fs=require('fs');let count=0;exports.renameRetry=async(a,b)=>{fs.renameSync(a,b);if(++count===Number(process.argv[4])){fs.writeSync(1,'READY\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10000)}};`);
  const old = path.join(dir, 'app.asar'), fresh = path.join(dir, 'fresh.asar');
  for (const [file, val] of [[old, 'old'], [fresh, 'new']]) { fs.writeFileSync(file, val); fs.mkdirSync(file + '.unpacked'); fs.writeFileSync(path.join(file + '.unpacked', 'asset'), val + '-asset'); }
  const worker = path.join(dir, 'worker.cjs'); fs.writeFileSync(worker, `require('./archiveRecovery').swapArchivePair(process.argv[2],process.argv[3]).catch(()=>process.exit(2));`);
  const c = spawn(process.execPath, [worker, old, fresh, String(n)], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise<void>((resolve, reject) => { const timer = setTimeout(() => reject(new Error('boundary timeout')), 8000); c.stdout!.once('data', () => { clearTimeout(timer); resolve(); }); c.once('error', (e) => { clearTimeout(timer); reject(e); }); c.once('exit', () => { clearTimeout(timer); reject(new Error('child exited early')); }); });
    c.kill('SIGKILL'); await new Promise<void>((resolve) => c.once('exit', () => resolve()));
    const history = fs.readdirSync(dir).filter(x => x.startsWith('app.asar.ara-history-')).map(x => path.join(dir, x, 'archive'));
    const read = (p: string) => fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    expect([old, ...history].some(p => read(p) === 'old')).toBe(true);
    expect([old + '.unpacked', ...history.map(p => p + '.unpacked')].some(p => read(path.join(p, 'asset')) === 'old-asset')).toBe(true);
    expect([old, fresh].some(p => read(p) === 'new')).toBe(true);
    expect([old + '.unpacked', fresh + '.unpacked'].some(p => read(path.join(p, 'asset')) === 'new-asset')).toBe(true);
  } finally { if (c.exitCode === null && c.signalCode === null) { c.kill(); await new Promise<void>((resolve) => c.once('exit', () => resolve())); } fs.rmSync(dir, { recursive: true, force: true }); }
}, 15000);
