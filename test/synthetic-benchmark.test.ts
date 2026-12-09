import { expect, it } from 'vitest';
import { slimPromptText } from '../src/gateway/slimPrompt';
// The generator uses CommonJS so it can run after a normal build without dev tools.
const { run } = require('../scripts/benchmark-synthetic.cjs') as { run: (fn: typeof slimPromptText) => { dataset: string; beforeUtf16CodeUnits: number; afterUtf16CodeUnits: number; selectedRuleRetained: boolean; allFixturePathsRetained: boolean; limitation: string } };
it('reproduces only a bounded synthetic slim-prompt measurement', () => {
  const a = run(slimPromptText), b = run(slimPromptText);
  expect(a).toEqual(b); expect(a.dataset).toContain('fictional');
  expect(a.afterUtf16CodeUnits).toBeLessThan(a.beforeUtf16CodeUnits);
  expect(a.selectedRuleRetained).toBe(true); expect(a.allFixturePathsRetained).toBe(true);
  expect(a.limitation).toContain('no real user data');
});
it('keeps the published evidence/slim-synthetic-result.json in sync with the current source', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const published = JSON.parse(require('node:fs').readFileSync(require('node:path').resolve('evidence/slim-synthetic-result.json'), 'utf8'));
  expect(published).toEqual(JSON.parse(JSON.stringify(run(slimPromptText))));
});
