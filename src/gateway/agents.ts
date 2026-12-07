import * as http from 'http';
import * as https from 'https';

/**
 * Shared keep-alive agents for upstream calls.
 *
 * An agent turn in Antigravity is a chain of requests to the same provider.
 * Reusing the TCP/TLS connection saves a full handshake (often 300-800 ms on
 * long-distance links) on every turn after the first.
 */
const options = {
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 32,
  maxFreeSockets: 8,
  // Idle pooled sockets are closed after this; most providers drop idle
  // connections somewhere between 30 s and a few minutes.
  timeout: 25_000,
  scheduling: 'lifo' as const,
};

export const httpAgent = new http.Agent(options);
export const httpsAgent = new https.Agent(options);

export function agentFor(url: URL | string): http.Agent {
  const protocol = typeof url === 'string' ? new URL(url).protocol : url.protocol;
  return protocol === 'https:' ? httpsAgent : httpAgent;
}

/** Retry delays for transient upstream failures (5xx, resets): quick first, then back off. */
export function quickRetryDelay(retryCount: number): number {
  return [300, 800, 1500, 3000][retryCount] ?? 3000;
}

export function destroyAgents(): void {
  httpAgent.destroy();
  httpsAgent.destroy();
}

/** Parse delta-seconds or an HTTP-date. Invalid values never trigger a wait. */
export function parseRetryAfter(headers: Record<string, string | string[] | undefined>, now = Date.now()): number {
  const value = headers['retry-after'];
  const raw = (Array.isArray(value) ? value[0] : value)?.trim();
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Math.min(Number(raw) * 1000, Number.MAX_SAFE_INTEGER);
  // HTTP-date forms begin with a weekday; do not accept a partial number like 5junk.
  if (!/^[a-z]/i.test(raw)) return 0;
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - now) : 0;
}

/**
 * Longest upstream Retry-After the proxy will sit through inline. Anything
 * longer (OmniRoute/Kilo answer 429 with "retry after 300 s") would freeze the
 * agent step for minutes, so the request moves on instead.
 */
export const MAX_INLINE_RETRY_AFTER_MS = 8_000;

export interface RetryPlan {
  /** Retry the same model after `delay` ms. */
  retrySame: boolean;
  delay: number;
  /** Human-readable reason, for the log. */
  why: string;
}

/**
 * Decides what to do with a retryable upstream failure (429 / 5xx).
 *
 * - 429 with another model in the chain: switch now - the same model is
 *   rate limited, waiting only adds latency.
 * - Retry-After longer than MAX_INLINE_RETRY_AFTER_MS: never wait inline;
 *   switch if possible, otherwise fail fast so the IDE shows the error.
 * - Otherwise: short same-model retry (Retry-After if given, else a quick delay).
 */
export function planRetry(opts: {
  status: number;
  retryAfterMs: number;
  retryCount: number;
  hasFallbacks: boolean;
}): RetryPlan {
  const { status, retryAfterMs, retryCount, hasFallbacks } = opts;
  if (status === 429 && hasFallbacks) {
    return { retrySame: false, delay: 0, why: 'rate limited - switching to the next model now' };
  }
  if (retryAfterMs > MAX_INLINE_RETRY_AFTER_MS) {
    const secs = Math.round(retryAfterMs / 1000);
    return {
      retrySame: false,
      delay: 0,
      why: hasFallbacks
        ? `upstream asked to wait ${secs}s - switching to the next model instead`
        : `upstream asked to wait ${secs}s - not waiting (pick another model or try again later)`,
    };
  }
  if (retryAfterMs > 0) return { retrySame: true, delay: retryAfterMs, why: 'Retry-After' };
  const delay = status === 429 ? Math.min(1000 * 2 ** retryCount, MAX_INLINE_RETRY_AFTER_MS) : quickRetryDelay(retryCount);
  return { retrySame: true, delay, why: 'transient error' };
}
