/**
 * Prompt cache hints: let providers re-use the long, fixed start of every
 * request instead of charging (and processing) it again each turn.
 *
 * An Antigravity turn re-sends the same system prompt, the same tool list
 * and the whole history; only the end changes. Providers can cache that
 * start - cached input is 50-90% cheaper and the first token comes sooner -
 * but some only do it when asked:
 *
 *  - Anthropic: cache_control breakpoints on the system prompt, the last
 *    tool and the newest message (a rolling cache, 3 of the 4 allowed).
 *  - OpenRouter with Claude or Gemini models: the same breakpoint on the
 *    system message (OpenRouter passes it through).
 *  - OpenAI: caches automatically; prompt_cache_key keeps one chat on the
 *    same cache machine, which raises the hit rate.
 *  - DeepSeek, Groq, Gemini and most others cache by themselves when the
 *    start stays the same - which slim history and slim prompt keep true
 *    (both change the prompt in fixed steps, never per turn).
 *
 * The payload is changed in place (it is the gateway's own copy).
 */

import * as crypto from 'crypto';

type Json = Record<string, unknown>;
const EPHEMERAL = { type: 'ephemeral' };

function hasCacheControl(v: unknown): boolean {
  try {
    return JSON.stringify(v ?? null).includes('"cache_control"');
  } catch {
    return true;
  }
}

/** Marks the last content block of a message (string content becomes one text block). */
function markMessage(msg: Json | undefined): boolean {
  if (!msg) return false;
  const c = msg.content;
  if (typeof c === 'string') {
    if (!c) return false;
    msg.content = [{ type: 'text', text: c, cache_control: EPHEMERAL }];
    return true;
  }
  if (Array.isArray(c) && c.length > 0) {
    const last = c[c.length - 1] as Json;
    if (last && typeof last === 'object' && !('cache_control' in last) && last.type !== 'thinking' && last.type !== 'redacted_thinking') {
      c[c.length - 1] = { ...last, cache_control: EPHEMERAL };
      return true;
    }
  }
  return false;
}

export function applyAnthropicCache(payload: Json): number {
  if (hasCacheControl(payload)) return 0;
  let n = 0;
  if (typeof payload.system === 'string' && payload.system) {
    payload.system = [{ type: 'text', text: payload.system, cache_control: EPHEMERAL }];
    n++;
  } else if (Array.isArray(payload.system) && payload.system.length > 0) {
    const sys = payload.system as Json[];
    sys[sys.length - 1] = { ...sys[sys.length - 1], cache_control: EPHEMERAL };
    n++;
  }
  if (Array.isArray(payload.tools) && payload.tools.length > 0) {
    const tools = payload.tools as Json[];
    tools[tools.length - 1] = { ...tools[tools.length - 1], cache_control: EPHEMERAL };
    n++;
  }
  const msgs = payload.messages as Json[] | undefined;
  if (Array.isArray(msgs) && msgs.length > 0 && markMessage(msgs[msgs.length - 1])) n++;
  return n;
}

/** OpenRouter + Claude/Gemini: a breakpoint on the system message. */
export function applyOpenRouterCache(payload: Json): number {
  if (hasCacheControl(payload)) return 0;
  const msgs = payload.messages as Json[] | undefined;
  if (!Array.isArray(msgs)) return 0;
  const sys = msgs.find((m) => m && m.role === 'system');
  return sys && markMessage(sys) ? 1 : 0;
}

export function cacheKeyFor(conv: string): string {
  return 'ara-' + crypto.createHash('sha256').update(conv || 'none').digest('hex').slice(0, 24);
}

export interface CacheTarget {
  family: 'openai' | 'anthropic' | 'google' | 'unknown';
  apiUrl: string;
  model: string;
  conv: string;
}

/** Adds the right cache hints for this provider. Returns a short label for the log, or ''. */
export function applyCacheHints(payload: unknown, t: CacheTarget): string {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return '';
  const p = payload as Json;
  let host = '';
  try {
    host = new URL(t.apiUrl).hostname.toLowerCase();
  } catch {
    host = '';
  }
  if (t.family === 'anthropic') {
    const n = applyAnthropicCache(p);
    return n ? `anthropic ${n} breakpoints` : '';
  }
  if (t.family !== 'openai') return '';
  if (host.endsWith('openrouter.ai') && /anthropic|claude|gemini/i.test(t.model)) {
    return applyOpenRouterCache(p) ? 'openrouter breakpoint' : '';
  }
  if (host === 'api.openai.com' && !('prompt_cache_key' in p)) {
    p.prompt_cache_key = cacheKeyFor(t.conv);
    return 'openai cache key';
  }
  return '';
}
