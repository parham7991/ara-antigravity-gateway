/**
 * Token usage: how many tokens each chat and each model used, and how many
 * the gateway saved by slimming long chats.
 *
 * Real numbers come from the provider's own usage report when it sends one
 * (OpenAI "usage", Anthropic message_start / message_delta, Google
 * usageMetadata). When it does not (many free providers skip usage in
 * streams), the gateway estimates from the request and answer size and marks
 * the row as estimated.
 *
 * Kept in memory and saved to usage.json in the data folder a moment after
 * each change, so totals survive restarts.
 */

import * as fs from 'fs';
import { dataFile } from '../platform/paths';

export interface UsageRow {
  requests: number;
  input: number;
  output: number;
  /** Tokens removed by slim history before sending. */
  saved: number;
  /** Requests whose numbers are estimates. */
  estimated: number;
  /** Input tokens the provider served from its prompt cache (when it says). */
  cached?: number;
  first: number;
  last: number;
}

export interface ChatRow extends UsageRow {
  id: string;
  title: string;
  model: string;
}

interface Store {
  version: 1;
  since: number;
  models: Record<string, UsageRow>;
  chats: Record<string, ChatRow>;
  days: Record<string, UsageRow>;
  /** Per day and model (input + output), for daily budgets. Last 3 days. */
  dayModels?: Record<string, Record<string, number>>;
}

export interface UsageRecord {
  conv: string;
  title: string;
  model: string;
  input: number;
  output: number;
  saved?: number;
  estimated?: boolean;
  cached?: number;
  ts?: number;
}

const MAX_CHATS = 300;
const MAX_DAYS = 60;

let store: Store | null = null;
let saveTimer: NodeJS.Timeout | null = null;
let fileOverride: string | null = null;

const emptyRow = (ts: number): UsageRow => ({ requests: 0, input: 0, output: 0, saved: 0, estimated: 0, first: ts, last: ts });
const fresh = (): Store => ({ version: 1, since: Date.now(), models: {}, chats: {}, days: {} });

function file(): string {
  return fileOverride || dataFile('usage.json');
}

/** Test hook: use another file (null = default) and forget loaded data. */
export function setUsageFile(p: string | null): void {
  fileOverride = p;
  store = null;
}

function load(): Store {
  if (store) return store;
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8')) as Store;
    store = raw && raw.version === 1 && raw.models && raw.chats && raw.days ? raw : fresh();
  } catch {
    store = fresh();
  }
  return store;
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushUsage();
  }, 1500);
  if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

