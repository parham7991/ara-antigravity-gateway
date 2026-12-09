import { expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { hooksFile, hookStatus, installHooks, syncHooks } from '../src/gateway/phone/install';

it('upgrades an existing synthetic hook while preserving other entries and not installing when absent', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-hook-upgrade-'));
  const previous = process.env.ARA_HOME_OVERRIDE; process.env.ARA_HOME_OVERRIDE = home;
  const opts = { port: 50999, waitMinutes: 1, approveCommands: false, brake: true };
  try {
    expect(syncHooks(opts)).toBe(false);
    expect(fs.existsSync(hooksFile())).toBe(false);
    fs.mkdirSync(path.dirname(hooksFile()), { recursive: true });
    const other = { enabled: false, note: 'fictional' };
    fs.writeFileSync(hooksFile(), JSON.stringify({ 'other-hook': other }));
    installHooks(opts);
    const saved = JSON.parse(fs.readFileSync(hooksFile(), 'utf8'));
    saved['ara-tm'].PreToolUse = saved['ara-tm'].PreToolUse.filter((v: { matcher: string }) => v.matcher !== 'write_file' && v.matcher !== 'edit_file');
    fs.writeFileSync(hooksFile(), JSON.stringify(saved));
    expect(hookStatus(opts).upToDate).toBe(false);
    expect(syncHooks(opts)).toBe(true);
    const updated = JSON.parse(fs.readFileSync(hooksFile(), 'utf8'));
    expect(updated['other-hook']).toEqual(other);
    expect(updated['ara-tm'].PreToolUse.map((v: { matcher: string }) => v.matcher)).toContain('write_file');
    expect(updated['ara-tm'].PreToolUse.map((v: { matcher: string }) => v.matcher)).toContain('edit_file');
    expect(hookStatus(opts).upToDate).toBe(true);
    expect(syncHooks(opts)).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.ARA_HOME_OVERRIDE; else process.env.ARA_HOME_OVERRIDE = previous;
    fs.rmSync(home, { recursive: true, force: true });
  }
});
