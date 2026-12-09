import { expect, it } from 'vitest';
import { mapGeminiToOpenAI } from '../src/gateway/translators/openai';
import { mapGeminiToAnthropic } from '../src/gateway/translators/anthropic';

it.each(['file:///synthetic-private.txt', 'https://fixture.invalid/?token=synthetic'])('rejects file references at translator boundaries without echoing %s', uri => {
  const body = { contents: [{ role: 'user', parts: [{ fileData: { mimeType: 'text/plain', fileUri: uri } }] }] };
  for (const translate of [mapGeminiToOpenAI, mapGeminiToAnthropic]) {
    expect(() => translate(body, 'synthetic-model')).toThrow('File references are not supported');
    try { translate(body, 'synthetic-model'); } catch (error) { expect(String(error)).not.toContain(uri); }
  }
});

it('rejects nested and snake-case file references, including alongside text or tool output', () => {
  for (const part of [
    { text: 'hello', fileData: null },
    { functionResponse: { response: { file_data: { file_uri: 'file:///private' } } } },
  ]) {
    const body = { contents: [{ role: 'user', parts: [part] }] };
    for (const translate of [mapGeminiToOpenAI, mapGeminiToAnthropic]) expect(() => translate(body, 'model')).toThrow('File references are not supported');
  }
});

it('rejects too-complex input and handles cycles in library use', async () => {
  const { assertNoFileReferences } = await import('../src/gateway/fileReferenceGuard');
  const a: { self?: unknown } = {}; a.self = a;
  expect(() => assertNoFileReferences(a)).not.toThrow();
  expect(() => assertNoFileReferences(Array.from({ length: 100001 }, () => ({})))).toThrow('too complex');
});
