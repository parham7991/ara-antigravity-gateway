/**
 * Phone + chat memory.
 *
 * Antigravity runs small programs ("hooks") at fixed moments of a chat. ARA
 * installs one tiny bridge for three of them and does the work here:
 *
 *  - Stop (the agent finished its turn):
 *      1. back up the chat log and write a short summary (always local);
 *      2. send "done" (or "stopped: error") with the last answer to Telegram;
 *      3. in away mode, wait for the owner's reply and hand it back to the
 *         agent as its next instruction ({"decision":"continue"}).
 *  - PreToolUse (only when "approve commands from phone" is on, in away
 *    mode): send the command with Allow / Deny buttons and wait.
 *  - SessionStart (a new chat): tell the agent what the last chats in the
 *    same project were about, from the saved summaries.
 *
 * Design follows the strongest remote-control projects for coding agents
 * (probelabs/afk, Manta-Network/cc-remote-approval, hlebtkachenko/claude-
 * telegram-hook): owner-only chat, buttons for approvals, a plain reply to
 * give the next task, an explicit away mode so nothing waits while you sit
 * at the computer, and a safe answer on every timeout.
 */

import * as fs from 'fs';
import * as crypto from 'crypto';
import * as path from 'path';
import { dataDir, dataFile, homeDir } from '../../platform/paths';
import { encryptString, decryptString, isDecryptionFailure } from '../../platform/keystore';
import { withWriteLock } from '../../platform/writeLock';
import log from '../../platform/log';
import { tgCall as realTgCall, clip, DEFAULT_API_BASE, TgError, type TgConfig, type TgUpdate, type TgMessage } from './telegram';
import { digestTranscript, summaryMarkdown, chatMarkdown, startNote, oneLine, type ChatDigest } from './transcript';
import { usageSnapshot } from '../usage';
import { loadGuardSettings } from '../guardSettings';
import { activeRules, checkToolCall, markHookSeen, noteBrake } from '../commandGuard';

// ─── settings ─────────────────────────────────────────────────────────────

export interface PhoneSettings {
  /** Telegram bot token from @BotFather (stored encrypted). */
  token: string;
  /** The owner's chat id; updates from any other chat are ignored. */
  chatId: string;
  /** Bot API address (a relay or self-hosted server when Telegram is blocked). */
  apiBase: string;
  /** socks5://host:port or http://host:port; empty = direct. */
  proxy: string;
  /** Message when a chat finishes or stops with an error. */
  notifyDone: boolean;
  /** Away mode: finished chats wait for your reply from the phone. */
  away: boolean;
  /** In away mode, terminal commands need Allow from the phone. */
  approveCommands: boolean;
  /** How long a chat waits for your answer (minutes). */
  waitMinutes: number;
  /** Back up every chat and keep a summary. */
  backup: boolean;
  /** Tell new chats what the last chats in the same project did. */
  startSummary: boolean;
}

export const PHONE_DEFAULTS: PhoneSettings = {
  token: '',
  chatId: '',
  apiBase: DEFAULT_API_BASE,
  proxy: '',
  notifyDone: true,
  away: false,
  approveCommands: false,
  waitMinutes: 30,
  backup: true,
  startSummary: true,
};

let fileOverride: string | null = null;
const settingsFile = (): string => fileOverride || dataFile('phone.json');

/** Test hook. */
export function setPhoneSettingsFile(p: string | null): void {
  fileOverride = p;
}

export function clampWait(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return PHONE_DEFAULTS.waitMinutes;
  return Math.min(240, Math.max(1, Math.round(n)));
}

function decodePhoneSettings(raw: Partial<PhoneSettings>): PhoneSettings {
  return {
    token: raw.token ? decryptString(String(raw.token)) : '',
    chatId: raw.chatId ? String(raw.chatId) : '',
    apiBase: typeof raw.apiBase === 'string' && raw.apiBase.trim() ? raw.apiBase.trim() : DEFAULT_API_BASE,
    proxy: typeof raw.proxy === 'string' ? raw.proxy.trim() : '',
    notifyDone: raw.notifyDone !== false,
    away: raw.away === true,
    approveCommands: raw.approveCommands === true,
    waitMinutes: clampWait(raw.waitMinutes ?? PHONE_DEFAULTS.waitMinutes),
    backup: raw.backup !== false,
    startSummary: raw.startSummary !== false,
  };
}

