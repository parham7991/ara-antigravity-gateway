/* Optional real-Node runtime smoke test. Local synthetic data only. */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const https = require('node:https');
const assert = require('node:assert/strict');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-node-smoke-'));
process.env.ARA_HOME_OVERRIDE = home;
process.env.ARA_DATA_DIR = path.join(home, 'data');
process.env.ARA_UNIFIED_KEY_FILE = path.join(home, 'unified_key.json');
process.env.HOME = home;
// The fixture uses no HTTPS provider or Google/Telegram service.
https.request = () => { throw new Error('Unexpected HTTPS request during local fixture'); };
https.get = () => { throw new Error('Unexpected HTTPS request during local fixture'); };
const originalRequest = http.request;
http.request = function (options, ...rest) {
  const host = typeof options === 'string' || options instanceof URL ? new URL(options).hostname : options.hostname || options.host;
  if (host !== '127.0.0.1') throw new Error('Unexpected non-loopback request during local fixture');
  return originalRequest.call(this, options, ...rest);
};
const serverModule = require('../../dist/gateway/server');
let upstream;
async function main() {
  upstream = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'fixture-pong' }, finish_reason: 'stop' }] })); });
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = upstream.address().port;
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  process.env.ARA_PORT = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve)); // A bind race remains; no unrelated process is stopped.
  fs.mkdirSync(process.env.ARA_DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.ARA_DATA_DIR, 'custom_models.json'), JSON.stringify({ models: [{
    name: 'models/smoke', displayName: 'smoke', description: 'synthetic', provider: 'openai',
    apiKey: 'synthetic-only', apiUrl: `http://127.0.0.1:${upstreamPort}/v1/chat/completions`,
    externalModelName: 'smoke', maxRetries: 0, timeout: 5000,
  }] }));
  const port = await serverModule.startProxy();
  const body = JSON.stringify({ model: 'custom-openai-smoke', request: { contents: [{ role: 'user', parts: [{ text: 'hello fixture' }] }] } });
  const result = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/v1internal:generateContent', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject); req.end(body);
  });
  assert.equal(result.status, 200);
  assert.match(result.text, /fixture-pong/);
  console.log(`PASS Node ${process.versions.node}: synthetic generation through loopback gateway`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => {
  await serverModule.stopProxy();
  if (upstream) await new Promise((resolve) => upstream.close(resolve));
  fs.rmSync(home, { recursive: true, force: true });
});
