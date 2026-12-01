import { describe, it, expect } from 'vitest';
import * as http from 'http';
import * as https from 'https';
import { agentFor, httpAgent, httpsAgent, quickRetryDelay } from '../src/gateway/agents';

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
});
