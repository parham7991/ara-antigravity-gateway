import { describe, it, expect } from 'vitest';
import { detectLoop, guardLoops } from '../src/gateway/loopGuard';

const call = (name: string, args: unknown) => ({ role: 'model', parts: [{ functionCall: { name, args } }] });
const result = (name: string, output: string) => ({ role: 'user', parts: [{ functionResponse: { name, response: { output } } }] });

// Real loop from a chat on 2026-12-06: the model polled a background task every ~5 s.
const status = (t: string) =>
  `Created At: 2026-12-06T11:25:${t}+03:30\nCompleted At: 2026-12-06T11:25:${t}+03:30\nTask: 0f3a9c21-7b4e-4d2a-9e61-5c8b2d7a4e10/task-1533\nStatus: RUNNING\nLog: file:///C:/Users/me/.gemini/antigravity/brain/0f3a9c21/.system_generated/tasks/task-1533.log\n`;
const poll = { Action: 'status', TaskId: '0f3a9c21-7b4e-4d2a-9e61-5c8b2d7a4e10/task-1533' };

function chat(steps: [string, unknown, string][]) {
  const contents: unknown[] = [{ role: 'user', parts: [{ text: 'restart agent-teams and test the brain' }] }];
  for (const [n, a, out] of steps) contents.push(call(n, a), result(n, out));
  return {
    systemInstruction: { parts: [{ text: 'You are Antigravity.' }] },
    contents,
    tools: [{ functionDeclarations: [{ name: 'run_command' }, { name: 'manage_task' }, { name: 'read_file' }] }],
  };
}

describe('loop guard', () => {
  it('catches status polling even though the timestamps change', () => {
    const b = chat([
      ['run_command', { CommandLine: 'curl brain' }, 'Tool is running as a background task'],
      ['manage_task', poll, status('10')],
      ['manage_task', poll, status('17')],
      ['manage_task', poll, status('23')],
    ]);
    const l = detectLoop(b);
    expect(l).toEqual({ name: 'manage_task', count: 3, polling: true });
    const g = guardLoops(b);
    expect(g.paused).toBe(true);
    const last = g.body.contents[g.body.contents.length - 1] as { parts: { functionResponse: { response: { output: string } } }[] };
    const out = last.parts[0].functionResponse.response.output;
    expect(out).toContain('Status: RUNNING'); // the real result stays
    expect(out).toContain('[ARA loop guard]');
    expect(out).toContain('manage_task is paused for this turn');
    // the polled tool is hidden for this turn only
    expect(g.body.tools[0].functionDeclarations.map((f) => f.name)).toEqual(['run_command', 'read_file']);
    // caller body untouched
    expect(b.tools[0].functionDeclarations.length).toBe(3);
    expect(JSON.stringify(b)).not.toContain('ARA loop guard');
  });

  it('catches the same failing command repeated', () => {
    const fail = 'Command exited with code 1.\nPermission denied (publickey,password).';
    const b = chat([
      ['run_command', { CommandLine: 'ssh agent@10.0.0.5 kubectl get pods' }, fail],
      ['run_command', { CommandLine: 'ssh agent@10.0.0.5 kubectl get pods' }, fail],
      ['run_command', { CommandLine: 'ssh agent@10.0.0.5 kubectl get pods' }, fail],
    ]);
    const l = detectLoop(b)!;
    expect(l.polling).toBe(false);
    const g = guardLoops(b);
    expect(g.paused).toBe(false); // never hides run_command
    expect(g.body.tools).toBe(b.tools);
    expect(JSON.stringify(g.body.contents[g.body.contents.length - 1])).toContain('change approach');
  });

  it('leaves normal work alone', () => {
    // different files
    expect(detectLoop(chat([
      ['read_file', { Path: 'a.ts' }, 'A'],
      ['read_file', { Path: 'b.ts' }, 'B'],
      ['read_file', { Path: 'c.ts' }, 'C'],
    ]))).toBeNull();
    // same call but the result changed (progress)
    expect(detectLoop(chat([
      ['manage_task', poll, 'Status: RUNNING 10%'],
      ['manage_task', poll, 'Status: RUNNING 40%'],
      ['manage_task', poll, 'Status: DONE'],
    ]))).toBeNull();
    // only twice
    expect(detectLoop(chat([
      ['run_command', { CommandLine: 'ls' }, 'x'],
      ['manage_task', poll, status('10')],
      ['manage_task', poll, status('17')],
    ]))).toBeNull();
    // the loop is old: the newest step is different
    expect(detectLoop(chat([
      ['manage_task', poll, status('10')],
      ['manage_task', poll, status('17')],
      ['manage_task', poll, status('23')],
      ['read_file', { Path: 'task-1533.log' }, 'done'],
    ]))).toBeNull();
    const b = chat([['read_file', { Path: 'a' }, 'A']]);
    expect(guardLoops(b).body).toBe(b);
  });
});
