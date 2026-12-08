import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('Windows uninstall wrapper', () => {
  it.skipIf(process.platform !== 'win32')('returns the CLI failure code despite pause', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-batch-fixture-'));
    try {
      fs.copyFileSync(path.resolve('uninstall.bat'), path.join(root, 'uninstall.bat'));
      fs.mkdirSync(path.join(root, 'scripts'));
      fs.writeFileSync(path.join(root, 'scripts', 'bootstrap.js'), 'process.exit(7);\n');
      const result = spawnSync('cmd.exe', ['/d', '/c', 'uninstall.bat'], { cwd: root, input: '', encoding: 'utf8', timeout: 10000 });
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(7);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  // The child has its own 10s timeout; leave Vitest enough time to report it
  // instead of failing early on a busy Windows CI runner.
  }, 20000);
});
