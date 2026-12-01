import * as fs from 'fs';
import * as path from 'path';
import * as asar from '@electron/asar';

interface HeaderNode {
  files?: Record<string, HeaderNode>;
  unpacked?: boolean;
  link?: string;
  size?: number;
}

export interface Entry {
  rel: string; // posix-style relative path
  type: 'directory' | 'file' | 'link';
  unpacked: boolean;
  link?: string;
}

/** asar looks paths up with the platform separator ("a/b/c" fails on Windows). */
const native = (rel: string): string => rel.split('/').join(path.sep);

/** Read one file from an archive as UTF-8 (null if missing). */
export function readText(archive: string, rel: string): string | null {
  try {
    return asar.extractFile(archive, native(rel)).toString('utf-8');
  } catch {
    return null;
  }
}

export function hasFile(archive: string, rel: string): boolean {
  try {
    asar.statFile(archive, native(rel));
    return true;
  } catch {
    return false;
  }
}

export function uncache(archive: string): void {
  try {
    asar.uncache(archive);
  } catch {
    /* ignore */
  }
}

/** Flatten the archive header, preserving each entry's unpacked flag. */
export function listEntries(archive: string): Entry[] {
  const { header } = asar.getRawHeader(archive) as unknown as { header: HeaderNode };
  const out: Entry[] = [];
  const walk = (node: HeaderNode, prefix: string, parentUnpacked: boolean): void => {
    for (const [name, child] of Object.entries(node.files || {})) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (child.files) {
        const unpacked = !!child.unpacked || parentUnpacked;
        out.push({ rel, type: 'directory', unpacked });
        walk(child, rel, unpacked);
      } else if (child.link !== undefined) {
        out.push({ rel, type: 'link', unpacked: !!child.unpacked, link: child.link });
      } else {
        out.push({ rel, type: 'file', unpacked: !!child.unpacked });
      }
    }
  };
  walk(header, '', false);
  return out;
}

export function extractAll(archive: string, dest: string): void {
  fs.rmSync(dest, { recursive: true, force: true });
  asar.extractAll(archive, dest);
}

/**
 * Re-pack `srcDir` into `dest`, giving every entry the same packed/unpacked
 * placement it had in `layout` (the original archive). Files that do not
 * exist in the layout are packed.
 */
export async function packLike(srcDir: string, dest: string, layout: Entry[]): Promise<void> {
  const known = new Map(layout.map((e) => [e.rel, e]));
  const streams: asar.AsarStreamType[] = [];

  const walk = (dir: string, prefix: string): void => {
    const names = fs.readdirSync(dir).sort();
    for (const name of names) {
      const abs = path.join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      const st = fs.lstatSync(abs);
      const info = known.get(rel);
      const unpacked = info ? info.unpacked : false;
      const p = rel.split('/').join(path.sep);
      if (st.isSymbolicLink()) {
        streams.push({
          type: 'link',
          path: p,
          unpacked,
          symlink: fs.readlinkSync(abs),
          stat: st as never,
          streamGenerator: () => fs.createReadStream(abs),
        } as never);
      } else if (st.isDirectory()) {
        streams.push({ type: 'directory', path: p, unpacked } as never);
        walk(abs, rel);
      } else {
        streams.push({
          type: 'file',
          path: p,
          unpacked,
          stat: st as never,
          streamGenerator: () => fs.createReadStream(abs),
        } as never);
      }
    }
  };
  walk(srcDir, '');

  fs.rmSync(dest, { force: true });
  fs.rmSync(dest + '.unpacked', { recursive: true, force: true });
  const ws = await asar.createPackageFromStreams(dest, streams);
  await new Promise<void>((resolve, reject) => {
    const w = ws as unknown as fs.WriteStream;
    if (w.closed) return resolve();
    w.on('close', () => resolve());
    w.on('error', reject);
  });
  uncache(dest);
}
