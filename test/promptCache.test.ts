import { describe, it, expect } from 'vitest';
import { applyCacheHints, applyAnthropicCache, cacheKeyFor } from '../src/gateway/promptCache';

describe('prompt cache hints', () => {
  it('Anthropic: system, last tool and newest message get breakpoints', () => {
    const p: Record<string, unknown> = {
      system: 'long system prompt',
      tools: [{ name: 'a' }, { name: 'b' }],
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: [{ type: 'text', text: 'hello' }] },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] },
      ],
    };
    expect(applyCacheHints(p, { family: 'anthropic', apiUrl: 'https://api.anthropic.com/v1/messages', model: 'claude-sonnet-4-6', conv: 'c' })).toBe('anthropic 3 breakpoints');
    expect(p.system).toEqual([{ type: 'text', text: 'long system prompt', cache_control: { type: 'ephemeral' } }]);
    expect((p.tools as Record<string, unknown>[])[1].cache_control).toEqual({ type: 'ephemeral' });
    expect((p.tools as Record<string, unknown>[])[0].cache_control).toBeUndefined();
    const last = (p.messages as { content: Record<string, unknown>[] }[])[2].content[0];
    expect(last.cache_control).toEqual({ type: 'ephemeral' });
  });

  it('Anthropic: leaves a payload that already has breakpoints alone', () => {
    const p = { system: [{ type: 'text', text: 's', cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: 'x' }] };
    expect(applyAnthropicCache(p)).toBe(0);
    expect(p.messages[0].content).toBe('x');
  });

  it('OpenRouter + Claude: breakpoint on the system message only', () => {
    const p = { messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }] };
    expect(applyCacheHints(p, { family: 'openai', apiUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet-4.6', conv: 'c' })).toBe('openrouter breakpoint');
    expect(p.messages[0].content).toEqual([{ type: 'text', text: 'sys', cache_control: { type: 'ephemeral' } }]);
    expect(p.messages[1].content).toBe('hi');
  });

  it('OpenRouter + other models and other providers: unchanged (they cache by themselves)', () => {
    const p = { messages: [{ role: 'system', content: 'sys' }] };
    expect(applyCacheHints(p, { family: 'openai', apiUrl: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-v4', conv: 'c' })).toBe('');
    expect(applyCacheHints(p, { family: 'openai', apiUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', conv: 'c' })).toBe('');
    expect(p.messages[0].content).toBe('sys');
  });

  it('OpenAI: a stable cache key per chat', () => {
    const p: Record<string, unknown> = { messages: [] };
    expect(applyCacheHints(p, { family: 'openai', apiUrl: 'https://api.openai.com/v1/chat/completions', model: 'gpt-5.2', conv: 'chat-1' })).toBe('openai cache key');
    expect(p.prompt_cache_key).toBe(cacheKeyFor('chat-1'));
    expect(cacheKeyFor('chat-1')).not.toBe(cacheKeyFor('chat-2'));
    expect(String(p.prompt_cache_key)).not.toContain('chat-1');
  });

  it('ignores Google and broken input', () => {
    expect(applyCacheHints({ contents: [] }, { family: 'google', apiUrl: 'https://generativelanguage.googleapis.com', model: 'gemini', conv: 'c' })).toBe('');
    expect(applyCacheHints(null, { family: 'openai', apiUrl: 'x', model: 'm', conv: 'c' })).toBe('');
  });
});
