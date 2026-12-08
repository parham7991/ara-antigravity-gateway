import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const fault = vi.hoisted(() => ({ nth: 0, calls: 0 }));
vi.mock('../src/installer/system', async (original) => ({ ...(await original<typeof import('../src/installer/system')>()), renameRetry: async (from: string, to: string) => { fault.calls++; if (fault.calls === fault.nth) throw new Error('synthetic rename failure'); fs.renameSync(from, to); } }));
import { refuseLegacyStages, stageArchiveCopy, swapArchivePair } from '../src/installer/archiveRecovery';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-archive-recovery-')); const live = path.join(root, 'app.asar'); const staged = path.join(root, 'fresh.asar');
const old = 'synthetic-old-archive', fresh = 'synthetic-new-archive';
function makePair(file: string, content: string) { fs.writeFileSync(file, content); fs.mkdirSync(file + '.unpacked'); fs.writeFileSync(path.join(file + '.unpacked', 'asset'), content + '-asset'); }
beforeEach(() => { fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root); fault.nth = 0; fault.calls = 0; makePair(live, old); makePair(staged, fresh); });
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
function readIf(file: string) { return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null; }
function history() { return fs.readdirSync(root).filter(n => n.startsWith('app.asar.ara-history-')).map(n => path.join(root, n, 'archive')); }
describe('classic archive recovery boundaries', () => {
  it('keeps the original archive and unpacked tree after success', async () => {
    await swapArchivePair(live, staged); expect(readIf(live)).toBe(fresh); expect(readIf(path.join(live + '.unpacked', 'asset'))).toBe(fresh + '-asset');
    const h = history(); expect(h).toHaveLength(1); expect(readIf(h[0])).toBe(old); expect(readIf(path.join(h[0] + '.unpacked', 'asset'))).toBe(old + '-asset');
  });
  it.each([1, 2, 3, 4])('preserves both versions at injected rename boundary %s', async (n) => {
    fault.nth = n; await expect(swapArchivePair(live, staged)).rejects.toThrow('incomplete');
    const h = history(); const oldArchive = [live, ...h].find(p => readIf(p) === old);
    const oldAsset = [path.join(live + '.unpacked', 'asset'), ...h.map(p => path.join(p + '.unpacked', 'asset'))].find(p => readIf(p) === old + '-asset');
    const newArchive = [live, staged].find(p => readIf(p) === fresh);
    const newAsset = [path.join(live + '.unpacked', 'asset'), path.join(staged + '.unpacked', 'asset')].find(p => readIf(p) === fresh + '-asset');
    expect(oldArchive).toBeDefined(); expect(oldAsset).toBeDefined(); expect(newArchive).toBeDefined(); expect(newAsset).toBeDefined();
  });
  it('does not delete a previous legacy recovery artifact', () => {
    fs.writeFileSync(live + '.ara-prev', 'recovery'); expect(() => refuseLegacyStages(live)).toThrow('recovery'); expect(readIf(live + '.ara-prev')).toBe('recovery');
  });
  it('makes and verifies a separate copy without replacing the source', () => {
    const copy = stageArchiveCopy(live, path.join(root, 'backup')); expect(readIf(copy)).toBe(old); expect(readIf(path.join(copy + '.unpacked', 'asset'))).toBe(old + '-asset'); expect(readIf(live)).toBe(old);
  });
});
