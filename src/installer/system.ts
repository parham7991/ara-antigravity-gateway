import * as path from 'path';
import * as cp from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as net from 'net';

export const isWindows = process.platform === 'win32';

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Query by image name solely as a conservative blocker, not ownership proof. */
export function checkWindowsProcess(image: string, run: () => string = () =>
  cp.execFileSync('tasklist', ['/FO', 'CSV', '/NH'], {
    encoding: 'utf-8', windowsHide: true, timeout: 10000,
  })): boolean {
  try {
    const out = run();
    const lines = out.split(/\r?\n/).filter((line) => line.trim());
    // A complete process list has at least tasklist itself. Refuse malformed or
    // diagnostic text instead of mistaking it for an absent target process.
    if (!lines.length || lines.some((line) => !/^"[^"\r\n]+","\d+",/.test(line.trim()))) throw new Error('invalid tasklist response');
    return lines.some((line) => line.trim().toLowerCase().startsWith(`"${image.toLowerCase()}",`));
  } catch {
    throw new Error(`Could not check whether ${image} is running; close the application and check Windows process listing before retrying.`);
  }
}

export function isProcessRunning(image: string): boolean {
  if (!isWindows) return false;
  return checkWindowsProcess(image);
}

export async function waitUntilGone(images: string[], timeoutMs = 15000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (!images.some(isProcessRunning)) return true;
    await sleep(500);
  }
  return !images.some(isProcessRunning);
}

export function launchDetached(exe: string, args: string[] = [], env?: NodeJS.ProcessEnv): void {
  const child = cp.spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false, env: env || process.env });
  child.unref();
}

export function openUrl(url: string): void {
  if (isWindows) cp.spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  else if (process.platform === 'darwin') cp.spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  else cp.spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

export interface Health {
  service?: string;
  version?: string;
  pid?: number;
  status?: string;
}

export function getHealth(port: number, timeoutMs = 2000): Promise<Health | null> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/ara/health', timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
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

export function requestShutdown(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: '/ara/shutdown', method: 'POST', headers: { 'X-ARA-Control': '1' }, timeout: 3000 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 202);
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

/** PIDs listening on a local TCP port (Windows only). */
export function pidsOnPort(port: number): number[] {
  if (!isWindows) return [];
  try {
    const out = cp.execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf-8', windowsHide: true, timeout: 10000 });
    const pids = new Set<number>();
    for (const line of out.split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      if (cols.length >= 5 && /LISTENING/i.test(cols[3]) && cols[1].endsWith(`:${port}`)) pids.add(Number(cols[4]));
    }
    return [...pids].filter((p) => p > 0);
  } catch {
    return [];
  }
}

function imageOf(pid: number): string | null {
  try {
    const out = cp.execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf-8', windowsHide: true, timeout: 10000 });
    const m = /^"([^"]+)"/.exec(out.trim());
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** Stop only a service identifying itself as ARA. This is a protocol check,
 * not authentication against a malicious local process. Never kill by PID. */
export async function shutdownIdentifiedGateway(port: number): Promise<boolean> {
  const h = await getHealth(port);
  if (!h || h.service !== 'ara-gateway') return false;
  return requestShutdown(port);
}

/** Check whether the IPv4 loopback address used by the gateway is bindable. */
export function isLoopbackPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen({ port, host: '127.0.0.1', exclusive: true }, () => probe.close(() => resolve(true)));
  });
}

/** Attempt graceful shutdown only for an identified gateway; never terminate
 * a process merely because its executable is named node. Binding is checked on
 * every platform; another process can still race to bind after this check. */
export async function freePort(port: number): Promise<{ freed: boolean; blocker?: string }> {
  if (await isLoopbackPortFree(port)) return { freed: true };
  if (await shutdownIdentifiedGateway(port)) {
    // Give the gateway time to close. Bound the wait; never force-kill a PID.
    for (let i = 0; i < 12; i++) {
      await sleep(100);
      if (await isLoopbackPortFree(port)) return { freed: true };
    }
  }
  const pid = pidsOnPort(port)[0];
  const image = pid ? imageOf(pid) : null;
  return { freed: false, blocker: pid ? `${image || 'process'} (pid ${pid})` : 'another listener or an unavailable loopback port' };
}

/** rename with retries: Windows keeps files locked for a moment after a process exits. */
export async function renameRetry(from: string, to: string, attempts = 10): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= attempts - 1 || !['EPERM', 'EBUSY', 'EACCES'].includes(code || '')) throw e;
      await sleep(500 * (i + 1));
    }
  }
}

export function copyDir(src: string, dest: string): void {
  fs.cpSync(src, dest, { recursive: true, force: true });
}

// ─── Startup entries (no admin rights needed) ────────────────────────────



export function startupDir(): string | null {
  const appData = process.env.APPDATA;
  if (!appData) return null;
  return path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
}

function vbsQuote(s: string): string {
  return '"' + s.replace(/"/g, '""') + '"';
}

/**
 * Create a hidden-window startup script that runs `exe args...` at logon.
 * `env` entries are set for the launched process only.
 */
export function createStartupEntry(name: string, exe: string, args: string[], env: Record<string, string> = {}): string | null {
  const dir = startupDir();
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  const cmdLine = [exe, ...args].map((a) => '""' + a.replace(/"/g, '') + '""').join(' ');
  const lines = ['\' ' + name + ' (created by ARA Gateway)', 'Set sh = CreateObject("WScript.Shell")'];
  for (const [k, v] of Object.entries(env)) lines.push(`sh.Environment("Process")(${vbsQuote(k)}) = ${vbsQuote(v)}`);
  lines.push(`sh.Run "${cmdLine}", 0, False`);
  const file = path.join(dir, `${name}.vbs`);
  fs.writeFileSync(file, lines.join('\r\n') + '\r\n', 'utf-8');
  return file;
}

export function removeStartupEntry(name: string): void {
  const dir = startupDir();
  if (!dir) return;
  fs.rmSync(path.join(dir, `${name}.vbs`), { force: true });
}

export function startupEntryExists(name: string): boolean {
  const dir = startupDir();
  return !!dir && fs.existsSync(path.join(dir, `${name}.vbs`));
}

/** Run a startup entry now (hidden), e.g. right after installing it. */
export function runStartupEntry(name: string): void {
  const dir = startupDir();
  if (!dir || !isWindows) return;
  const file = path.join(dir, `${name}.vbs`);
  if (fs.existsSync(file)) cp.spawn('wscript.exe', [file], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
