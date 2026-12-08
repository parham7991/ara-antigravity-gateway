import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { expect, it } from 'vitest'; import { withWriteLock } from '../src/platform/writeLock';
it.skipIf(process.platform === 'win32')('uses the same lock through a symlinked parent directory', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-lock-alias-'));
  try {
    const real = path.join(root, 'real'), alias = path.join(root, 'alias'); fs.mkdirSync(real); fs.symlinkSync(real, alias, 'dir');
    withWriteLock(path.join(real, 'models.json'), () => {
      expect(() => withWriteLock(path.join(alias, 'models.json'), () => undefined)).toThrow('locked');
    });
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
