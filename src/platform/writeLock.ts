import * as fs from 'fs';
import * as path from 'path';

/**
 * Exclusive, cooperative interprocess lock for a read-modify-write transaction.
 * A lock left by a crash is deliberately not guessed stale or removed.
 * It cannot coordinate older versions or external editors.
 */
function acquire(file: string): () => void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lock = file + '.lock';
  let fd: number;
  try {
    fd = fs.openSync(lock, 'wx', 0o600);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error('Settings are locked by another writer or an interrupted operation; retain files and review the lock.');
    }
    throw new Error('Cannot acquire settings write lock; existing files were not changed.');
  }
  return () => {
    try {
      const mine = fs.fstatSync(fd); const now = fs.lstatSync(lock);
      if (now.isFile() && mine.ino === now.ino && mine.dev === now.dev) fs.unlinkSync(lock);
    } catch { /* a stale lock may require manual review */ }
    try { fs.closeSync(fd); } catch { /* best effort */ }
  };
}

export function withWriteLock<T>(file: string, work: () => T): T {
  const release = acquire(file);
  try { return work(); } finally { release(); }
}

/** Holds the same cooperative lock across async operations. */
export async function withAsyncWriteLock<T>(file: string, work: () => Promise<T>): Promise<T> {
  const release = acquire(file);
  try { return await work(); } finally { release(); }
}
