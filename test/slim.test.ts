import { describe, it, expect } from 'vitest';
import { slimBody, SLIM_MARK, responseText } from '../src/gateway/slim';
import { usageIn, recordUsage, usageSnapshot, setUsageFile, resetUsage, chatTitle, flushUsage } from '../src/gateway/usage';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

function chat(results: number, size: number) {
  const contents: { role: string; parts: Record<string, unknown>[] }[] = [{ role: 'user', parts: [{ text: 'fix the bug' }] }];
  for (let i = 0; i < results; i++) {
    contents.push({ role: 'model', parts: [{ functionCall: { name: 'view_file', args: { AbsolutePath: `/f${i}.ts` } } }] });
    contents.push({ role: 'user', parts: [{ functionResponse: { name: 'view_file', response: { output: `file ${i}\n` + 'x'.repeat(size) } } }] });
  }
  contents.push({ role: 'user', parts: [{ text: 'now run the tests' }] });
  return { contents, systemInstruction: { parts: [{ text: 'sys' }] } };
}

describe('slim history', () => {
  it('leaves small chats alone', () => {
    const b = chat(5, 2000);
    const r = slimBody(b);
    expect(r.stats).toBeNull();
    expect(r.body).toBe(b);
  });

  it('shortens old big outputs, keeps the newest whole, never mutates the input', () => {
    const b = chat(30, 6000);
    const before = JSON.stringify(b);
    const r = slimBody(b, { keepRecent: 8, step: 4 });
    expect(JSON.stringify(b)).toBe(before);
    expect(r.stats).not.toBeNull();
    // 30 results, keep 8 -> 22 -> rounded down to step 4 -> 20 trimmed
    expect(r.stats!.trimmed).toBe(20);
    const outs = (r.body.contents as { parts: { functionResponse?: { response: unknown } }[] }[])
      .flatMap((c) => c.parts)
      .filter((p) => p.functionResponse)
      .map((p) => responseText(p.functionResponse!.response));
    expect(outs.slice(0, 20).every((o) => o.includes(SLIM_MARK) && o.startsWith('file '))).toBe(true);
    expect(outs.slice(20).every((o) => !o.includes(SLIM_MARK) && o.length > 6000)).toBe(true);
    expect(r.stats!.savedTokens).toBeGreaterThan(20000);
    // text and calls untouched
    expect(r.body.contents[0]).toBe(b.contents[0]);
    expect(r.body.contents[r.body.contents.length - 1]).toBe(b.contents[b.contents.length - 1]);
    expect(r.body.systemInstruction).toBe(b.systemInstruction);
  });

  it('is stable: running it again changes nothing more', () => {
    const b = chat(30, 6000);
    const once = slimBody(b).body;
    const twice = slimBody(once);
    expect(twice.stats).toBeNull();
  });

  it('keeps the same trimmed zone for a few turns (prompt cache friendly)', () => {
    const a = slimBody(chat(30, 6000)).stats!.trimmed;
    const b = slimBody(chat(31, 6000)).stats!.trimmed;
    const c = slimBody(chat(33, 6000)).stats!.trimmed;
    expect(a).toBe(20);
    expect(b).toBe(20);
    expect(c).toBe(24);
  });

  it('handles the wrapped {request: {...}} body', () => {
    const inner = chat(30, 6000);
    const r = slimBody({ model: 'x', request: inner });
    expect(r.stats!.trimmed).toBe(20);
    expect((r.body as { model: string }).model).toBe('x');
  });
});

describe('usage', () => {
  it('reads usage from OpenAI, Anthropic and Google shapes', () => {
    expect(usageIn({ usage: { prompt_tokens: 100, completion_tokens: 20 } })).toEqual({ input: 100, output: 20 });
    expect(usageIn({ type: 'message_start', message: { usage: { input_tokens: 50, cache_read_input_tokens: 10, output_tokens: 1 } } })).toEqual({ input: 60, output: 1, cached: 10 });
    expect(usageIn({ type: 'message_delta', usage: { output_tokens: 33 } })).toEqual({ input: 0, output: 33 });
    expect(usageIn({ usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 } })).toEqual({ input: 7, output: 3 });
    expect(usageIn({ choices: [] })).toBeNull();
  });

  it('counts per model, chat and day and saves to disk', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ara-usage-')), 'usage.json');
    setUsageFile(f);
    resetUsage();
    recordUsage({ conv: 'c1', title: 'Fix login', model: 'A', input: 1000, output: 100, saved: 500 });
    recordUsage({ conv: 'c1', title: 'ignored', model: 'A', input: 2000, output: 50, estimated: true });
    recordUsage({ conv: 'c2', title: 'Docs', model: 'B', input: 10, output: 5 });
    const s = usageSnapshot();
    expect(s.total.input).toBe(3010);
    expect(s.models[0].model).toBe('A');
    expect(s.models[0].requests).toBe(2);
    expect(s.models[0].estimated).toBe(1);
    const c1 = s.chats.find((c) => c.id === 'c1')!;
    expect(c1.title).toBe('Fix login');
    expect(c1.saved).toBe(500);
    expect(s.today.requests).toBe(3);
    flushUsage();
    setUsageFile(f); // reload from disk
    expect(usageSnapshot().total.output).toBe(155);
    setUsageFile(null);
  });

  it('makes a readable chat title', () => {
    expect(chatTitle('<USER_REQUEST>\n  Build   the login page\n</USER_REQUEST><ADDITIONAL_METADATA>cursor…</ADDITIONAL_METADATA>')).toBe('Build the login page');
    expect(chatTitle('x'.repeat(300)).length).toBe(101);
  });
});
