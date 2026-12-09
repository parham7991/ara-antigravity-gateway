import * as cp from 'child_process';
import * as path from 'path';

/** Windows CurrentUser DPAPI via the system PowerShell/.NET runtime.
 * Secrets travel via stdin, never command-line args. No plaintext fallback. */
export function dpapiKey(key: Buffer, operation: 'protect' | 'unprotect'): Buffer {
  if (process.platform !== 'win32') throw new Error('DPAPI requires Windows.');
  if (!Buffer.isBuffer(key) || key.length === 0 || key.length > 65536) throw new Error('Invalid DPAPI input.');
  const root = process.env.SystemRoot || process.env.SYSTEMROOT;
  if (!root || !path.isAbsolute(root)) throw new Error('Windows system path unavailable.');
  const exe = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const method = operation === 'protect' ? 'Protect' : 'Unprotect';
  const script = `$ErrorActionPreference='Stop'; try { Add-Type -AssemblyName System.Security; $v=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[Security.Cryptography.ProtectedData]::${method}($v,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r)); } catch { exit 1 }`;
  const result = cp.spawnSync(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
    input: key.toString('base64'), encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 128 * 1024,
  });
  // Do not log stderr or stdout: a local shell failure may reveal user data.
  if (result.error || result.status !== 0 || typeof result.stdout !== 'string') throw new Error('Windows DPAPI operation failed.');
  const text = result.stdout.trim();
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) throw new Error('Invalid DPAPI result.');
  const decoded = Buffer.from(text, 'base64');
  if (!decoded.length || decoded.toString('base64') !== text || (operation === 'unprotect' && decoded.length !== 32)) throw new Error('Invalid DPAPI result.');
  return decoded;
}
