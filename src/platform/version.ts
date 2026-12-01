import * as fs from 'fs';
import * as path from 'path';

let cached: string | undefined;

/** Package version, read once from package.json next to dist/. */
export function appVersion(): string {
  if (cached) return cached;
  for (const rel of ['../../package.json', '../../../package.json']) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf-8'));
      if (pkg && pkg.name === 'ara-antigravity-gateway' && pkg.version) {
        cached = String(pkg.version);
        return cached;
      }
    } catch {
      /* try next */
    }
  }
  cached = '0.0.0';
  return cached;
}

export const SERVICE_NAME = 'ara-gateway';
