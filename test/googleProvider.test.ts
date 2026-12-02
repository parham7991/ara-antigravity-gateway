import { describe, it, expect } from 'vitest';
import { getGoogleApiUrl, mapGoogleChunkToGemini } from '../src/gateway/translators/google';
import * as registry from '../src/gateway/registry';

describe('Google AI Studio endpoint', () => {
  const base = 'https://generativelanguage.googleapis.com/v1beta';

  it('joins the dashboard preset base and the model with a slash', () => {
    expect(getGoogleApiUrl(base, 'gemini-2.5-flash', false)).toBe(base + '/models/gemini-2.5-flash:generateContent');
    expect(getGoogleApiUrl(base + '/', 'gemini-2.5-flash', false)).toBe(base + '/models/gemini-2.5-flash:generateContent');
    expect(getGoogleApiUrl(base + '/models', 'models/gemini-2.5-flash', false)).toBe(
      base + '/models/gemini-2.5-flash:generateContent',
    );
  });

  it('asks for SSE when streaming', () => {
    expect(getGoogleApiUrl(base, 'gemini-2.5-flash', true)).toBe(
      base + '/models/gemini-2.5-flash:streamGenerateContent?alt=sse',
    );
    expect(getGoogleApiUrl(base + '/models/gemini-2.5-pro', '', true)).toBe(
      base + '/models/gemini-2.5-pro:streamGenerateContent?alt=sse',
    );
    expect(getGoogleApiUrl(base + '/models/x:streamGenerateContent?key=1', 'x', true)).toBe(
      base + '/models/x:streamGenerateContent?key=1&alt=sse',
    );
    expect(getGoogleApiUrl(base + '/models/x:streamGenerateContent?alt=sse', 'x', true)).toBe(
      base + '/models/x:streamGenerateContent?alt=sse',
    );
  });

  it('goes through getProviderUrl the same way', () => {
    expect(registry.getProviderUrl(base, 'gemini-2.5-flash', true, 'google')).toContain('/models/gemini-2.5-flash:streamGenerateContent?alt=sse');
  });
});

describe('Google AI Studio request body', () => {
  it('sends only fields generateContent accepts and leaves the original untouched', () => {
    const body = {
      contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
      systemInstruction: { parts: [{ text: 's' }] },
      tools: [{ functionDeclarations: [{ name: 'read_file' }] }],
      generationConfig: { maxOutputTokens: 10 },
      session_id: 'abc',
      labels: { a: 'b' },
      stream: true,
    };
    const out = registry.translateRequest('google', body, 'gemini-2.5-flash') as Record<string, unknown>;
    expect(Object.keys(out).sort()).toEqual(['contents', 'generationConfig', 'systemInstruction', 'tools']);
    expect(body.session_id).toBe('abc');
  });

  it('passes native function calls through unchanged', () => {
    const fc = { name: 'read_file', args: { Path: 'C:\\a.txt' }, id: 'c1' };
    const cand = mapGoogleChunkToGemini(
      { candidates: [{ content: { role: 'model', parts: [{ functionCall: fc }] }, finishReason: 'STOP' }] },
      'm',
    ) as { content: { parts: { functionCall: unknown }[] } };
    expect(cand.content.parts[0].functionCall).toEqual(fc);
  });
});
