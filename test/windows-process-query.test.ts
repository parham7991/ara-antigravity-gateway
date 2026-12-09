import { describe, expect, it } from 'vitest';
import { checkWindowsProcess, isProcessRunning } from '../src/installer/system';

describe.skipIf(process.platform !== 'win32')('Windows tasklist integration (no process termination)', () => {
  it('detects the running Node process and a nonexistent image', () => {
    expect(isProcessRunning('node.exe')).toBe(true);
    expect(isProcessRunning('ara-nonexistent-process-fixture-8e2a.exe')).toBe(false);
  });
});

describe('tasklist failure handling (injected fixture)', () => {
  it('does not turn a command error or empty output into an all-clear', () => {
    expect(() => checkWindowsProcess('node.exe', () => { throw new Error('tasklist missing'); })).toThrow(/Could not check/);
    expect(() => checkWindowsProcess('node.exe', () => '  ')).toThrow(/Could not check/);
  });
  it('treats matching CSV names case-insensitively and an INFO response as not found', () => {
    expect(checkWindowsProcess('node.exe', () => '"Node.EXE","123","Console","1","2,000 K"')).toBe(true);
    expect(checkWindowsProcess('node.exe', () => 'INFO: No tasks are running which match the specified criteria.')).toBe(false);
  });
});
