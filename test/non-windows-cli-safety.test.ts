import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/installer/system', async (original) => ({
  ...(await original<typeof import('../src/installer/system')>()), isWindows: false,
}));
import { main } from '../src/cli';

describe('portable CLI cannot mutate Windows-shaped Antigravity files', () => {
  for (const command of ['install', 'uninstall', 'repair']) {
    it(`rejects ${command} before target discovery even with legacy override`, async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-portable-safety-'));
      const archive = path.join(dir, 'resources', 'app.asar');
      fs.mkdirSync(path.dirname(archive), { recursive: true }); fs.writeFileSync(archive, 'fixture');
      vi.stubEnv('AGY_INSTALL_DIR', dir); vi.stubEnv('ARA_ALLOW_NON_WINDOWS', '1');
      vi.stubEnv('LOCALAPPDATA', path.join(dir, 'local')); vi.stubEnv('ARA_HOME_OVERRIDE', path.join(dir, 'home'));
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(await main([command, '--no-launch'])).toBe(2);
        expect(errors.mock.calls.flat().join(' ')).toMatch(/Windows only/i);
        expect(fs.readFileSync(archive, 'utf8')).toBe('fixture');
        expect(fs.existsSync(archive + '.ara-orig')).toBe(false);
      } finally { errors.mockRestore(); vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }); }
    });
  }
});