export function loadPhoneSettings(): PhoneSettings {
  try {
    return decodePhoneSettings(JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) as Partial<PhoneSettings>);
  } catch {
    return { ...PHONE_DEFAULTS };
  }
}

// Writes require an exact, supported original view. Reads remain compatible,
// but their fallback defaults must never authorize an overwrite.
function readPhoneForWrite(file: string): { content: string | null; settings: PhoneSettings } {
  let st: fs.Stats;
  try { st = fs.lstatSync(file); } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { content: null, settings: { ...PHONE_DEFAULTS } };
    throw new Error('Cannot inspect phone settings; retain the existing files.');
  }
  if (!st.isFile() || st.nlink !== 1) throw new Error('Phone settings must be a regular unlinked file; retain the existing files.');
  const content = fs.readFileSync(file, 'utf8');
  let value: unknown;
  try { value = JSON.parse(content); } catch { throw new Error('Phone settings are unreadable; retain and review the existing file.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Unsupported phone settings; retain the existing file.');
  const raw = value as Record<string, unknown>;
  const strings = ['token', 'chatId', 'apiBase', 'proxy'];
  const bools = ['notifyDone', 'away', 'approveCommands', 'backup', 'startSummary'];
  if (Object.keys(raw).some((k) => ![...strings, ...bools, 'waitMinutes'].includes(k)) ||
      strings.some((k) => raw[k] !== undefined && typeof raw[k] !== 'string') ||
      bools.some((k) => raw[k] !== undefined && typeof raw[k] !== 'boolean') ||
      (raw.waitMinutes !== undefined && (typeof raw.waitMinutes !== 'number' || !Number.isFinite(raw.waitMinutes)))) {
    throw new Error('Unsupported phone settings; retain and review the existing file.');
  }
  const settings = decodePhoneSettings(raw as Partial<PhoneSettings>);
  if (isDecryptionFailure(settings.token)) throw new Error('Phone token cannot be decrypted; retain the file and recover its original keyring.');
  return { content, settings };
}

function writePhoneSnapshot(file: string, original: string | null, settings: PhoneSettings): void {
  const out = { ...settings, token: settings.token ? encryptString(settings.token) : '' };
  const tmp = `${file}.ara-tmp-${process.pid}-${crypto.randomBytes(12).toString('hex')}`;
  let owned = true;
  try {
    try { fs.writeFileSync(tmp, JSON.stringify(out, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' }); }
    catch (err) { if ((err as NodeJS.ErrnoException).code === 'EEXIST') owned = false; throw err; }
    let current: string | null = null;
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.nlink !== 1) throw new Error('Phone settings changed during update.');
      current = fs.readFileSync(file, 'utf8');
    } catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }
    if (current !== original) throw new Error('Phone settings changed during update; retain the existing file.');
    fs.renameSync(tmp, file);
  } finally { if (owned) try { fs.rmSync(tmp, { force: true }); } catch { /* best effort */ } }
}

/** Full replacement; internal read-modify-write callers should use updatePhoneSettings. */
export function savePhoneSettings(s: PhoneSettings): void {
  const file = settingsFile();
  withWriteLock(file, () => {
    const snapshot = readPhoneForWrite(file);
    writePhoneSnapshot(file, snapshot.content, s);
  });
}

