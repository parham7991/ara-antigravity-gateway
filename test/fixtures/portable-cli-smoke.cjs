/* Real packaged CLI process, local provider; no real credentials or app. */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');

const cli = process.argv[2];
if (!cli || !path.isAbsolute(cli) || !fs.existsSync(cli)) throw new Error('Pass the absolute installed package bin/ara.js path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-portable-cli-'));
const data = path.join(root, 'data');
const env = { PATH: process.env.PATH || '', HOME: root, USERPROFILE: root, LOCALAPPDATA: path.join(root, 'local'), APPDATA: path.join(root, 'roaming'), TMPDIR: root, TEMP: root, TMP: root, SystemRoot: process.env.SystemRoot || '', ARA_HOME_OVERRIDE: root, ARA_DATA_DIR: data, ARA_UNIFIED_KEY_FILE: path.join(root, 'unified.json'), NODE_OPTIONS: `--require=${JSON.stringify(path.join(__dirname, 'portable-network-guard.cjs'))}` };
let child, upstream;
async function command(...args) {
  const proc = spawn(process.execPath, [cli, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; proc.stdout.on('data', c => output += c); proc.stderr.on('data', c => output += c);
  const timer = setTimeout(() => proc.kill(), 8000);
  const [code] = await once(proc, 'exit'); clearTimeout(timer);
  assert.equal(code, 0, `${args.join(' ')} failed: ${output}`);
  return output;
}
function req(port, route, body) {
  return new Promise((resolve, reject) => {
    const data = body && JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, path: route, method: data ? 'POST' : 'GET', timeout: 3000,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} }, res => {
      let text = ''; res.on('data', c => text += c); res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    r.on('error', reject); r.on('timeout', () => r.destroy(new Error('request timed out'))); r.end(data);
  });
}
async function main() {
  fs.mkdirSync(data, { recursive: true });
  upstream = http.createServer((request, response) => {
    request.resume(); request.on('end', () => { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ choices: [{ message: { content: 'fixture-pong' }, finish_reason: 'stop' }] })); });
  });
  upstream.listen(0, '127.0.0.1'); await once(upstream, 'listening');
  fs.writeFileSync(path.join(data, 'custom_models.json'), JSON.stringify({ models: [{ name: 'models/smoke', displayName: 'smoke', description: 'synthetic', provider: 'openai', apiKey: 'synthetic-only', apiUrl: `http://127.0.0.1:${upstream.address().port}/v1/chat/completions`, externalModelName: 'smoke', maxRetries: 0, timeout: 5000 }] }));
  const probe = net.createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = probe.address().port; await new Promise(resolve => probe.close(resolve)); // Bounded race; never kills unrelated listeners.
  child = spawn(process.execPath, [cli, 'start', '--port', String(port), '--no-google-fallback'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', c => output += c); child.stderr.on('data', c => output += c);
  child.on('error', e => { output += String(e); });
  let health;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error(`gateway exited early: ${output}`);
    try { health = await req(port, '/ara/health'); if (JSON.parse(health.text).service === 'ara-gateway') break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(JSON.parse(health?.text || '{}').service, 'ara-gateway', `health failed: ${output}`);
  assert.match(await command('status', '--port', String(port)), /running/);
  const response = await req(port, '/v1beta/models/smoke:generateContent', { contents: [{ role: 'user', parts: [{ text: 'hello fixture' }] }] });
  assert.equal(response.status, 200); assert.match(response.text, /fixture-pong/);
  const list = await req(port, '/v1beta/models'); assert.equal(list.status, 200); assert.match(list.text, /models\/smoke/);
  const unknown = await req(port, '/v1beta/models/unknown:generateContent', { contents: [] }); assert.equal(unknown.status, 404);
  const cloud = await req(port, '/v1internal:fetchAvailableModels', {}); assert.equal(cloud.status, 404);
  const exit = once(child, 'exit');
  assert.match(await command('stop', '--port', String(port)), /shutdown requested/i);
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
  const [code] = await exit; clearTimeout(timer); assert.equal(code, 0);
  child = null;
  console.log(`PASS packaged CLI ${process.platform}/${process.arch}, Node ${process.version}: start, health, fake generation, status, stop`);
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  if (child && child.exitCode === null) { const exit = once(child, 'exit').catch(() => {}); child.kill('SIGKILL'); await exit; }
  if (upstream) await new Promise(resolve => upstream.close(resolve));
  fs.rmSync(root, { recursive: true, force: true });
});
