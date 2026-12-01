import type * as http from 'http';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function hostnameOf(value: string): string {
  const v = value.trim().toLowerCase();
  if (v.startsWith('[')) {
    const end = v.indexOf(']');
    return end > 0 ? v.slice(0, end + 1) : v;
  }
  return v.split(':')[0];
}

/**
 * The gateway only ever serves this machine. Reject requests whose Host is
 * not a loopback name (DNS-rebinding) and browser requests coming from a
 * non-local web origin (cross-site POSTs to the dashboard API).
 */
export function isLocalRequest(req: http.IncomingMessage): boolean {
  const host = req.headers.host;
  if (host && !LOCAL_HOSTS.has(hostnameOf(host))) return false;

  const origin = req.headers.origin;
  if (origin && origin !== 'null') {
    try {
      const u = new URL(origin);
      if (!LOCAL_HOSTS.has(u.hostname.toLowerCase()) && !LOCAL_HOSTS.has(`[${u.hostname.toLowerCase()}]`)) return false;
    } catch {
      return false;
    }
  } else if (origin === 'null') {
    // sandboxed iframes / file:// pages
    return false;
  }
  return true;
}
