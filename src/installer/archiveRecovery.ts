/** Conservative archive+unpacked handling. Not an atomic multi-file transaction. */
import * as fs from 'fs';
import * as path from 'path';
import * as A from './asarTools';
import * as S from './system';
import { UserError } from './ui';

function exists(file: string): boolean {
  try { fs.lstatSync(file); return true; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; }
}
export function refuseLegacyStages(archive: string): void {
  for (const suffix of ['.ara-prev', '.ara-prev.unpacked', '.ara-new', '.ara-new.unpacked']) {
    if (exists(archive + suffix)) throw new UserError('Existing archive recovery data requires review; operation stopped.', 'Preserve the .ara-prev and .ara-new files and investigate before retrying.');
  }
}
function verifyCopy(from: string, to: string): void {
  const a = fs.lstatSync(from); const b = fs.lstatSync(to);
  if (a.isSymbolicLink() || b.isSymbolicLink()) throw new Error('Cannot verify a linked archive recovery file.');
  if (a.isFile() && b.isFile()) {
    if (a.size !== b.size || !fs.readFileSync(from).equals(fs.readFileSync(to))) throw new Error('Archive backup copy verification failed.');
  } else if (a.isDirectory() && b.isDirectory()) {
    const names = fs.readdirSync(from).sort(); if (JSON.stringify(names) !== JSON.stringify(fs.readdirSync(to).sort())) throw new Error('Archive backup directory verification failed.');
    for (const name of names) verifyCopy(path.join(from, name), path.join(to, name));
  } else throw new Error('Unsupported archive recovery file type.');
}
export function archivePairsEqual(a: string, b: string): boolean {
  try {
    verifyCopy(a, b);
    if (exists(a + '.unpacked') !== exists(b + '.unpacked')) return false;
    if (exists(a + '.unpacked')) verifyCopy(a + '.unpacked', b + '.unpacked');
    return true;
  } catch { return false; }
}
/** Copy to a fresh private directory, verify all bytes and leave source intact. */
export function stageArchiveCopy(from: string, base: string): string {
  const dir = fs.mkdtempSync(base + '.ara-stage-'); const staged = path.join(dir, 'archive');
  fs.copyFileSync(from, staged, fs.constants.COPYFILE_EXCL);
  if (exists(from + '.unpacked')) fs.cpSync(from + '.unpacked', staged + '.unpacked', { recursive: true, errorOnExist: true, force: false });
  verifyCopy(from, staged);
  if (exists(from + '.unpacked')) verifyCopy(from + '.unpacked', staged + '.unpacked');
  A.uncache(staged);
  return staged;
}
/**
 * Move a staged archive+unpacked pair into place, retaining the old pair in
 * a unique history directory. On partial publication keep both for review.
 */
export async function swapArchivePair(live: string, staged: string): Promise<void> {
  const hadLive = exists(live); const hadUnpacked = exists(live + '.unpacked');
  if (!hadLive && hadUnpacked) throw new UserError('Archive is missing while its unpacked directory exists.', 'Keep all files for manual recovery.');
  if (!exists(staged)) throw new Error('Staged archive is missing.');
  const history = hadLive ? fs.mkdtempSync(live + '.ara-history-') : null;
  const previous = history ? path.join(history, 'archive') : null;
  let movedOld = false; let movedOldUnpacked = false; let published = false;
  A.uncache(live);
  try {
    if (previous) { await S.renameRetry(live, previous); movedOld = true; }
    if (hadUnpacked && previous) { await S.renameRetry(live + '.unpacked', previous + '.unpacked'); movedOldUnpacked = true; }
    await S.renameRetry(staged, live); published = true;
    if (exists(staged + '.unpacked')) await S.renameRetry(staged + '.unpacked', live + '.unpacked');
  } catch (cause) {
    // Do not mix the old unpacked tree with an already published new archive.
    if (!published) {
      if (movedOldUnpacked && !exists(live + '.unpacked')) try { fs.renameSync(previous! + '.unpacked', live + '.unpacked'); } catch { /* history retained */ }
      if (movedOld && !exists(live)) try { fs.renameSync(previous!, live); } catch { /* history retained */ }
    }
    throw new UserError('Archive swap failed; installation is incomplete.', 'Do not launch the application. Preserve the live, staging and .ara-history files and review them before recovery.');
  } finally { A.uncache(live); }
}
