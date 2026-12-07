/**
 * Daily token budget: a limit per day (all models together, and per model),
 * a warning on the phone before it runs out, then free models instead of
 * surprise bills.
 *
 * Works on the token counts the gateway already keeps (usage.ts: the
 * provider's own numbers, or an estimate when it sends none). The day
 * starts at local midnight.
 *
 *  - below alertAt (default 80%): nothing happens;
 *  - at alertAt: one warning (log, dashboard, Telegram when set up);
 *  - at 100%: requests go to the fallback model (or any model with "free"
 *    in its name). With no free model left, the request still goes through
 *    unless "hard stop" is on - then it gets a clear 429.
 * Each warning is sent once per day and scope.
 */

import { tokensToday, dayKey } from './usage';
import type { BudgetSettings } from './guardSettings';

export interface BudgetCheck {
  scope: 'all' | 'model';
  used: number;
  limit: number;
  share: number;
  over: boolean;
  warn: boolean;
}

/** The tightest limit this model is under right now (null = no limit set). */
export function checkBudget(b: BudgetSettings, model: string, now = Date.now()): BudgetCheck | null {
  const checks: BudgetCheck[] = [];
  const mk = (scope: BudgetCheck['scope'], used: number, limit: number): BudgetCheck => {
    const share = limit > 0 ? used / limit : 0;
    return { scope, used, limit, share, over: share >= 1, warn: share >= b.alertAt };
  };
  if (b.dailyTokens > 0) checks.push(mk('all', tokensToday(undefined, now), b.dailyTokens));
  const per = b.perModel[model];
  if (per && per > 0) checks.push(mk('model', tokensToday(model, now), per));
  if (checks.length === 0) return null;
  return checks.sort((x, y) => y.share - x.share)[0];
}

export interface FreeCandidate {
  name: string;
  displayName: string;
  externalModelName: string;
  provider: string;
  disabled?: boolean;
}

/** True for models that cost nothing (by name or provider). */
export function looksFree(m: FreeCandidate): boolean {
  return m.provider === 'free-router' || m.provider === 'ollama' || /(^|[^a-z])free([^a-z]|$)|:free\b/i.test(`${m.displayName} ${m.name} ${m.externalModelName}`);
}

/**
 * The model to use once the budget is spent: the configured fallback when it
 * exists and is not itself over its own limit, else the first free model.
 */
export function budgetFallback<T extends FreeCandidate>(b: BudgetSettings, models: T[], current: T, now = Date.now()): T | null {
  const usable = models.filter((m) => !m.disabled && m.name !== current.name);
  const fits = (m: T): boolean => {
    const per = b.perModel[m.displayName];
    return !per || tokensToday(m.displayName, now) < per;
  };
  if (b.fallback) {
    const want = b.fallback.toLowerCase();
    const f = usable.find((m) => [m.displayName, m.name, m.externalModelName].some((n) => n && n.toLowerCase() === want));
    if (f && fits(f)) return f;
  }
  // free models don't count against the all-models limit
  return usable.find((m) => looksFree(m) && fits(m)) || null;
}

const sent = new Set<string>();

/** One key per day, scope and level; true the first time only. */
export function firstAlert(c: BudgetCheck, model: string, now = Date.now()): boolean {
  const key = `${dayKey(now)}|${c.scope}|${c.scope === 'model' ? model : ''}|${c.over ? 'over' : 'warn'}`;
  if (sent.has(key)) return false;
  sent.add(key);
  if (sent.size > 500) sent.clear();
  return true;
}

export function resetBudgetAlerts(): void {
  sent.clear();
}

const fmt = (n: number): string => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n));

export function budgetMessage(c: BudgetCheck, model: string, fallback: string | null): string {
  const what = c.scope === 'all' ? 'all models' : model;
  const pct = Math.round(c.share * 100);
  if (!c.over) return `⚠️ ARA budget: ${what} used ${pct}% of today's limit (${fmt(c.used)} / ${fmt(c.limit)} tokens).`;
  return fallback
    ? `⛔ ARA budget: ${what} reached today's limit (${fmt(c.used)} / ${fmt(c.limit)} tokens). This request will use ${fallback}; verify its pricing.`
    : `⛔ ARA budget: ${what} reached today's limit (${fmt(c.used)} / ${fmt(c.limit)} tokens) and no eligible fallback is available.`;
}

// ─── dashboard ────────────────────────────────────────────────────────────

export interface BudgetEvent {
  ts: number;
  text: string;
}
const events: BudgetEvent[] = [];

export function noteBudget(text: string): void {
  events.unshift({ ts: Date.now(), text });
  if (events.length > 20) events.length = 20;
}

export function recentBudget(): BudgetEvent[] {
  return events.slice();
}