/** Write usage.json now. */
export function flushUsage(): void {
  if (!store) return;
  try {
    const tmp = `${file()}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
    fs.renameSync(tmp, file());
  } catch {
    /* read-only disk: keep counting in memory */
  }
}

function add(row: UsageRow, r: UsageRecord, ts: number): void {
  row.requests++;
  row.input += Math.max(0, Math.round(r.input || 0));
  row.output += Math.max(0, Math.round(r.output || 0));
  row.saved += Math.max(0, Math.round(r.saved || 0));
  if (r.estimated) row.estimated++;
  if (r.cached) row.cached = (row.cached || 0) + Math.max(0, Math.round(r.cached));
  row.last = ts;
}

export function dayKey(ts: number): string {
  const d = new Date(ts);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function recordUsage(r: UsageRecord): void {
  const s = load();
  const ts = r.ts || Date.now();
  const model = r.model || 'unknown';
  add((s.models[model] ||= emptyRow(ts)), r, ts);
  const day = dayKey(ts);
  add((s.days[day] ||= emptyRow(ts)), r, ts);
  const dm = (s.dayModels ||= {});
  const today = (dm[day] ||= {});
  today[model] = (today[model] || 0) + Math.max(0, Math.round(r.input || 0)) + Math.max(0, Math.round(r.output || 0));
  for (const d of Object.keys(dm).sort().slice(0, -3)) delete dm[d];
  if (r.conv) {
    const c = (s.chats[r.conv] ||= { ...emptyRow(ts), id: r.conv, title: '', model });
    add(c, r, ts);
    c.model = model;
    if (r.title && !c.title) c.title = r.title;
  }
  // keep the files small
  const chatIds = Object.keys(s.chats);
  if (chatIds.length > MAX_CHATS) {
    chatIds.sort((a, b) => s.chats[a].last - s.chats[b].last);
    for (const id of chatIds.slice(0, chatIds.length - MAX_CHATS)) delete s.chats[id];
  }
  const days = Object.keys(s.days).sort();
  for (const d of days.slice(0, Math.max(0, days.length - MAX_DAYS))) delete s.days[d];
  scheduleSave();
}

export interface UsageSnapshot {
  since: number;
  total: UsageRow;
  today: UsageRow;
  models: (UsageRow & { model: string })[];
  chats: ChatRow[];
  days: (UsageRow & { day: string })[];
}

export function usageSnapshot(chatLimit = 30): UsageSnapshot {
  const s = load();
  const now = Date.now();
  const total = emptyRow(s.since);
  const models = Object.entries(s.models).map(([model, r]) => {
    total.requests += r.requests;
    total.input += r.input;
    total.output += r.output;
    total.saved += r.saved;
    total.estimated += r.estimated;
    total.cached = (total.cached || 0) + (r.cached || 0);
    total.last = Math.max(total.last, r.last);
    return { model, ...r };
  });
  models.sort((a, b) => b.input + b.output - (a.input + a.output));
  const chats = Object.values(s.chats)
    .sort((a, b) => b.last - a.last)
    .slice(0, chatLimit);
  const days = Object.entries(s.days)
    .map(([day, r]) => ({ day, ...r }))
    .sort((a, b) => (a.day < b.day ? 1 : -1))
    .slice(0, 14);
  return { since: s.since, total, today: s.days[dayKey(now)] || emptyRow(now), models, chats, days };
}

/** Tokens (input + output) used today: all models, or one model by display name. */
export function tokensToday(model?: string, now = Date.now()): number {
  const s = load();
  const day = dayKey(now);
  if (!model) {
    const r = s.days[day];
    return r ? r.input + r.output : 0;
  }
  return (s.dayModels && s.dayModels[day] && s.dayModels[day][model]) || 0;
}

export function resetUsage(): void {
  store = fresh();
  scheduleSave();
}

// ─── reading usage out of provider responses ──────────────────────────────

export interface SeenUsage {
  input: number;
  output: number;
  /** Part of input served from the provider's prompt cache. */
  cached?: number;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Usage numbers in one provider response or stream event, any format.
 * Values are merged with max() by the caller, because streams repeat or
 * split them (Anthropic sends input first and output at the end).
 */
export function usageIn(parsed: unknown): SeenUsage | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const o = parsed as Record<string, unknown>;
  const out: SeenUsage = { input: 0, output: 0 };
  const take = (u: unknown): void => {
    if (!u || typeof u !== 'object') return;
    const x = u as Record<string, unknown>;
    out.input = Math.max(
      out.input,
      num(x.prompt_tokens),
      num(x.input_tokens) + num(x.cache_read_input_tokens) + num(x.cache_creation_input_tokens),
      num(x.promptTokenCount),
    );
    out.output = Math.max(out.output, num(x.completion_tokens), num(x.output_tokens), num(x.candidatesTokenCount));
    const details = x.prompt_tokens_details as Record<string, unknown> | undefined;
    const cached = Math.max(
      num(x.cache_read_input_tokens),
      num(x.cachedContentTokenCount),
      num(x.prompt_cache_hit_tokens),
      details && typeof details === 'object' ? num(details.cached_tokens) : 0,
    );
    if (cached) out.cached = Math.max(out.cached || 0, cached);
  };
  take(o.usage);
  take(o.usageMetadata);
  const msg = o.message as Record<string, unknown> | undefined;
  if (msg && typeof msg === 'object') take(msg.usage);
  const resp = o.response as Record<string, unknown> | undefined;
  if (resp && typeof resp === 'object') take(resp.usageMetadata);
  return out.input || out.output ? out : null;
}

/** Rough size of text in tokens (≈4 characters per token). */
export function estimateTokens(chars: number): number {
  return Math.ceil(Math.max(0, chars) / 4);
}

/** Short readable chat name from its first user message (Antigravity wraps it in tags). */
export function chatTitle(text: string): string {
  let t = String(text || '');
  const m = t.match(/<USER_REQUEST>([\s\S]*?)(<\/USER_REQUEST>|$)/);
  if (m) t = m[1];
  t = t
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?(<\/ADDITIONAL_METADATA>|$)/g, ' ')
    .replace(/<[^>]{1,60}>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > 100 ? t.slice(0, 100) + '…' : t;
}
