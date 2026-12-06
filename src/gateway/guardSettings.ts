/**
 * Settings for the v3.7 guards and routes, kept in guards.json in the data
 * folder (next to router_settings.json, which older builds still read).
 *
 *  - commandBrake  : ask before risky commands and edits (commandGuard.ts)
 *  - brakeRules    : your own brake rules, one per line
 *  - languageGuard : retry when a model answers in the wrong language
 *  - promptCache   : cache hints so providers re-use the long, fixed part
 *  - slimPrompt    : shorter skill / plugin / sub-agent lists for custom models
 *  - routes        : send each kind of request to its own model
 *  - budget        : daily token limit, phone alert, then free models
 *
 * Every field has a safe default, a broken file falls back to the defaults,
 * and the file is re-read at most once a second.
 */

import * as fs from 'fs';
import * as path from 'path';
import { dataFile } from '../platform/paths';

export interface TaskRoutes {
  /** Short side requests with no tools (titles, summaries, commit messages). */
  background: string;
  /** "think hard" / "ultrathink" in the newest message. */
  think: string;
  /** Requests bigger than longContextTokens. */
  longContext: string;
  longContextTokens: number;
  /** Sub-agent conversations. */
  subagent: string;
  /** Requests that carry an image. */
  image: string;
}

export interface BudgetSettings {
  /** Tokens (input + output) allowed per day, all models together. 0 = no limit. */
  dailyTokens: number;
  /** Per-model daily limits, by display name. */
  perModel: Record<string, number>;
  /** Warn at this share of the limit (0.5 - 0.99). */
  alertAt: number;
  /** Send the warning to Telegram (needs the phone bridge set up). */
  telegram: boolean;
  /** Model to use once a limit is reached. Empty = any model with "free" in its name. */
  fallback: string;
  /** No free model left: refuse with 429 instead of letting the request through. */
  hardStop: boolean;
}

export interface GuardSettings {
  commandBrake: boolean;
  brakeRules: string;
  languageGuard: boolean;
  promptCache: boolean;
  slimPrompt: boolean;
  routes: TaskRoutes;
  budget: BudgetSettings;
}

export const ROUTE_DEFAULTS: TaskRoutes = {
  background: '',
  think: '',
  longContext: '',
  longContextTokens: 60_000,
  subagent: '',
  image: '',
};

export const BUDGET_DEFAULTS: BudgetSettings = {
  dailyTokens: 0,
  perModel: {},
  alertAt: 0.8,
  telegram: true,
  fallback: '',
  hardStop: false,
};

export const GUARD_DEFAULTS: GuardSettings = {
  commandBrake: true,
  brakeRules: '',
  languageGuard: true,
  promptCache: true,
  slimPrompt: true,
  routes: { ...ROUTE_DEFAULTS },
  budget: { ...BUDGET_DEFAULTS, perModel: {} },
};

let fileOverride: string | null = null;
let cache: { at: number; value: GuardSettings } | null = null;

function file(): string {
  return fileOverride || dataFile('guards.json');
}

/** Test hook: another file (null = default); forgets the cache. */
export function setGuardSettingsFile(p: string | null): void {
  fileOverride = p;
  cache = null;
}

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function int(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function cleanRoutes(raw: unknown): TaskRoutes {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    background: str(r.background),
    think: str(r.think),
    longContext: str(r.longContext),
    longContextTokens: int(r.longContextTokens, ROUTE_DEFAULTS.longContextTokens, 4_000, 2_000_000),
    subagent: str(r.subagent),
    image: str(r.image),
  };
}

function cleanBudget(raw: unknown): BudgetSettings {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const perModel: Record<string, number> = {};
  if (b.perModel && typeof b.perModel === 'object' && !Array.isArray(b.perModel)) {
    for (const [k, v] of Object.entries(b.perModel as Record<string, unknown>).slice(0, 100)) {
      const n = int(v, 0, 0, 1e12);
      if (k.trim() && n > 0) perModel[k.trim().slice(0, 200)] = n;
    }
  }
  const alert = typeof b.alertAt === 'number' && Number.isFinite(b.alertAt) ? b.alertAt : BUDGET_DEFAULTS.alertAt;
  return {
    dailyTokens: int(b.dailyTokens, 0, 0, 1e12),
    perModel,
    alertAt: Math.min(0.99, Math.max(0.5, alert)),
    telegram: b.telegram !== false,
    fallback: str(b.fallback),
    hardStop: b.hardStop === true,
  };
}

/** Normalizes anything (a file, a dashboard POST) into valid settings. */
export function cleanGuardSettings(raw: unknown): GuardSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    commandBrake: r.commandBrake !== false,
    brakeRules: typeof r.brakeRules === 'string' ? r.brakeRules.slice(0, 20_000) : '',
    languageGuard: r.languageGuard !== false,
    promptCache: r.promptCache !== false,
    slimPrompt: r.slimPrompt !== false,
    routes: cleanRoutes(r.routes),
    budget: cleanBudget(r.budget),
  };
}

export function loadGuardSettings(): GuardSettings {
  const now = Date.now();
  if (cache && now - cache.at < 1000) return cache.value;
  let value: GuardSettings;
  try {
    value = cleanGuardSettings(JSON.parse(fs.readFileSync(file(), 'utf8').replace(/^\uFEFF/, '')));
  } catch {
    value = cleanGuardSettings({});
  }
  cache = { at: now, value };
  return value;
}

/**
 * Merges a partial update (top-level fields, and routes / budget field by
 * field) into the saved settings and writes them. Returns the new settings.
 */
export function updateGuardSettings(patch: Record<string, unknown>): GuardSettings {
  const cur = loadGuardSettings();
  const merged: Record<string, unknown> = { ...cur };
  for (const k of ['commandBrake', 'languageGuard', 'promptCache', 'slimPrompt'] as const) {
    if (typeof patch[k] === 'boolean') merged[k] = patch[k];
  }
  if (typeof patch.brakeRules === 'string') merged.brakeRules = patch.brakeRules;
  if (patch.routes && typeof patch.routes === 'object') merged.routes = { ...cur.routes, ...(patch.routes as object) };
  if (patch.budget && typeof patch.budget === 'object') {
    const pb = patch.budget as Record<string, unknown>;
    merged.budget = { ...cur.budget, ...pb, perModel: pb.perModel !== undefined ? pb.perModel : cur.budget.perModel };
  }
  const next = cleanGuardSettings(merged);
  const f = file();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, f);
  cache = { at: Date.now(), value: next };
  return next;
}
