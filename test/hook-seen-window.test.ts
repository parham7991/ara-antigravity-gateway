import { afterEach, describe, expect, it } from 'vitest';
import { hookSeenRecently, markHookSeen, resetHookSeen } from '../src/gateway/commandGuard';

describe('hook seen bookkeeping (not a health check)', () => {
  afterEach(() => resetHookSeen());
  it('suppresses the proxy check for less than 30 minutes after a hook event', () => {
    resetHookSeen();
    const seen = 1_000_000;
    expect(hookSeenRecently(seen)).toBe(false);
    markHookSeen(seen);
    expect(hookSeenRecently(seen)).toBe(true);
    expect(hookSeenRecently(seen + 30 * 60_000 - 1)).toBe(true);
    expect(hookSeenRecently(seen + 30 * 60_000)).toBe(false);
  });
  it('refreshes the timestamp on a later event without checking hook health', () => {
    markHookSeen(1_000_000);
    markHookSeen(1_500_000);
    expect(hookSeenRecently(1_000_000 + 30 * 60_000)).toBe(true);
    expect(hookSeenRecently(1_500_000 + 30 * 60_000)).toBe(false);
  });
});