/** Applies a partial update from the dashboard and returns the new settings. */
export function updatePhoneSettings(patch: Record<string, unknown>): PhoneSettings {
  const file = settingsFile();
  return withWriteLock(file, () => {
    const snapshot = readPhoneForWrite(file);
    const cur = snapshot.settings;
    const next: PhoneSettings = { ...cur };
    const s = (k: string): string | undefined => (typeof patch[k] === 'string' ? (patch[k] as string).trim() : undefined);
    const b = (k: string): boolean | undefined => (typeof patch[k] === 'boolean' ? (patch[k] as boolean) : undefined);
    const token = s('token');
    if (token !== undefined && !token.includes('…')) next.token = token; // masked value = unchanged
    const chatId = s('chatId');
    if (chatId !== undefined) {
      if (chatId && !/^-?\d{1,20}$/.test(chatId)) throw new Error('Chat id must be a number.');
      next.chatId = chatId;
    }
    const apiBase = s('apiBase');
    if (apiBase !== undefined) {
      const v = apiBase || DEFAULT_API_BASE;
      if (!/^https?:\/\/[^\s]+$/i.test(v)) throw new Error('API address must start with https:// or http://');
      next.apiBase = v.replace(/\/+$/, '');
    }
    const proxy = s('proxy');
    if (proxy !== undefined) {
      if (proxy && !/^(socks5h?|socks|https?):\/\/[^\s]+$/i.test(proxy)) throw new Error('Proxy must look like socks5://127.0.0.1:10808 or http://127.0.0.1:10809');
      next.proxy = proxy;
    }
    for (const k of ['notifyDone', 'away', 'approveCommands', 'backup', 'startSummary'] as const) {
      const v = b(k);
      if (v !== undefined) next[k] = v;
    }
    if (patch.waitMinutes !== undefined) next.waitMinutes = clampWait(patch.waitMinutes);
    if (token !== undefined && token !== cur.token && !token.includes('…')) next.chatId = chatId ?? ''; // new bot = pair again
    writePhoneSnapshot(file, snapshot.content, next);
    return next;
  });
}

export function maskToken(t: string): string {
  if (!t) return '';
  return t.length > 12 ? `${t.slice(0, 6)}…${t.slice(-4)}` : '••••';
}

const tgConfig = (s: PhoneSettings): TgConfig => ({ token: s.token, apiBase: s.apiBase, proxy: s.proxy });
const ready = (s: PhoneSettings): boolean => !!(s.token && s.chatId);

// Test hook: replace the Telegram transport.
type TgFn = <T = unknown>(cfg: TgConfig, method: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<T>;
let tgCall: TgFn = realTgCall;
export function setTelegramTransport(fn: TgFn | null): void {
  tgCall = fn || realTgCall;
}

// ─── chat backups ─────────────────────────────────────────────────────────

export interface ChatMeta {
  id: string;
  title: string;
  workspace: string;
  updated: number;
  userMessages: number;
  toolCalls: number;
  bytes: number;
  digest: ChatDigest;
}

let chatsOverride: string | null = null;
export function chatsDir(): string {
  return chatsOverride || path.join(dataDir(), 'chats');
}
/** Test hook. */
export function setChatsDir(p: string | null): void {
  chatsOverride = p;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** "file:///e:/A%20B/x" or "E:\\A B\\x\\" -> "e:/a b/x" (for comparing projects). */
export function normWorkspace(p: unknown): string {
  let s = typeof p === 'string' ? p : '';
  if (!s) return '';
  if (/^file:\/\//i.test(s)) {
    try {
      s = decodeURIComponent(s.replace(/^file:\/\/\/?/i, ''));
    } catch {
      s = s.replace(/^file:\/\/\/?/i, '');
    }
  }
  s = s.replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' || /^[a-z]:\//i.test(s) ? s.toLowerCase() : s;
}

export interface HookPayload {
  conversationId?: string;
  workspacePaths?: string[];
  transcriptPath?: string;
  modelName?: string;
  lastUserInput?: string;
  hookEventName?: string;
  terminationReason?: string;
  error?: string;
  fullyIdle?: boolean;
  continuationActive?: boolean;
  executionNum?: number;
  toolCall?: { id?: string; name?: string; args?: Record<string, unknown> } | null;
  [k: string]: unknown;
}

/** Where Antigravity keeps the log of a chat, when the hook did not say. */
export function findTranscript(p: HookPayload): string {
  if (p.transcriptPath && fs.existsSync(p.transcriptPath)) return p.transcriptPath;
  const id = p.conversationId;
  if (!id || !SAFE_ID.test(id)) return '';
  for (const app of ['antigravity', 'antigravity-ide', 'antigravity-cli']) {
    const f = path.join(homeDir(), '.gemini', app, 'brain', id, '.system_generated', 'logs', 'transcript.jsonl');
    if (fs.existsSync(f)) return f;
  }
  return '';
}

const MAX_DIGEST_BYTES = 80 * 1024 * 1024;

/** Copies the chat log into ARA's data folder and writes summary.md + chat.md. */
export function backupChat(p: HookPayload): ChatMeta | null {
  const id = p.conversationId || '';
  if (!SAFE_ID.test(id)) return null;
  const src = findTranscript(p);
  if (!src) return null;
  const st = fs.statSync(src);
  const dir = path.join(chatsDir(), id);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(src, path.join(dir, 'transcript.jsonl'));
  if (st.size > MAX_DIGEST_BYTES) return null;
  const text = fs.readFileSync(src, 'utf8');
  const digest = digestTranscript(text);
  const workspace = (p.workspacePaths || [])[0] || readMeta(id)?.workspace || '';
  const meta: ChatMeta = {
    id,
    title: digest.title || readMeta(id)?.title || `Chat ${id.slice(0, 8)}`,
    workspace,
    updated: Date.now(),
    userMessages: digest.userMessages.length,
    toolCalls: digest.toolCalls,
    bytes: st.size,
    digest: { ...digest, userMessages: digest.userMessages.slice(-8), commands: digest.commands.slice(-10), files: digest.files.slice(-30), lastAnswer: digest.lastAnswer.slice(0, 3000) },
  };
  fs.writeFileSync(path.join(dir, 'summary.md'), summaryMarkdown(digest, { id, workspace }), 'utf8');
  fs.writeFileSync(path.join(dir, 'chat.md'), chatMarkdown(text, meta.title), 'utf8');
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta), 'utf8');
  return meta;
}

