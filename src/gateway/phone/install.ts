/**
 * Installs ARA's hook bridge into Antigravity's global hooks file
 * (~/.gemini/config/hooks.json) under its own name, "ara-tm", next to any
 * hooks the user already has (those are never touched).
 *
 * The bridge is a tiny Node script that forwards the hook input to the
 * running gateway and prints the answer. When the gateway is not running it
 * returns an availability-oriented fallback on request errors
 * (PreToolUse: allow, others: {}). This is fail-open, not a security guarantee.
 */

import * as fs from 'fs';
import * as path from 'path';
import { globalRoot, writeFileSafe } from '../customize/common';

export const HOOK_KEY = 'ara-tm';

/** File tools the command brake checks through the hook (besides run_command). */
export const BRAKE_EDIT_TOOLS = ['write_to_file', 'replace_file_content', 'multi_replace_file_content', 'write_file', 'edit_file'];

export interface HookInstallOptions {
  port: number;
  waitMinutes: number;
  approveCommands: boolean;
  /** Command brake: check risky commands and file edits before they run. */
  brake?: boolean;
  /** Node binary to run the bridge with (default: the gateway's own). */
  nodePath?: string;
  platform?: NodeJS.Platform;
}

export const hookDir = (): string => path.join(globalRoot(), 'ara');
export const hooksFile = (): string => path.join(globalRoot(), 'hooks.json');

export function bridgeScript(port: number): string {
  return `#!/usr/bin/env node
// ARA Gateway hook bridge (by ARA TM). Forwards Antigravity hook events to
// the local gateway and prints its answer. Request errors fall back to allow for
// PreToolUse: this is fail-open and does not guarantee interception.
'use strict';
const http = require('http');
const PORT = ${Math.floor(port)};
const ev = process.argv[2] || '';
let input = '';
let sent = false;
function done(out) {
  let ok = '';
  try { if (out && typeof JSON.parse(out) === 'object') ok = out; } catch (e) {}
  process.stdout.write(ok || (ev === 'PreToolUse' ? '{"decision":"allow"}' : '{}'));
  process.exit(0);
}
function send() {
  if (sent) return;
  sent = true;
  let name = ev;
  if (!name) { try { name = JSON.parse(input).hookEventName || ''; } catch (e) {} }
  const body = Buffer.from(input || '{}', 'utf8');
  const req = http.request({
    host: '127.0.0.1', port: PORT, method: 'POST',
    path: '/api/phone/event/' + encodeURIComponent(name),
    headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'X-ARA-Hook': '1' },
  }, function (res) {
    let out = '';
    res.setEncoding('utf8');
    res.on('data', function (d) { out += d; });
    res.on('end', function () { done(res.statusCode === 200 ? out : ''); });
    res.on('error', function () { done(''); });
  });
  req.on('error', function () { done(''); });
  req.end(body);
}
process.on('uncaughtException', function () { done(''); });
process.stdin.setEncoding('utf8');
process.stdin.on('data', function (d) { input += d; });
process.stdin.on('end', send);
process.stdin.on('error', send);
setTimeout(send, 4000).unref();
`;
}

function launcherPath(platform: NodeJS.Platform): string {
  return path.join(hookDir(), platform === 'win32' ? 'hook.cmd' : 'hook.sh');
}

function launcherScript(nodePath: string, platform: NodeJS.Platform): string {
  if (platform === 'win32') return `@echo off\r\n"${nodePath}" "%~dp0ara-hook.js" %*\r\n`;
  return `#!/bin/sh\nexec "${nodePath}" "$(dirname "$0")/ara-hook.js" "$@"\n`;
}

/** Command line Antigravity runs for one event. */
export function hookCommand(event: string, platform: NodeJS.Platform = process.platform): string {
  const p = launcherPath(platform);
  return `${/\s/.test(p) ? `"${p}"` : p} ${event}`;
}

export function hookEntry(o: HookInstallOptions): Record<string, unknown> {
  const plat = o.platform || process.platform;
  const wait = Math.max(1, o.waitMinutes) * 60 + 60;
  const entry: Record<string, unknown> = {
    enabled: true,
    SessionStart: [{ type: 'command', command: hookCommand('SessionStart', plat), timeout: 20 }],
    Stop: [{ type: 'command', command: hookCommand('Stop', plat), timeout: wait }],
  };
  if (o.approveCommands || o.brake) {
    const pre = (matcher: string, timeout: number): Record<string, unknown> => ({ matcher, hooks: [{ type: 'command', command: hookCommand('PreToolUse', plat), timeout }] });
    const list = [pre('run_command', o.approveCommands ? wait : 20)];
    if (o.brake) for (const t of BRAKE_EDIT_TOOLS) list.push(pre(t, 20));
    entry.PreToolUse = list;
  }
  return entry;
}

function readHooks(): Record<string, unknown> {
  const f = hooksFile();
  if (!fs.existsSync(f)) return {};
  const text = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
  if (!text.trim()) return {};
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`${f} is not valid JSON. Fix or remove it, then try again.`);
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error(`${f} must be a JSON object.`);
  return j as Record<string, unknown>;
}

export function installHooks(o: HookInstallOptions): { file: string; bridge: string } {
  const plat = o.platform || process.platform;
  const node = o.nodePath || process.execPath;
  fs.mkdirSync(hookDir(), { recursive: true });
  fs.writeFileSync(path.join(hookDir(), 'ara-hook.js'), bridgeScript(o.port), 'utf8');
  const launcher = launcherPath(plat);
  fs.writeFileSync(launcher, launcherScript(node, plat), 'utf8');
  if (plat !== 'win32') {
    try {
      fs.chmodSync(launcher, 0o755);
    } catch {
      /* ignore */
    }
  }
  const hooks = readHooks();
  hooks[HOOK_KEY] = hookEntry(o);
  writeFileSafe(hooksFile(), JSON.stringify(hooks, null, 2) + '\n');
  return { file: hooksFile(), bridge: launcher };
}

export function uninstallHooks(): boolean {
  const hooks = readHooks();
  if (!(HOOK_KEY in hooks)) return false;
  delete hooks[HOOK_KEY];
  writeFileSafe(hooksFile(), JSON.stringify(hooks, null, 2) + '\n');
  return true;
}

export interface HookStatus {
  installed: boolean;
  upToDate: boolean;
  file: string;
  error?: string;
}

/** Installed? Matches the current port and options? */
export function hookStatus(o: HookInstallOptions): HookStatus {
  const file = hooksFile();
  try {
    const hooks = readHooks();
    const cur = hooks[HOOK_KEY];
    if (!cur) return { installed: false, upToDate: false, file };
    const bridge = path.join(hookDir(), 'ara-hook.js');
    const bridgeOk = fs.existsSync(bridge) && fs.readFileSync(bridge, 'utf8') === bridgeScript(o.port);
    const plat = o.platform || process.platform;
    const lp = launcherPath(plat);
    const launcherOk = fs.existsSync(lp) && fs.readFileSync(lp, 'utf8') === launcherScript(o.nodePath || process.execPath, plat);
    const same = JSON.stringify(cur) === JSON.stringify(hookEntry(o));
    return { installed: true, upToDate: bridgeOk && launcherOk && same, file };
  } catch (e) {
    return { installed: false, upToDate: false, file, error: (e as Error).message };
  }
}

/** Re-writes an installed bridge when the port or options changed. No-op when not installed. */
export function syncHooks(o: HookInstallOptions): boolean {
  const st = hookStatus(o);
  if (!st.installed || st.upToDate) return false;
  installHooks(o);
  return true;
}
