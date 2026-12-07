import { describe, it, expect } from 'vitest';
import * as http from 'http';
import * as https from 'https';
import { agentFor, httpAgent, httpsAgent, MAX_INLINE_RETRY_AFTER_MS, parseRetryAfter, planRetry, quickRetryDelay } from '../src/gateway/agents';

describe('upstream agents', () => {
  it('picks the agent by protocol', () => {
    expect(agentFor('https://api.example.com/v1')).toBe(httpsAgent);
    expect(agentFor(new URL('http://127.0.0.1:11434'))).toBe(httpAgent);
    expect(httpsAgent).toBeInstanceOf(https.Agent);
    expect(httpAgent).toBeInstanceOf(http.Agent);
  });

  it('keeps connections alive', () => {
    expect((httpsAgent as unknown as { keepAlive: boolean }).keepAlive).toBe(true);
    expect((httpAgent as unknown as { keepAlive: boolean }).keepAlive).toBe(true);
  });

  it('retries fast first, then backs off, capped', () => {
    expect(quickRetryDelay(0)).toBe(300);
    expect(quickRetryDelay(1)).toBeGreaterThan(quickRetryDelay(0));
    expect(quickRetryDelay(2)).toBeGreaterThan(quickRetryDelay(1));
    expect(quickRetryDelay(50)).toBe(3000);
  });

  it('parses real Retry-After values without accepting malformed numeric prefixes', () => {
    const now = Date.UTC(2026, 0, 1);
    expect(parseRetryAfter({ 'retry-after': ' 5 ' }, now)).toBe(5000);
    expect(parseRetryAfter({ 'retry-after': new Date(now + 60_000).toUTCString() }, now)).toBe(60_000);
    expect(parseRetryAfter({ 'retry-after': '5junk' }, now)).toBe(0);
    expect(parseRetryAfter({ 'retry-after': '-5' }, now)).toBe(0);
    expect(parseRetryAfter({ 'retry-after': '9'.repeat(400) }, now)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('429 with another model available switches immediately', () => {
    const p = planRetry({ status: 429, retryAfterMs: 0, retryCount: 0, hasFallbacks: true });
    expect(p.retrySame).toBe(false);
  });

  it('never waits inline for a long Retry-After', () => {
    for (const hasFallbacks of [true, false]) {
      const p = planRetry({ status: 503, retryAfterMs: 300_000, retryCount: 0, hasFallbacks });
      expect(p.retrySame).toBe(false);
    }
    const lone = planRetry({ status: 429, retryAfterMs: 300_000, retryCount: 0, hasFallbacks: false });
    expect(lone.retrySame).toBe(false);
    expect(lone.why).toContain('300s');
  });

  it('honours a short Retry-After and backs off briefly otherwise', () => {
    expect(planRetry({ status: 429, retryAfterMs: 5000, retryCount: 0, hasFallbacks: false })).toMatchObject({ retrySame: true, delay: 5000 });
    expect(planRetry({ status: 502, retryAfterMs: 0, retryCount: 0, hasFallbacks: true })).toMatchObject({ retrySame: true, delay: 300 });
    const solo = planRetry({ status: 429, retryAfterMs: 0, retryCount: 9, hasFallbacks: false });
    expect(solo.retrySame).toBe(true);
    expect(solo.delay).toBeLessThanOrEqual(MAX_INLINE_RETRY_AFTER_MS);
  });
});
