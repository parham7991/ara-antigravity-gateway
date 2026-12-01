/**
 * ARA Gateway process entry.
 *
 * Environment:
 *   ARA_PORT            pin the listen port (the patched Antigravity expects one fixed port)
 *   ARA_PARENT_PID      exit after this process (Antigravity) is gone
 *   ARA_WATCH_PROCESS   comma-separated image names that keep the gateway alive (Windows)
 *   ARA_RESIDENT=1      never exit on its own (IDE mode / manual runs)
 */
import * as fs from 'fs';
import * as http from 'http';
import * as cp from 'child_process';
import log from '../platform/log';
import { dataFile, migrateLegacyData } from '../platform/paths';
import { appVersion, SERVICE_NAME } from '../platform/version';
import { startProxy, stopProxy, onShutdownRequest } from './server';

const WATCH_INTERVAL_MS = 5000;
const AFTER_PARENT_GRACE_MS = 30000;

function probeExisting(port: number): Promise<{ service?: string; version?: string } | null> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/ara/health', timeout: 2000 }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve({});
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** true = seen, false = not running, null = could not tell */
function anyProcessRunning(images: string[]): boolean | null {
  if (process.platform !== 'win32' || images.length === 0) return null;
  try {
    const out = cp.execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf-8', windowsHide: true, timeout: 8000 });
    const lower = out.toLowerCase();
    return images.some((img) => lower.includes(`"${img.toLowerCase()}"`));
  } catch {
    return null;
  }
}

async function shutdown(reason: string, code = 0): Promise<void> {
  log.info(`[Gateway] ${reason} - shutting down`);
  try {
    await stopProxy();
  } catch {
    /* ignore */
  }
  setTimeout(() => process.exit(code), 300);
}

function startWatchdog(): void {
  if (process.env.ARA_RESIDENT === '1') {
    log.info('[Gateway] Resident mode: watchdog disabled');
    return;
  }
  const parentPid = Number(process.env.ARA_PARENT_PID) || 0;
  const images = (process.env.ARA_WATCH_PROCESS || 'Antigravity.exe')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parentPid) {
    log.info('[Gateway] No parent PID given: running until stopped');
    return;
  }
  let goneSince = 0;
  const timer = setInterval(() => {
    if (pidAlive(parentPid)) {
      goneSince = 0;
      return;
    }
    if (!goneSince) goneSince = Date.now();
    if (Date.now() - goneSince < AFTER_PARENT_GRACE_MS) return;
    // Parent closed. Another Antigravity window/instance may still be up.
    if (anyProcessRunning(images) === true) return;
    clearInterval(timer);
    void shutdown('Antigravity closed');
  }, WATCH_INTERVAL_MS);
  timer.unref();
}

export async function main(): Promise<void> {
  const pinned = Number(process.env.ARA_PORT) || 0;
  log.info(`[Gateway] ${SERVICE_NAME} v${appVersion()} starting (pid ${process.pid})`);

  const imported = migrateLegacyData();
  if (imported.length) log.info(`[Gateway] Imported legacy config: ${imported.join(', ')}`);

  if (pinned) {
    const existing = await probeExisting(pinned);
    if (existing && existing.service === SERVICE_NAME) {
      log.info(`[Gateway] Already running on port ${pinned} (v${existing.version}) - nothing to do`);
      process.exit(0);
    }
  }

  onShutdownRequest(() => void shutdown('Shutdown requested'));

  let port: number;
  try {
    port = await startProxy();
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err && err.code === 'EADDRINUSE') {
      log.error(`[Gateway] Port ${pinned || 'default'} is used by another program. Free it or reinstall with --port.`);
      process.exit(2);
    }
    log.error('[Gateway] Failed to start:', e);
    process.exit(1);
  }

  try {
    fs.writeFileSync(dataFile('active_port'), String(port));
    fs.writeFileSync(dataFile('gateway.pid'), String(process.pid));
  } catch {
    /* non-fatal */
  }
  log.info(`[Gateway] Ready: http://127.0.0.1:${port}/dashboard`);
  startWatchdog();

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

if (require.main === module) {
  void main();
}