export function readMeta(id: string): ChatMeta | null {
  if (!SAFE_ID.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(chatsDir(), id, 'meta.json'), 'utf8')) as ChatMeta;
  } catch {
    return null;
  }
}

export function listChats(limit = 100): Omit<ChatMeta, 'digest'>[] {
  let ids: string[] = [];
  try {
    ids = fs.readdirSync(chatsDir()).filter((n) => SAFE_ID.test(n));
  } catch {
    return [];
  }
  const out: Omit<ChatMeta, 'digest'>[] = [];
  for (const id of ids) {
    const m = readMeta(id);
    if (!m) continue;
    const { digest: _d, ...rest } = m;
    void _d;
    out.push(rest);
  }
  return out.sort((a, b) => b.updated - a.updated).slice(0, limit);
}

/** Path of a saved file of one chat (chat.md, summary.md, transcript.jsonl), or ''. */
export function chatFile(id: string, name: string): string {
  if (!SAFE_ID.test(id) || !['chat.md', 'summary.md', 'transcript.jsonl'].includes(name)) return '';
  const f = path.join(chatsDir(), id, name);
  return fs.existsSync(f) ? f : '';
}

/** Note for a new chat: the last two saved chats of the same project. */
export function noteForNewChat(p: HookPayload): string {
  const ws = normWorkspace((p.workspacePaths || [])[0]);
  if (!ws) return '';
  const items = listChats(200)
    .filter((m) => m.id !== p.conversationId && normWorkspace(m.workspace) === ws && m.userMessages > 0)
    .slice(0, 2)
    .map((m) => readMeta(m.id))
    .filter((m): m is ChatMeta => !!m)
    .map((m) => ({ digest: m.digest, updated: m.updated }));
  return startNote(items);
}

// ─── Telegram: sending and waiting for answers ────────────────────────────

export type Answer =
  | { kind: 'text'; text: string }
  | { kind: 'allow' }
  | { kind: 'deny' }
  | { kind: 'stop' }
  | { kind: 'back' }
  | { kind: 'timeout' };

interface Pending {
  kind: 'stop' | 'approve';
  title: string;
  created: number;
  resolve: (a: Answer) => void;
}

