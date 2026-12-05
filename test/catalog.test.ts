/**
 * Provider presets, model lists and local model-server discovery.
 */
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import * as http from 'http';
import type { AddressInfo } from 'net';
import {
  PROVIDERS,
  normalizeModelInput,
  apiBaseUrl,
  parseModelList,
  listProviderModels,
  buildDashboardHtml,
} from '../src/gateway/dashboard';

describe('provider presets', () => {
  it('OpenAI-compatible presets are saved as custom with their own URL', () => {
    const { model } = normalizeModelInput({ provider: 'groq', id: 'openai/gpt-oss-120b', apiKey: 'gsk_123' });
    expect(model?.provider).toBe('custom');
    expect(model?.apiUrl).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(model?.description).toContain('Groq');
  });

  it('LM Studio needs no key', () => {
    const { model, error } = normalizeModelInput({ provider: 'lmstudio', id: 'qwen3-8b' });
    expect(error).toBeUndefined();
    expect(model?.apiKey).toBe('none');
    expect(model?.apiUrl).toBe('http://localhost:1234/v1/chat/completions');
  });

  it('every preset has a unique id and a valid URL (custom excepted)', () => {
    const ids = PROVIDERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROVIDERS) if (p.id !== 'custom') expect(p.url).toMatch(/^https?:\/\//);
    expect(PROVIDERS[PROVIDERS.length - 1].id).toBe('custom');
  });

  it('the page has the model-list and local-discovery buttons', () => {
    const html = buildDashboardHtml();
    expect(html).toContain('id="catBtn"');
    expect(html).toContain('id="localBtn"');
    expect(html).toContain('list="catList"');
  });
});

describe('model lists', () => {
  it('apiBaseUrl strips the endpoint path', () => {
    expect(apiBaseUrl('https://api.groq.com/openai/v1/chat/completions')).toBe('https://api.groq.com/openai/v1');
    expect(apiBaseUrl('https://api.anthropic.com/v1/messages')).toBe('https://api.anthropic.com/v1');
    expect(apiBaseUrl('http://127.0.0.1:8787/v1/')).toBe('http://127.0.0.1:8787/v1');
  });

  it('parses OpenAI-style lists and marks free models', () => {
    const list = parseModelList('custom', {
      data: [
        { id: 'z-model', pricing: { prompt: '0.1', completion: '0.2' } },
        { id: 'a/model:free', context_length: 131072 },
        { id: 'priced-zero', pricing: { prompt: '0', completion: '0' } },
        { id: 'z-model' },
        { id: '' },
      ],
    });
    expect(list.map((m) => m.id)).toEqual(['a/model:free', 'priced-zero', 'z-model']);
    expect(list[0]).toEqual({ id: 'a/model:free', free: true, contextLength: 131072 });
    expect(list[1].free).toBe(true);
    expect(list[2].free).toBe(false);
  });

  it('parses Gemini lists and skips models that cannot chat', () => {
    const list = parseModelList('google', {
      models: [
        { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
        { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
      ],
    });
    expect(list).toEqual([{ id: 'gemini-3-flash', free: false, contextLength: 1048576 }]);
  });

  describe('listProviderModels against a local server', () => {
    let server: http.Server;
    let base = '';
    let lastAuth = '';
    beforeAll(async () => {
      server = http.createServer((req, res) => {
        lastAuth = String(req.headers.authorization || '');
        if (req.url === '/v1/models' && lastAuth === 'Bearer good') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ object: 'list', data: [{ id: 'm1' }, { id: 'm2:free' }] }));
          return;
        }
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'bad key' } }));
      });
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    });
    afterAll(() => server.close());

    it('returns the models for a good key', async () => {
      const r = await listProviderModels({ provider: 'custom', apiUrl: base + '/chat/completions', apiKey: 'good' });
      expect(r.ok).toBe(true);
      expect(r.models.map((m) => m.id)).toEqual(['m1', 'm2:free']);
      expect(lastAuth).toBe('Bearer good');
    });

    it('reports the provider error for a bad key', async () => {
      const r = await listProviderModels({ provider: 'custom', apiUrl: base, apiKey: 'bad' });
      expect(r.ok).toBe(false);
      expect(r.message).toBe('HTTP 401: bad key');
    });

    it('asks for a URL when there is none', async () => {
      const r = await listProviderModels({ provider: 'custom', apiUrl: '', apiKey: 'x' });
      expect(r.ok).toBe(false);
    });
  });
});
