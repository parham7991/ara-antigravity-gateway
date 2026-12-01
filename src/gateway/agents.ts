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