const pending = new Map<number, Pending>();
const status = { polling: false, lastError: '', botName: '', lastOk: 0, conflict: false };
let pairingUntil = 0;

export function phoneStatus(): Record<string, unknown> {
  return {
    polling: status.polling,
    lastError: status.lastError,
    botName: status.botName,
    lastOk: status.lastOk,
    conflict: status.conflict,
    pairing: pairingUntil > Date.now(),
    waiting: [...pending.values()].map((p) => ({ kind: p.kind, title: p.title, since: p.created })),
  };
}

export async function sendText(s: PhoneSettings, text: string, extra: Record<string, unknown> = {}): Promise<TgMessage> {
  return tgCall<TgMessage>(tgConfig(s), 'sendMessage', { chat_id: s.chatId, text: clip(text), disable_web_page_preview: true, ...extra });
}

/** Sends a plain note to the owner when the phone bridge is set up. False when it is not. */
export async function notifyOwner(text: string): Promise<boolean> {
  const s = loadPhoneSettings();
  if (!ready(s)) return false;
  try {
    await sendText(s, text);
    return true;
  } catch (e) {
    status.lastError = (e as Error).message;
    return false;
  }
}

function waitForAnswer(messageId: number, kind: Pending['kind'], title: string, minutes: number): Promise<Answer> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (a: Answer): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      pending.delete(messageId);
      resolve(a);
    };
    const timer = setTimeout(() => finish({ kind: 'timeout' }), minutes * 60_000);
    if (typeof timer.unref === 'function') timer.unref();
    pending.set(messageId, { kind, title, created: Date.now(), resolve: finish });
  });
}

/** Releases every waiting chat (owner is back at the computer). */
export function releaseAll(): number {
  const n = pending.size;
  for (const p of [...pending.values()]) p.resolve({ kind: 'back' });
  return n;
}

async function editDone(s: PhoneSettings, messageId: number, suffix: string): Promise<void> {
  try {
    await tgCall(tgConfig(s), 'editMessageReplyMarkup', { chat_id: s.chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });
  } catch {
    /* message too old or unchanged */
  }
  if (suffix) {
    try {
      await sendText(s, suffix, { reply_to_message_id: messageId });
    } catch {
      /* ignore */
    }
  }
}

const HELP =
  'ARA Gateway bot\n\n' +
  '/away  - finished chats wait for your answer here\n' +
  '/back  - you are at the computer (nothing waits)\n' +
  '/status - what is waiting now\n' +
  '/usage - tokens used today\n\n' +
  'When a chat is waiting, reply to its message with the next task.';

