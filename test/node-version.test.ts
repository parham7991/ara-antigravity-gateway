import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import * as doctor from '../src/installer/doctor';

describe('minimum Node version', () => {
  it('reports the documented 18.17 boundary instead of checking only the major version', () => {
    const check = (doctor as unknown as { nodeVersionCheck: (version: string) => { level: string; hint?: string } }).nodeVersionCheck;
    for (const v of ['16.20.2', '18.0.0', '18.16.1']) expect(check(v).level).toBe('bad');
    for (const v of ['18.17.0', '18.19.1', '20.0.0', '22.1.0']) expect(check(v).level).toBe('ok');
    for (const v of ['18.17.0-rc.1', 'not-a-version', '18.17']) expect(check(v).level).toBe('warn');
    expect(check('18.16.1').hint).toContain('18.17');
  });
  it('bootstrap rejects old Node before setup or launching the CLI', () => {
    // Isolated child replaces the observed version and supplies fake dependencies;
    // it cannot read/write project data, launch the CLI, or contact a registry.
    const script = `
      const Module = require('node:module'); const original = Module._load;
      Object.defineProperty(process.versions, 'node', { value: process.argv[1], configurable: true });
      Module._load = function(name, parent, main) {
        if (parent && parent.filename.endsWith('bootstrap.js')) {
          if (name === 'fs') return { existsSync: () => true, readdirSync: () => [], statSync: () => ({ mtimeMs: 0, isDirectory: () => false }) };
          if (name === 'child_process') return { spawnSync: () => ({ status: 0 }) };
          if (name === 'https') return { get: () => { throw new Error('unexpected network'); } };
        }
        return original.apply(this, arguments);
      };
      process.argv = [process.execPath, 'bootstrap.js', 'version'];
      require(${JSON.stringify(join(process.cwd(), 'scripts/bootstrap.js'))});
    `;
    for (const version of ['18.0.0', '18.16.9', '16.20.2', '18.17.0-rc.1']) {
      const r = spawnSync(process.execPath, ['-e', script, version], { encoding: 'utf8', timeout: 10_000 });
      expect(r.error).toBeUndefined(); expect(r.status, `${version}: ${r.stdout} ${r.stderr}`).toBe(1);
      expect(r.stdout).toContain('18.17');
    }
    for (const version of ['18.17.0', '20.0.0']) {
      const r = spawnSync(process.execPath, ['-e', script, version], { encoding: 'utf8', timeout: 10_000 });
      expect(r.error).toBeUndefined(); expect(r.status, `${version}: ${r.stdout} ${r.stderr}`).toBe(0);
    }
  });
});
