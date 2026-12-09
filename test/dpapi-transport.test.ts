import { afterEach, describe, expect, it, vi } from 'vitest';
const fake = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('child_process', () => ({ spawnSync: fake.spawn }));
import { dpapiKey } from '../src/platform/dpapi';
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;
afterEach(() => { Object.defineProperty(process, 'platform', originalPlatform); vi.unstubAllEnvs(); fake.spawn.mockReset(); });
describe('DPAPI process transport (synthetic)', () => {
  it('passes key through stdin only and invokes a constant script without a shell', () => {
    Object.defineProperty(process, 'platform', { ...originalPlatform, value: 'win32' });
    // On non-Windows Node, an absolute POSIX path passes path validation too;
    // the fake process never executes a binary.
    vi.stubEnv('SystemRoot', process.platform === 'win32' && pathSeparatorIsWindows() ? 'C:\\Windows' : '/fixture/Windows');
    const key = Buffer.alloc(32, 71), protectedValue = Buffer.from('synthetic-protected');
    fake.spawn.mockReturnValue({ status: 0, stdout: protectedValue.toString('base64') });
    expect(dpapiKey(key, 'protect')).toEqual(protectedValue);
    const [exe, args, opts] = fake.spawn.mock.calls[0];
    expect(exe).toMatch(/powershell\.exe$/); expect(args.join(' ')).not.toContain(key.toString('base64'));
    expect(opts.input).toBe(key.toString('base64')); expect(opts.shell).toBeUndefined(); expect(opts.windowsHide).toBe(true); expect(opts.timeout).toBe(20000);
  });
  it('rejects a failed process or malformed response without echoing the secret', () => {
    Object.defineProperty(process, 'platform', { ...originalPlatform, value: 'win32' });
    vi.stubEnv('SystemRoot', pathSeparatorIsWindows() ? 'C:\\Windows' : '/fixture/Windows');
    fake.spawn.mockReturnValue({ status: 1, stdout: 'synthetic-secret', stderr: 'synthetic-secret' });
    expect(() => dpapiKey(Buffer.alloc(32, 1), 'protect')).toThrow('Windows DPAPI operation failed.');
    fake.spawn.mockReturnValue({ status: 0, stdout: 'not canonical base64!' });
    expect(() => dpapiKey(Buffer.alloc(32, 1), 'unprotect')).toThrow('Invalid DPAPI result.');
  });
});
function pathSeparatorIsWindows(): boolean { return require('node:path').sep === '\\'; }
