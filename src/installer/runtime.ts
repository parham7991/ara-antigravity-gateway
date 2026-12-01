import * as fs from 'fs';
import * as path from 'path';
import { runtimeDir } from './targets';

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
  const queue: string[] = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')).dependencies || {});
  while (queue.length) {
    const name = queue.shift()!;
    if (seen.has(name)) continue;
    const pkgFile = path.join(root, 'node_modules', name, 'package.json');
    if (!fs.existsSync(pkgFile)) continue;
    seen.add(name);
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf-8'));
    for (const d of Object.keys({ ...(pkg.dependencies || {}), ...(pkg.optionalDependencies || {}) })) queue.push(d);
  }
  return [...seen];
}

/**
 * Copy the runtime (gateway + CLI + production deps) to %LOCALAPPDATA%\ARA\gateway
 * so Antigravity never depends on the folder the user downloaded.
 */
export function deployRuntime(src = projectRoot(), dest = runtimeDir()): string {
  if (path.resolve(src) === path.resolve(dest)) return dest;
  if (!fs.existsSync(path.join(src, 'dist', 'gateway', 'launcher.js'))) {
    throw new Error(`Build output missing in ${src}\\dist - run "npm run build" first.`);
  }
  const staging = dest + '.staging';
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  for (const item of ['dist', 'bin', 'package.json', 'LICENSE', 'NOTICE']) {
    const from = path.join(src, item);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(staging, item), { recursive: true });
  }
  for (const dep of prodDeps(src)) {
    fs.cpSync(path.join(src, 'node_modules', dep), path.join(staging, 'node_modules', dep), { recursive: true });
  }
  // swap
  const old = dest + '.old';
  fs.rmSync(old, { recursive: true, force: true });
  if (fs.existsSync(dest)) fs.renameSync(dest, old);
  fs.renameSync(staging, dest);
  fs.rmSync(old, { recursive: true, force: true });
  return dest;
}
