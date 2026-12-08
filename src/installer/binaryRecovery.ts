/** Conservative single-file binary backup and replacement; retain prior bytes. */
import * as fs from 'fs';
import * as path from 'path';

function writeVerified(file: string, bytes: Buffer, mode: number): void {
  const fd = fs.openSync(file, 'wx', mode);
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (!fs.readFileSync(file).equals(bytes)) throw new Error('Binary staged-copy verification failed.');
}
function regular(file: string): fs.Stats {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.nlink !== 1) throw new Error('Binary must be a regular, unlinked file.');
  return st;
}
/** Never replace an existing original backup, even if stale or unreadable. */
export function createBinaryBackupIfAbsent(file: string, backup: string, expected: Buffer): void {
  try { fs.lstatSync(backup); return; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const mode = regular(file).mode & 0o777;
  const dir = fs.mkdtempSync(file + '.ara-backup-stage-'); const staged = path.join(dir, 'backup');
  writeVerified(staged, expected, mode);
  if (!fs.readFileSync(file).equals(expected)) throw new Error('Binary changed while backup was prepared.');
  try { fs.linkSync(staged, backup); }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  // If cleanup fails the private duplicate is intentionally retained.
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
}
/** Stage and verify replacement and a private retained previous binary. */
export function writeBinaryWithRecovery(file: string, expected: Buffer, replacement: Buffer): void {
  const mode = regular(file).mode & 0o777;
  if (!fs.readFileSync(file).equals(expected)) throw new Error('Binary changed before staging.');
  const dir = fs.mkdtempSync(file + '.ara-history-');
  const previous = path.join(dir, 'before'); const staged = path.join(dir, 'after');
  writeVerified(previous, expected, mode);
  writeVerified(staged, replacement, mode);
  regular(file);
  if (!fs.readFileSync(file).equals(expected)) throw new Error('Binary changed during staging; copies were retained.');
  fs.renameSync(staged, file);
  if (!fs.readFileSync(file).equals(replacement)) throw new Error('Binary replacement verification failed; previous copy retained.');
}
