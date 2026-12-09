'use strict';
// Fully synthetic, generated deterministically; never reads user prompts or uses the network.
const crypto = require('node:crypto');
function fixture() {
  const skills = Array.from({ length: 32 }, (_, i) =>
    `- fixture-${i} (/fictional/skills/fixture-${i}/SKILL.md): This skill handles fictional task ${i}. ` +
    'Use this example when a fictional request has the matching context. '.repeat(8) + '\n');
  return '<identity>\nSynthetic benchmark only.\n</identity>\n<skills>\nAvailable skills:\n' + skills.join('') +
    '</skills>\n<user_rules>\nFictional rule: request approval before action.\n</user_rules>\n';
}
function run(slimPromptText) {
  const before = fixture(); const result = slimPromptText(before); const after = result.text;
  return {
    dataset: 'generated-fictional-skills-v1', inputSha256: crypto.createHash('sha256').update(before, 'utf8').digest('hex'),
    blocks: result.blocks, beforeUtf16CodeUnits: before.length, afterUtf16CodeUnits: after.length,
    beforeUtf8Bytes: Buffer.byteLength(before, 'utf8'), afterUtf8Bytes: Buffer.byteLength(after, 'utf8'),
    selectedRuleRetained: after.includes('Fictional rule: request approval before action.'),
    allFixturePathsRetained: Array.from({ length: 32 }, (_, i) => after.includes(`/fictional/skills/fixture-${i}/SKILL.md`)).every(Boolean),
    limitation: 'Synthetic selected markers only; no real user data, token count, cost, model quality, or historical benchmark reproduced.'
  };
}
module.exports = { fixture, run };
if (require.main === module) console.log(JSON.stringify(run(require('../dist/gateway/slimPrompt.js').slimPromptText), null, 2));
