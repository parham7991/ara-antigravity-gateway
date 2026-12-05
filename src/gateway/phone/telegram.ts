/**
 * Minimal Telegram Bot API client, Node built-ins only.
 *
 * Telegram is blocked on many networks, so every call can go through:
 *  - a proxy: socks5://host:port (v2rayN, Clash, ssh -D) or
 *    http://host:port (CONNECT), with optional user:pass;
 *  - or another API address (apiBase), e.g. a self-hosted Bot API server or
 *    a relay that forwards https://api.telegram.org.
 */

import * as http from 'http';
import * as https from 'https';
import * as net from 'net';
import * as tls from 'tls';

export interface TgConfig {
  token: string;
  apiBase?: string;
  proxy?: string;
}

export interface TgUser {
  id: number;
  first_name?: string;
  username?: string;
}
export interface TgMessage {
  message_id: number;
  chat: { id: number; type?: string; first_name?: string; username?: string };
  from?: TgUser;
  date?: number;
  text?: string;
  caption?: string;
  reply_to_message?: { message_id: number };
}
export interface TgCallback {
  id: string;
  from: TgUser;
  message?: TgMessage;
  data?: string;
}
export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallback;
}

export class TgError extends Error {
  constructor(
    message: string,
    public code = 0,
  ) {
    super(message);
  }
}

export const DEFAULT_API_BASE = 'https://api.telegram.org';

/** Opens a raw TCP tunnel to host:port through the proxy (or directly). */
export function openTunnel(proxy: string, host: string, port: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    let u: URL;
    try {
      u = new URL(proxy);
    } catch {
      reject(new TgError(`Bad proxy address: ${proxy}`));
      return;
    }
    const scheme = u.protocol.replace(':', '').toLowerCase();
    const pHost = u.hostname.replace(/^\[|\]$/g, '');
    const pPort = Number(u.port) || (scheme.startsWith('socks') ? 1080 : 8080);
    const sock = net.connect({ host: pHost, port: pPort });
    const fail = (msg: string): void => {
      sock.destroy();
      reject(new TgError(msg));
    };
    sock.setTimeout(timeoutMs, () => fail(`Proxy ${pHost}:${pPort} timed out`));
    sock.once('error', (e) => fail(`Proxy ${pHost}:${pPort}: ${e.message}`));

    if (scheme === 'http' || scheme === 'https') {
      sock.once('connect', () => {
        const auth = u.username ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64')}\r\n` : '';
        sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}\r\n`);
      });
      let buf = Buffer.alloc(0);
      const onData = (d: Buffer): void => {
        buf = Buffer.concat([buf, d]);
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        sock.removeListener('data', onData);
        const status = /^HTTP\/\d\.\d (\d{3})/.exec(buf.slice(0, end).toString('latin1'));
        if (!status || status[1] !== '200') return fail(`Proxy refused CONNECT (${status ? status[1] : 'bad reply'})`);
        sock.setTimeout(0);
        sock.removeAllListeners('error');
        resolve(sock);
      };
      sock.on('data', onData);
      return;
    }

    if (scheme === 'socks5' || scheme === 'socks5h' || scheme === 'socks') {
      const user = decodeURIComponent(u.username || '');
      const pass = decodeURIComponent(u.password || '');
      let stage = 0;
      let buf = Buffer.alloc(0);
      sock.once('connect', () => sock.write(Buffer.from(user ? [5, 2, 0, 2] : [5, 1, 0])));
      const sendConnect = (): void => {
        const h = Buffer.from(host, 'utf8');
        const req = Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([port >> 8, port & 255])]);
        stage = 2;
        sock.write(req);
      };
      const onData = (d: Buffer): void => {
        buf = Buffer.concat([buf, d]);
        if (stage === 0) {
          if (buf.length < 2) return;
          const method = buf[1];
          buf = buf.slice(2);
          if (method === 0) return sendConnect();
          if (method === 2 && user) {
            const ub = Buffer.from(user);
            const pb = Buffer.from(pass);
            stage = 1;
            sock.write(Buffer.concat([Buffer.from([1, ub.length]), ub, Buffer.from([pb.length]), pb]));
            return;
          }
          return fail('SOCKS proxy wants a login it was not given');
        }
        if (stage === 1) {
          if (buf.length < 2) return;
          if (buf[1] !== 0) return fail('SOCKS proxy rejected the user/password');
          buf = buf.slice(2);
          return sendConnect();
        }
        if (stage === 2) {
          if (buf.length < 5) return;
          if (buf[1] !== 0) return fail(`SOCKS proxy could not reach ${host} (code ${buf[1]})`);
          const atyp = buf[3];
          const need = atyp === 1 ? 10 : atyp === 4 ? 22 : 7 + buf[4];
          if (buf.length < need) return;
          sock.removeListener('data', onData);
          sock.setTimeout(0);
          sock.removeAllListeners('error');
          if (buf.length > need) sock.unshift(buf.slice(need));
          resolve(sock);
        }
      };
      sock.on('data', onData);
      return;
    }
    fail(`Unsupported proxy type "${scheme}" (use socks5:// or http://)`);
  });
}

/** One HTTPS (or HTTP) JSON POST, optionally through a proxy tunnel. */
async function postJson(urlStr: string, body: unknown, proxy: string | undefined, timeoutMs: number): Promise<{ status: number; text: string }> {
  const url = new URL(urlStr);
  const isHttps = url.protocol === 'https:';
  const port = Number(url.port) || (isHttps ? 443 : 80);
  const data = Buffer.from(JSON.stringify(body ?? {}), 'utf8');
  let socket: net.Socket | tls.TLSSocket | undefined;
  if (proxy && proxy.trim()) {
    const raw = await openTunnel(proxy.trim(), url.hostname, port, Math.min(timeoutMs, 15_000));
    socket = isHttps ? tls.connect({ socket: raw, servername: url.hostname }) : raw;
  }
  return new Promise((resolve, reject) => {
    const opts: https.RequestOptions = {
      method: 'POST',
      host: url.hostname,
      port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length },
      timeout: timeoutMs,
    };
    if (socket) {
      const s = socket;
      opts.agent = false;
      opts.createConnection = () => s;
    }
    const req = (isHttps ? https : http).request(opts, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new TgError('Telegram did not answer in time (blocked network? set a proxy)')));
    req.on('error', (e) => reject(e instanceof TgError ? e : new TgError(e.message)));
    req.end(data);
  });
}

/** Calls a Bot API method and returns its result. */
export async function tgCall<T = unknown>(cfg: TgConfig, method: string, params: Record<string, unknown> = {}, timeoutMs = 20_000): Promise<T> {
  if (!cfg.token) throw new TgError('No bot token');
  const base = (cfg.apiBase || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  const { status, text } = await postJson(`${base}/bot${cfg.token}/${method}`, params, cfg.proxy, timeoutMs);
  let j: { ok?: boolean; result?: T; description?: string; error_code?: number };
  try {
    j = JSON.parse(text);
  } catch {
    throw new TgError(`Telegram answered HTTP ${status} with no JSON (wrong API address?)`, status);
  }
  if (!j.ok) throw new TgError(j.description || `Telegram error ${status}`, j.error_code || status);
  return j.result as T;
}

/** Telegram allows 4096 characters per message. */
export function clip(text: string, max = 3900): string {
  const t = String(text || '');
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}
