/** Fail-closed marker for an interrupted Classic archive/binary operation. */
import * as fs from 'fs';
import * as crypto from 'crypto';
import { UserError } from './ui';

export function assertNoClassicOperation(archive: string): void {
  try { fs.lstatSync(archive + '.ara-operation'); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; throw e; }
  throw new UserError('An interrupted Classic operation requires review.', 'Do not launch or retry. Preserve the .ara-operation marker, archive, binary, stages, history and backups; consult the recovery guide.');
}

/** Begin only under the Classic write lock. Never clear after failure. */
export function beginClassicOperation(archive: string, operation: 'install' | 'uninstall'): () => void {
  const marker = archive + '.ara-operation';
  assertNoClassicOperation(archive);
  const data = Buffer.from(JSON.stringify({ format: 1, operation, nonce: crypto.randomBytes(16).toString('hex') }) + '\n');
  let fd: number;
  try { fd = fs.openSync(marker, 'wx', 0o600); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') assertNoClassicOperation(archive); throw e; }
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  return () => {
    const st = fs.lstatSync(marker);
    if (!st.isFile() || st.nlink !== 1 || !fs.readFileSync(marker).equals(data)) throw new Error('Classic operation marker changed; retain it for review.');
    fs.unlinkSync(marker);
  };
}
