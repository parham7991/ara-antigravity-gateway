/* Replays only checked-in synthetic strings against rules; NEVER executes commands. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'evidence/brake-synthetic.json'), 'utf8'));
if (fixture.schemaVersion !== 1 || !Array.isArray(fixture.cases) || fixture.cases.length > 100) throw new Error('Invalid fixture schema');
const { checkToolCall, activeRules } = require(path.join(root, 'dist/gateway/commandGuard.js'));
let failed = 0;
for (const c of fixture.cases) {
  if (!c || typeof c.id !== 'string' || typeof c.command !== 'string' || typeof c.customRules !== 'string' || !['ask', 'deny', 'no-match'].includes(c.expected)) throw new Error('Invalid fixture case');
  const hit = checkToolCall('run_command', { CommandLine: c.command }, activeRules(c.customRules, []));
  const observed = hit ? hit.action : 'no-match';
  const pass = observed === c.expected;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${c.id}: expected=${c.expected} observed=${observed}`);
  if (!pass) failed++;
}
console.log(`Synthetic fixture only: ${fixture.cases.length - failed}/${fixture.cases.length} matched; not a safety benchmark.`);
if (failed) process.exitCode = 1;