/** Handles one update from Telegram (owner-only). */
export async function handleUpdate(u: TgUpdate): Promise<void> {
  const s = loadPhoneSettings();
  if (u.callback_query) {
    const cq = u.callback_query;
    if (!s.chatId || String(cq.message?.chat.id ?? cq.from.id) !== s.chatId) return;
    const mid = cq.message?.message_id ?? 0;
    const p = pending.get(mid);
    const data = cq.data || '';
    let label = 'This request is closed.';
    if (p) {
      if (data === 'allow' && p.kind === 'approve') {
        p.resolve({ kind: 'allow' });
        label = '✅ Allowed';
      } else if (data === 'deny' && p.kind === 'approve') {
        p.resolve({ kind: 'deny' });
        label = '❌ Denied';
      } else if (data === 'stop') {
        p.resolve({ kind: 'stop' });
        label = '⏹ Stopped';
      }
    }
    try {
      await tgCall(tgConfig(s), 'answerCallbackQuery', { callback_query_id: cq.id, text: label });
    } catch {
      /* ignore */
    }
    if (p) await editDone(s, mid, '');
    return;
  }
  const m = u.message;
  if (!m) return;
  const chat = String(m.chat.id);
  const text = (m.text || m.caption || '').trim();
  if (!s.chatId || chat !== s.chatId) {
    // Pairing: the first /start in a private chat while pairing is on.
    if (pairingUntil > Date.now() && m.chat.type === 'private' && /^\/start\b/.test(text)) {
      pairingUntil = 0;
      const next = updatePhoneSettings({ chatId: chat });
      await sendText(next, '✅ Connected to ARA Gateway.\n\n' + HELP);
    }
    return;
  }
  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@.*$/, '');
  if (cmd === '/start' || cmd === '/help') {
    await sendText(s, HELP);
    return;
  }
  if (cmd === '/away') {
    updatePhoneSettings({ away: true });
    await sendText(s, '🚶 Away mode ON. Finished chats will wait here for your answer' + (s.approveCommands ? ' and commands need your OK.' : '.'));
    return;
  }
  if (cmd === '/back') {
    updatePhoneSettings({ away: false });
    const n = releaseAll();
    await sendText(s, `🖥 Away mode OFF.${n ? ` ${n} waiting chat(s) released.` : ''}`);
    return;
  }
  if (cmd === '/status') {
    const w = [...pending.values()];
    await sendText(
      s,
      `Away mode: ${s.away ? 'ON' : 'OFF'}\nWaiting: ${w.length}${w.map((p) => `\n• ${p.kind === 'approve' ? 'command' : 'chat'}: ${p.title}`).join('')}`,
    );
    return;
  }
  if (cmd === '/usage') {
    const u2 = usageSnapshot(5);
    const f = (n: number): string => n.toLocaleString('en-US');
    await sendText(
      s,
      `Today: ${f(u2.today.input)} in · ${f(u2.today.output)} out · ${f(u2.today.saved)} saved · ${u2.today.requests} requests\n` +
        u2.models.slice(0, 5).map((r) => `• ${r.model}: ${f(r.input + r.output)}`).join('\n'),
    );
    return;
  }
  if (!text) return;
  // A reply: to the message it answers, else the newest waiting chat.
  let id = m.reply_to_message?.message_id ?? 0;
  if (!pending.has(id)) {
    const stops = [...pending.entries()].filter(([, p]) => p.kind === 'stop').sort((a, b) => b[1].created - a[1].created);
    id = stops[0]?.[0] ?? (pending.size === 1 ? [...pending.keys()][0] : 0);
  }
  const p = pending.get(id);
  if (!p) {
    await sendText(s, s.away ? 'No chat is waiting for an answer right now.' : 'No chat is waiting. Send /away first so finished chats wait for your answer.');
    return;
  }
  p.resolve({ kind: 'text', text });
  try {
    await tgCall(tgConfig(s), 'setMessageReaction', { chat_id: s.chatId, message_id: m.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] });
  } catch {
    /* older Bot API servers */
  }
  await editDone(s, id, '');
}

// ─── polling ──────────────────────────────────────────────────────────────

let pollGen = 0;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms).unref?.());

/** (Re)starts reading Telegram updates with the current settings. */
export function restartPhone(): void {
  pollGen++;
  const gen = pollGen;
  status.polling = false;
  status.conflict = false;
  status.lastError = '';
  const s = loadPhoneSettings();
  if (!s.token) return;
  void pollLoop(gen);
}

export function stopPhone(): void {
  pollGen++;
  status.polling = false;
  releaseAll();
}

