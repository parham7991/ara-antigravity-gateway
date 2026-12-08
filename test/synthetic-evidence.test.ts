import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { activeRules, checkToolCall } from '../src/gateway/commandGuard';

describe('synthetic reproducible brake evidence', () => {
  const fixture = JSON.parse(readFileSync('evidence/brake-synthetic.json', 'utf8')) as { schemaVersion: number; provenance: string; cases: { id: string; command: string; customRules: string; expected: string }[] };
  it('contains a small explicitly synthetic corpus with distinct identifiers', () => {
    expect(fixture.schemaVersion).toBe(1); expect(fixture.provenance).toContain('synthetic');
    expect(fixture.cases.length).toBeGreaterThan(0); expect(fixture.cases.length).toBeLessThanOrEqual(100);
    expect(new Set(fixture.cases.map(x => x.id)).size).toBe(fixture.cases.length);
  });
  it.each(fixture.cases)('matches fixture $id without running the command', ({ command, customRules, expected }) => {
    const hit = checkToolCall('run_command', { CommandLine: command }, activeRules(customRules, []));
    expect(hit?.action ?? 'no-match').toBe(expected);
  });
});
