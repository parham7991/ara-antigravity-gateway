#!/usr/bin/env node
'use strict';
// Minimal no-patch ACP initialization experiment. No prompts or sessions.
const { spawn } = require('node:child_process');

function probe(command, args = [], timeoutMs = 5000) {
  if (!command || !Array.isArray(args)) return Promise.reject(new Error('A command and argument list are required.'));
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], shell: false, windowsHide: true }); }
    catch { reject(new Error('Could not launch the selected agent.')); return; }
    let pending = ''; let finished = false;
    const timer = setTimeout(() => finish(new Error('ACP initialization timed out.')), timeoutMs);
    const finish = (error) => {
      if (finished) return; finished = true; clearTimeout(timer);
      try { child.stdin.end(); } catch { /* already closed */ }
      try { child.kill(); } catch { /* already exited */ }
      // Do not leave a direct child running if it ignores normal termination.
      // Descendants are not managed; the agent remains a trusted executable.
      const force = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) try { child.kill('SIGKILL'); } catch { /* best effort */ } }, 500);
      force.unref(); child.once('exit', () => clearTimeout(force));
      if (error) reject(error); else resolve({ protocolVersion: 1 });
    };
    child.on('error', () => finish(new Error('Could not launch the selected agent.')));
    child.stdin.on('error', () => finish(new Error('Agent input closed before initialization.')));
    child.on('exit', () => finish(new Error('Agent exited before initialization.')));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      pending += chunk;
      if (pending.length > 65536) { finish(new Error('ACP response exceeded the size limit.')); return; }
      for (;;) {
        const n = pending.indexOf('\n'); if (n < 0) break;
        const line = pending.slice(0, n); pending = pending.slice(n + 1);
        let message;
        try { message = JSON.parse(line); } catch { finish(new Error('Agent sent invalid ACP JSON.')); return; }
        if (!message || message.jsonrpc !== '2.0') { finish(new Error('Agent sent an invalid ACP message.')); return; }
        if (message.id === 1 && !message.method) {
          if (message.error || !message.result || message.result.protocolVersion !== 1) finish(new Error('Agent rejected ACP version 1 initialization.'));
          else finish();
          return;
        }
        // This probe offers no tools, filesystem methods, or permission UI.
        if (message.method && message.id !== undefined) {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not supported by initialization probe' } }) + '\n');
        }
      }
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'ara-acp-probe', version: '0.1.0' } } }) + '\n');
  });
}

module.exports = { probe };
if (require.main === module) {
  const [command, ...args] = process.argv.slice(2);
  if (!command) { console.error('Usage: node scripts/acp-initialize-probe.cjs <agent-executable> [agent arguments]'); process.exitCode = 2; }
  else probe(command, args).then(() => console.log('ACP version 1 initialize succeeded. No session or prompt was sent.'), (e) => { console.error(e.message); process.exitCode = 1; });
}
