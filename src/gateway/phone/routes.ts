/**
 * Dashboard + hook API for phone control and chat memory.
 *
 *   GET  /api/phone/state              settings (token masked), status, hooks, chats
 *   POST /api/phone/settings           partial settings
 *   POST /api/phone/install            install the hook bridge into hooks.json
 *   POST /api/phone/uninstall          remove it
 *   POST /api/phone/test               getMe + a test message
 *   POST /api/phone/pair               next /start to the bot sets the chat id (5 min)
 *   POST /api/phone/back               away mode off, release waiting chats
 *   POST /api/phone/event/<Event>      called by the hook bridge (X-ARA-Hook: 1)
 *   GET  /api/phone/chats/<id>/<file>  chat.md | summary.md | transcript.jsonl
 *
 * POSTs need "X-ARA-Control: 1" (dashboard) or "X-ARA-Hook: 1" (bridge):
 * browsers cannot add custom headers cross-site without a CORS preflight,
 * which the gateway never grants.
 */

import type * as http from 'http';
import * as fs from 'fs';
import log from '../../platform/log';
import {
  loadPhoneSettings,
  updatePhoneSettings,
  maskToken,
  phoneStatus,
  restartPhone,
  testTelegram,
  startPairing,
  releaseAll,
  savePhoneSettings,
  handleHookEvent,
  listChats,
  chatFile,
  chatsDir,
  type HookPayload,
} from './hub';
import { installHooks, uninstallHooks, hookStatus, syncHooks, hooksFile } from './install';
import { loadGuardSettings } from '../guardSettings';

const PREFIX = '/api/phone/';

function hookOpts(port: number): { port: number; waitMinutes: number; approveCommands: boolean; brake: boolean } {
  const s = loadPhoneSettings();
  return { port, waitMinutes: s.waitMinutes, approveCommands: s.approveCommands, brake: loadGuardSettings().commandBrake };
}

/** Keeps an installed bridge in step with the port and settings (call at start-up). */
export function syncPhoneHooks(port: number): void {
  try {
    if (syncHooks(hookOpts(port))) log.info('[Phone] hook bridge updated');
  } catch (e) {
    log.warn('[Phone] hook sync failed:', (e as Error).message);
  }
}

export function phoneState(port: number): unknown {
  const s = loadPhoneSettings();
  return {
    settings: { ...s, token: maskToken(s.token), hasToken: !!s.token },
    status: phoneStatus(),
    hooks: hookStatus(hookOpts(port)),
    hooksFile: hooksFile(),
    chatsDir: chatsDir(),
    chats: listChats(40),
  };
}

export function handlePhoneRoute(req: http.IncomingMessage, res: http.ServerResponse, body: string, port: number): boolean {
  const url = (req.url || '').split('?')[0];
  if (!url.startsWith(PREFIX)) return false;
  const route = url.slice(PREFIX.length);
  const json = (code: number, payload: unknown): void => {
    if (res.headersSent) return;
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  };
  let parsed: Record<string, unknown> = {};
  if (body) {
    try {
      const j = JSON.parse(body);
      if (j && typeof j === 'object') parsed = j as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  // Hook bridge: always answer 200 with a valid hook answer.
  if (req.method === 'POST' && route.startsWith('event/')) {
    if (req.headers['x-ara-hook'] !== '1') {
      json(403, { error: 'Missing X-ARA-Hook header.' });
      return true;
    }
    const event = decodeURIComponent(route.slice('event/'.length));
    // A Stop can wait a long time for the owner's reply: no socket timeout.
    req.socket.setTimeout(0);
    handleHookEvent(event, parsed as HookPayload).then(
      (out) => json(200, out),
      () => json(200, event === 'PreToolUse' ? { decision: 'allow' } : {}),
    );
    return true;
  }

  if (req.method === 'GET' && route === 'state') {
    json(200, phoneState(port));
    return true;
  }

  const fileMatch = /^chats\/([A-Za-z0-9_-]{1,100})\/(chat\.md|summary\.md|transcript\.jsonl)$/.exec(route);
  if (req.method === 'GET' && fileMatch) {
    const f = chatFile(fileMatch[1], fileMatch[2]);
    if (!f) {
      json(404, { error: 'Not found' });
      return true;
    }
    const isMd = f.endsWith('.md');
    res.writeHead(200, {
      'Content-Type': isMd ? 'text/markdown; charset=utf-8' : 'application/x-ndjson; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileMatch[1].slice(0, 8)}-${fileMatch[2]}"`,
    });
    fs.createReadStream(f).pipe(res);
    return true;
  }

  if (req.method !== 'POST') {
    json(404, { error: 'Unknown route' });
    return true;
  }
  if (req.headers['x-ara-control'] !== '1') {
    json(403, { error: 'Missing X-ARA-Control header.' });
    return true;
  }

  const run = async (): Promise<unknown> => {
    switch (route) {
      case 'settings': {
        const before = loadPhoneSettings();
        const s = updatePhoneSettings(parsed);
        if (s.token !== before.token || s.proxy !== before.proxy || s.apiBase !== before.apiBase) restartPhone();
        if (!s.away && before.away) releaseAll();
        syncPhoneHooks(port);
        return phoneState(port);
      }
      case 'install':
        installHooks({ ...hookOpts(port) });
        return phoneState(port);
      case 'uninstall':
        uninstallHooks();
        return phoneState(port);
      case 'test': {
        restartPhone();
        const r = await testTelegram();
        return { ...r, state: phoneState(port) };
      }
      case 'pair':
        startPairing();
        restartPhone();
        return phoneState(port);
      case 'back': {
        savePhoneSettings({ ...loadPhoneSettings(), away: false });
        const released = releaseAll();
        return { released, state: phoneState(port) };
      }
      default:
        throw Object.assign(new Error('Unknown route'), { status: 404 });
    }
  };
  run().then(
    (out) => json(200, out),
    (e: Error & { status?: number }) => json(e.status || 400, { error: e.message }),
  );
  return true;
}