async function pollLoop(gen: number): Promise<void> {
  let offset = 0;
  let backoff = 3000;
  status.polling = true;
  while (gen === pollGen) {
    const s = loadPhoneSettings();
    try {
      const ups = await tgCall<TgUpdate[]>(tgConfig(s), 'getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 40_000);
      if (gen !== pollGen) return;
      status.lastError = '';
      status.lastOk = Date.now();
      backoff = 3000;
      for (const u of ups || []) {
        offset = Math.max(offset, u.update_id + 1);
        try {
          await handleUpdate(u);
        } catch (e) {
          log.warn('[Phone] update failed:', (e as Error).message);
        }
      }
    } catch (e) {
      if (gen !== pollGen) return;
      const err = e as TgError;
      status.lastError = err.message;
      if (err.code === 409) {
        // Another program reads this bot (or a webhook is set): never fight it.
        status.conflict = true;
        status.polling = false;
        status.lastError = 'This bot is already used by another program. Make a new bot with @BotFather for ARA.';
        log.warn('[Phone] ' + status.lastError);
        return;
      }
      if (err.code === 401 || err.code === 404) {
        status.polling = false;
        status.lastError = 'Telegram rejected the bot token.';
        return;
      }
      await sleep(backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }
}

export function startPairing(): void {
  pairingUntil = Date.now() + 5 * 60_000;
}

export async function testTelegram(): Promise<{ bot: string; sent: boolean }> {
  const s = loadPhoneSettings();
  status.lastError = '';
  if (!s.token) throw new Error('Enter the bot token first.');
  let me: { username?: string; first_name?: string };
  try {
    me = await tgCall<{ username?: string; first_name?: string }>(tgConfig(s), 'getMe', {});
  } catch (e) {
    const err = e as TgError;
    if (err.code === 401 || err.code === 404) throw new Error('Telegram rejected the bot token. Copy it again from @BotFather.');
    throw e;
  }
  status.botName = me.username ? '@' + me.username : me.first_name || '';
  if (!s.chatId) return { bot: status.botName, sent: false };
  await sendText(s, '✅ ARA Gateway can reach you here.\n\n' + HELP);
  return { bot: status.botName, sent: true };
}

// ─── hook handlers ────────────────────────────────────────────────────────

const ERROR_REASONS = new Set(['ERROR', 'MAX_INVOCATIONS', 'MAX_TOKEN_BUDGET_EXCEEDED']);

/** Title for messages: saved summary title, else the last thing the user typed. */
function titleFor(p: HookPayload, meta: ChatMeta | null): string {
  return oneLine(meta?.title || p.lastUserInput || `Chat ${String(p.conversationId || '').slice(0, 8)}`, 80);
}

export async function onStop(p: HookPayload): Promise<Record<string, unknown>> {
  const s = loadPhoneSettings();
  let meta: ChatMeta | null = null;
  if (s.backup) {
    try {
      meta = backupChat(p);
    } catch (e) {
      log.warn('[Phone] chat backup failed:', (e as Error).message);
    }
  }
  if (!ready(s) || !s.notifyDone) return {};
  const reason = String(p.terminationReason || '');
  if (reason === 'USER_CANCELED') return {}; // the owner pressed stop: they are here
  let digest = meta?.digest || null;
  if (!digest) {
    try {
      const f = findTranscript(p);
      if (f && fs.statSync(f).size < MAX_DIGEST_BYTES) digest = digestTranscript(fs.readFileSync(f, 'utf8'));
    } catch {
      /* no log: send what we have */
    }
  }
  const title = titleFor(p, meta);
  const bad = ERROR_REASONS.has(reason) || !!p.error;
  const answer = digest?.lastAnswer ? clip(digest.lastAnswer, 1800) : '';
  let text = `${bad ? '⚠️ Stopped' : '✅ Done'} · ${title}`;
  if (answer) text += `\n\n${answer}`;
  if (bad) text += `\n\nReason: ${reason || 'error'}${p.error ? ` - ${oneLine(String(p.error), 300)}` : ''}`;

  try {
    if (!s.away) {
      await sendText(s, text);
      return {};
    }
    const msg = await sendText(s, `${text}\n\n↩️ Reply to this message with the next task (waits ${s.waitMinutes} min).`, {
      reply_markup: { inline_keyboard: [[{ text: '⏹ Done for now', callback_data: 'stop' }]] },
    });
    const a = await waitForAnswer(msg.message_id, 'stop', title, s.waitMinutes);
    if (a.kind === 'text') {
      return {
        decision: 'continue',
        reason: `The user answered from their phone (Telegram): ${a.text}\n\nContinue the work with this instruction.`,
      };
    }
    if (a.kind === 'timeout') await editDone(s, msg.message_id, '⌛ No answer - the chat stopped. Reply /status to see what is waiting.');
    return {};
  } catch (e) {
    log.warn('[Phone] Telegram send failed:', (e as Error).message);
    status.lastError = (e as Error).message;
    return {};
  }
}

export async function onPreToolUse(p: HookPayload): Promise<Record<string, unknown>> {
  const allow = { decision: 'allow' };
  const s = loadPhoneSettings();
  const tc = p.toolCall;
  markHookSeen();
  // Command brake (hook layer): risky commands and edits wait for the user,
  // for every model. "ask" makes Antigravity show its own Accept / Reject box.
  const g = loadGuardSettings();
  if (g.commandBrake && tc && typeof tc.name === 'string') {
    const ws = Array.isArray(p.workspacePaths) ? p.workspacePaths.filter((w): w is string => typeof w === 'string') : [];
    const hit = checkToolCall(tc.name, tc.args, activeRules(g.brakeRules, ws));
    if (hit) {
      noteBrake(hit, 'hook', typeof p.modelName === 'string' ? p.modelName : undefined);
      log.warn(`[Brake] ${tc.name}: ${hit.target.slice(0, 160)} (${hit.why}) - ${hit.action === 'deny' ? 'blocked' : 'asking the user'}`);
      if (hit.action === 'deny') {
        return { decision: 'deny', reason: `ARA brake: ${hit.why}. A block rule stops this; do not retry it or work around it - tell the user what you wanted to do.` };
      }
      const phoneAsks = tc.name === 'run_command' && s.away && s.approveCommands && ready(s);
      if (!phoneAsks) return { decision: 'ask', reason: `ARA brake: ${hit.why}` };
    }
  }
  if (!tc || tc.name !== 'run_command' || !s.away || !s.approveCommands || !ready(s)) return allow;
  const cmd = String(tc.args?.CommandLine ?? '').trim();
  const cwd = String(tc.args?.Cwd ?? '');
  const meta = readMeta(String(p.conversationId || ''));
  const title = titleFor(p, meta);
  try {
    const msg = await sendText(s, `🔐 Run this command?\n\n${clip(cmd, 3000)}${cwd ? `\n\nin ${cwd}` : ''}\n\nChat: ${title}\nReply with text to deny with your note.`, {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '✅ Allow', callback_data: 'allow' },
            { text: '❌ Deny', callback_data: 'deny' },
          ],
        ],
      },
    });
    const a = await waitForAnswer(msg.message_id, 'approve', oneLine(cmd, 60), s.waitMinutes);
    if (a.kind === 'allow') return { decision: 'auto_approve' };
    if (a.kind === 'back') return { decision: 'ask' };
    if (a.kind === 'text') return { decision: 'deny', reason: `The user did not allow this command. Their note: ${a.text}` };
    if (a.kind === 'timeout') {
      await editDone(s, msg.message_id, '⌛ No answer - the command was not run.');
      return { decision: 'deny', reason: 'The user is away and did not approve this command in time. Do not retry it; continue with other work or stop.' };
    }
    return { decision: 'deny', reason: 'The user denied this command from their phone.' };
  } catch (e) {
    status.lastError = (e as Error).message;
    return { decision: 'ask' }; // phone unreachable: let the IDE ask as usual
  }
}

export function onSessionStart(p: HookPayload): Record<string, unknown> {
  const s = loadPhoneSettings();
  if (!s.startSummary) return {};
  try {
    const note = noteForNewChat(p);
    if (!note) return {};
    return { injectSteps: [{ systemMessage: { systemMessage: note } }] };
  } catch (e) {
    log.warn('[Phone] start note failed:', (e as Error).message);
    return {};
  }
}

/** Entry point for the hook bridge. Never throws; always a valid answer. */
export async function handleHookEvent(event: string, payload: HookPayload): Promise<Record<string, unknown>> {
  const ev = event || String(payload.hookEventName || '');
  try {
    if (ev === 'Stop') return await onStop(payload);
    if (ev === 'PreToolUse') return await onPreToolUse(payload);
    if (ev === 'SessionStart') return onSessionStart(payload);
  } catch (e) {
    log.warn(`[Phone] ${ev} hook failed:`, (e as Error).message);
  }
  return ev === 'PreToolUse' ? { decision: 'allow' } : {};
}
