import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/** User home directory (respects ARA_HOME_OVERRIDE for tests). */
export function homeDir(): string {
  return process.env.ARA_HOME_OVERRIDE || os.homedir();
}

/**
 * Where ARA Gateway keeps its own state (models, router settings, keys, logs).
 * Default: ~/.ara/gateway. Override with ARA_DATA_DIR.
 */
export function dataDir(): string {
  const dir = process.env.ARA_DATA_DIR || path.join(homeDir(), '.ara', 'gateway');
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* read-only FS: callers handle missing files */
  }
  return dir;
}

export function dataFile(name: string): string {
  return path.join(dataDir(), name);
}

export function logDir(): string {
  const dir = path.join(dataDir(), 'logs');
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* ignore */
  }
  return dir;
}

/** Files that older builds of the proxy kept under ~/.gemini/antigravity. */
const LEGACY_FILES = ['custom_models.json', 'router_settings.json', 'unified_key.json'];

/**
 * One-time import of model/router config written by the legacy proxy.
 * Never overwrites existing ARA files. Returns the list of imported files.
 */
export function migrateLegacyData(): string[] {
  const legacyDir = path.join(homeDir(), '.gemini', 'antigravity');
  const imported: string[] = [];
  if (!fs.existsSync(legacyDir)) return imported;
  for (const name of LEGACY_FILES) {
    const src = path.join(legacyDir, name);
    const dst = dataFile(name);
    try {
      if (fs.existsSync(src) && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
        imported.push(name);
      }
    } catch {
      /* best effort */
    }
  }
  return imported;
}
