import type * as http from 'http';

/**
 * Reject non-loopback/malformed Host and cross-origin browser requests.
 * An absent Origin remains permitted for local non-browser clients, so this
 * is not authentication against other local processes or same-origin code.
 */
export function isLocalRequest(req: http.IncomingMessage): boolean {
  const host = req.headers.host;
  let authority: URL | undefined;
  if (host !== undefined) {
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return false;
    try { authority = new URL('http://' + host); } catch { return false; }
  }
  const origin = req.headers.origin;
  if (origin !== undefined) {
    if (!authority || origin === 'null') return false;
    try {
      const u = new URL(origin);
      // Browser Origin is a serialized origin, not a URL with credentials,
      // a path, query or fragment. The gateway listens on HTTP loopback.
      if (u.protocol !== 'http:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash || u.origin !== origin.toLowerCase()) return false;
      if (u.hostname !== authority.hostname || u.port !== authority.port) return false;
    } catch { return false; }
  }
  return true;
}

/** Accept origin-form only: URL resolution must never select an incoming authority. */
export function isSafeRequestTarget(target: string | undefined): boolean {
  return typeof target === 'string' && target.startsWith('/') && !target.startsWith('//') && !/[\\#\x00-\x20\x7f]/.test(target);
}
