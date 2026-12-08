import * as fs from 'fs';
import * as path from 'path';
import { runtimeDir } from './targets';
import { withWriteLock } from '../platform/writeLock';

/** Project root (folder that holds package.json, dist/, bin/). */
export function projectRoot(): string {
  return path.resolve(__dirname, '..', '..');
}

export function gatewayEntry(root = runtimeDir()): string {
  return path.join(root, 'bin', 'ara-gateway.js');
}

export function cliEntry(root = runtimeDir()): string {
  return path.join(root, 'bin', 'ara.js');
}

/** Resolve the production dependency closure from node_modules (npm's flat layout). */
function prodDeps(root: string): string[] {
  const seen = new Set<string>();
  const rootPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
  const queue: Array<{ name: string; optional: boolean }> = [];
  const enqueue = (pkg: { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }): void => {
    const optional = pkg.optionalDependencies || {};
    for (const name of Object.keys(pkg.dependencies || {})) queue.push({ name, optional: name in optional });
    for (const name of Object.keys(optional)) queue.push({ name, optional: true });
  };
  enqueue(rootPkg);
  while (queue.length) {
    const { name, optional } = queue.shift()!;
    if (seen.has(name)) continue;
    const pkgFile = path.join(root, 'node_modules', name, 'package.json');
    if (!fs.existsSync(pkgFile)) {
      if (optional) continue;
      throw new Error(`Runtime dependency missing: ${name}`);
    }
    seen.add(name);
    enqueue(JSON.parse(fs.readFileSync(pkgFile, 'utf-8')));
  }
  return [...seen];
}

/** Compare the staged bytes and paths, not merely the existence of a launcher. */
function verifyCopy(source: string, copy: string): void {
  const a = fs.lstatSync(source); const b = fs.lstatSync(copy);
  if (a.isSymbolicLink() || b.isSymbolicLink()) throw new Error('Runtime source contains a symbolic link; staging was not published.');
  if (a.isDirectory() && b.isDirectory()) {
    const left = fs.readdirSync(source).sort(); const right = fs.readdirSync(copy).sort();
    if (JSON.stringify(left) !== JSON.stringify(right)) throw new Error('Staged runtime verification failed.');
    for (const name of left) verifyCopy(path.join(source, name), path.join(copy, name));
  } else if (a.isFile() && b.isFile()) {
    if (a.size !== b.size || !fs.readFileSync(source).equals(fs.readFileSync(copy))) throw new Error('Staged runtime verification failed.');
  } else throw new Error('Unsupported runtime file type; staging was not published.');
}

/**
 * Copy the runtime (gateway + CLI + production deps) to %LOCALAPPDATA%\ARA\gateway
 * so Antigravity never depends on the folder the user downloaded.
 */
export function deployRuntime(src = projectRoot(), dest = runtimeDir()): string {
  if (path.resolve(src) === path.resolve(dest)) return dest;
  const inside = (a: string, b: string): boolean => {
    const rel = path.relative(path.resolve(a), path.resolve(b));
    return rel !== '' && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
  };
  if (inside(src, dest) || inside(dest, src)) throw new Error('Runtime source and destination trees overlap.');
  if (!fs.existsSync(path.join(src, 'dist', 'gateway', 'launcher.js'))) {
    throw new Error('Build output missing: run "npm run build" first.');
  }
  return withWriteLock(dest, () => {
    // A legacy .old folder may be the only copy after an interrupted older
    // installer. Never silently delete it or start another swap over it.
    try {
      fs.lstatSync(dest + '.old');
      throw new Error('Existing runtime recovery folder requires review before installation.');
    } catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }
    let hasCurrent = false;
    try {
      const stat = fs.lstatSync(dest);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Runtime destination must be a real directory.');
      hasCurrent = true;
    } catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }

    const staging = fs.mkdtempSync(dest + '.staging-');
    let swapping = false;
    try {
      const copies: Array<[string, string]> = [];
      for (const item of ['dist', 'bin', 'package.json', 'LICENSE', 'NOTICE']) {
        const from = path.join(src, item);
        if (fs.existsSync(from)) { const to = path.join(staging, item); fs.cpSync(from, to, { recursive: true }); copies.push([from, to]); }
      }
      for (const dep of prodDeps(src)) {
        const from = path.join(src, 'node_modules', dep); const to = path.join(staging, 'node_modules', dep);
        fs.cpSync(from, to, { recursive: true }); copies.push([from, to]);
      }
      if (!fs.existsSync(path.join(staging, 'dist', 'gateway', 'launcher.js')) || !fs.existsSync(path.join(staging, 'bin', 'ara.js'))) {
        throw new Error('Staged runtime is incomplete; existing runtime was not changed.');
      }
      for (const [from, to] of copies) verifyCopy(from, to);
      // Private unique container prevents deleting or replacing an earlier
      // recovery copy. It is retained after successful updates as well.
      const container = hasCurrent ? fs.mkdtempSync(dest + '.ara-prev-') : null;
      const old = container ? path.join(container, 'gateway') : null;
      swapping = true;
      if (old) fs.renameSync(dest, old);
      try {
        fs.renameSync(staging, dest);
      } catch (err) {
        if (old && !fs.existsSync(dest)) {
          try { fs.renameSync(old, dest); } catch { /* retain old and staged data for manual recovery */ }
        }
        throw err;
      }
      return dest;
    } finally {
      // Before the swap a partial stage has no recovery value. After it
      // starts retain any stage that survives a failure for inspection.
      if (!swapping) try { fs.rmSync(staging, { recursive: true, force: true }); } catch { /* best effort */ }
    }
  });
}
