import * as fs from 'fs';
import * as path from 'path';
import { logDir } from './paths';

type Level = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SILENT = 100;
const MAX_LOG_BYTES = 5 * 1024 * 1024;

function threshold(): number {
  const env = (process.env.ARA_LOG_LEVEL || 'info').toLowerCase() as Level;
  if ((env as string) === 'silent') return SILENT;
  return LEVELS[env] ?? LEVELS.info;
}

let filePath: string | null | undefined;

function logFile(): string | null {
  if (filePath !== undefined) return filePath;
  if (process.env.ARA_LOG_FILE === '0' || process.env.VITEST) {
    filePath = null;
    return filePath;
  }
  try {
    filePath = process.env.ARA_LOG_FILE || path.join(logDir(), 'gateway.log');
    // simple size-based rotation: gateway.log -> gateway.log.1
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > MAX_LOG_BYTES) {
      fs.renameSync(filePath, filePath + '.1');
    }
  } catch {
    filePath = null;
  }
  return filePath;
}

function fmt(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return arg.stack || arg.message;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

function write(level: Level, args: unknown[]): void {
  if (LEVELS[level] < threshold()) return;
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${args.map(fmt).join(' ')}`;
  const sink = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  sink(line);
  const f = logFile();
  if (f) {
    try {
      fs.appendFileSync(f, line + '\n');
    } catch {
      /* disk full / locked: console output is enough */
    }
  }
}

/** Minimal logger with the same surface the gateway modules expect. */
const log = {
  debug: (...args: unknown[]) => write('debug', args),
  info: (...args: unknown[]) => write('info', args),
  warn: (...args: unknown[]) => write('warn', args),
  error: (...args: unknown[]) => write('error', args),
  log: (...args: unknown[]) => write('info', args),
};

export default log;
export { log };
