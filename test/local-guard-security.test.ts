import { describe, expect, it } from 'vitest';
import type * as http from 'node:http';
import { isLocalRequest } from '../src/gateway/localGuard';

function request(host?: string, origin?: string): http.IncomingMessage {
  return { headers: { ...(host === undefined ? {} : { host }), ...(origin === undefined ? {} : { origin }) } } as http.IncomingMessage;
}

describe('local guard boundary (not local-process authentication)', () => {
  it.each(['evil.example:50999', 'localhost.evil.example:50999', '127.0.0.1.evil.example'])('rejects non-loopback Host %s', (host) => {
    expect(isLocalRequest(request(host))).toBe(false);
  });
  it.each(['https://evil.example', 'https://localhost.evil.example', 'null', 'not-an-origin'])('rejects untrusted Origin %s', (origin) => {
    expect(isLocalRequest(request('127.0.0.1:50999', origin))).toBe(false);
  });
  it('allows normal local use including requests without Origin', () => {
    expect(isLocalRequest(request('127.0.0.1:50999'))).toBe(true);
    expect(isLocalRequest(request('localhost:50999', 'http://localhost:50999'))).toBe(true);
  });
  it('rejects another local origin, including a different loopback port', () => {
    expect(isLocalRequest(request('127.0.0.1:50999', 'http://127.0.0.1:6543'))).toBe(false);
    expect(isLocalRequest(request('127.0.0.1:50999', 'http://localhost:50999'))).toBe(false);
  });
  it.each(['localhost:123:456', 'localhost:abc', 'localhost@evil.example', 'localhost/path', 'localhost:99999'])('rejects malformed host %s', (host) => {
    expect(isLocalRequest(request(host))).toBe(false);
  });
  it.each(['https://127.0.0.1:50999', 'http://127.0.0.1:50999/path', 'http://user@127.0.0.1:50999'])('rejects non-origin or wrong-scheme origin %s', (origin) => {
    expect(isLocalRequest(request('127.0.0.1:50999', origin))).toBe(false);
  });
  it('supports bracketed IPv6 same-origin', () => {
    expect(isLocalRequest(request('[::1]:50999', 'http://[::1]:50999'))).toBe(true);
  });
});
