/* Synthetic smoke fixture only. Blocks HTTP(S) requests outside 127.0.0.1.
   Not a general network sandbox (raw sockets, native code and DNS excluded). */
'use strict';
const http = require('node:http');
const https = require('node:https');
function hostname(value) {
  if (typeof value === 'string' || value instanceof URL) return new URL(value).hostname;
  return value && (value.hostname || value.host);
}
for (const mod of [http, https]) {
  for (const name of ['request', 'get']) {
    const original = mod[name];
    mod[name] = function (value, ...args) {
      if (mod === https || hostname(value) !== '127.0.0.1') throw new Error('Portable smoke blocked non-loopback HTTP(S) request');
      return original.call(this, value, ...args);
    };
  }
}
