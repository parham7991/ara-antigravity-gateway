/* Synthetic protocol fixture ONLY: never expose, deploy or use with real secrets. */
'use strict';
const http = require('node:http');
const FIXTURE_KEY = 'fixture-only-not-a-credential';
function createFixtureServer() {
  return http.createServer((req, res) => {
    // Never return request contents or headers; the fixture does no upstream I/O.
    const json = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== `Bearer ${FIXTURE_KEY}`) return json(401, { error: 'fixture authentication failed' });
    if (req.method !== 'POST') return json(404, { error: 'fixture route not found' });
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/v1beta:recordTelemetry') return json(200, {});
    const unary = pathname === '/v1beta/models/fixture-model:generateContent';
    const streaming = pathname === '/v1beta/models/fixture-model:streamGenerateContent';
    const openai = pathname === '/v1/chat/completions';
    if (!unary && !streaming && !openai) return json(404, { error: 'fixture route not found' });
    let body = ''; let tooLarge = false;
    req.on('data', (chunk) => { body += chunk; if (Buffer.byteLength(body) > 16384) { tooLarge = true; body = ''; } });
    req.on('end', () => {
      if (tooLarge) return json(413, { error: 'fixture body too large' });
      let data; try { data = JSON.parse(body || '{}'); } catch { return json(400, { error: 'invalid fixture JSON' }); }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return json(400, { error: 'invalid fixture JSON' });
      if (streaming || (openai && data.stream === true)) {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        const chunk = openai ? { choices: [{ delta: { content: 'fixture-pong' } }] } : { candidates: [{ content: { parts: [{ text: 'fixture-pong' }] } }] };
        res.write('data: ' + JSON.stringify(chunk) + '\n\n');
        res.end(openai ? 'data: [DONE]\n\n' : '');
      } else if (openai) json(200, { choices: [{ message: { role: 'assistant', content: 'fixture-pong' }, finish_reason: 'stop' }] });
      else json(200, { candidates: [{ content: { parts: [{ text: 'fixture-pong' }] } }] });
    });
  });
}
module.exports = { createFixtureServer, FIXTURE_KEY };
