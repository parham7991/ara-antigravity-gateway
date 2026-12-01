/**
 * Dashboard: provider presets, input validation and helpers for the model API.
 * The page itself lives in dashboardPage.ts. File persistence stays in server.ts.
 */

import { renderDashboardPage } from './dashboardPage';
import { appVersion } from '../platform/version';
import * as registry from './registry';

// ─── Provider presets ─────────────────────────────────────────────────────

export interface ProviderPreset {
  id: string;
  label: string;
  url: string;
  needsKey: boolean;
  keyHint: string;
}

export const PROVIDERS: ProviderPreset[] = [
  { id: 'openai', label: 'OpenAI (ChatGPT)', url: 'https://api.openai.com/v1/chat/completions', needsKey: true, keyHint: 'sk-...' },
  { id: 'anthropic', label: 'Anthropic (Claude)', url: 'https://api.anthropic.com/v1/messages', needsKey: true, keyHint: 'sk-ant-...' },
  { id: 'google', label: 'Google AI Studio (Gemini)', url: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, keyHint: 'AIza...' },
  { id: 'openrouter', label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', needsKey: true, keyHint: 'sk-or-v1-...' },
  { id: 'ollama', label: 'Ollama (Local)', url: 'http://localhost:11434/v1/chat/completions', needsKey: false, keyHint: 'no key needed' },
  { id: 'free-router', label: 'Free Router (Local Gateway)', url: 'http://127.0.0.1:8787/v1', needsKey: false, keyHint: 'no key needed' },
  { id: 'custom', label: 'Custom (OpenAI-compatible)', url: '', needsKey: true, keyHint: "provider's API key" },
];

/** Provider ids accepted from the dashboard form (schemaValidator allows more; these are the ones we preset). */
const PRESET_IDS = new Set(PROVIDERS.map((p) => p.id));

// ─── Shape helpers ────────────────────────────────────────────────────────

export interface SafeModel {
  name: string;
  displayName: string;
  description: string;
  provider: string;
  apiUrl: string;
  externalModelName: string;
  keyMasked: string;
  disabled: boolean;
}

/** Strips the API key before sending a model to the browser. */
export function sanitizeModel(m: {
  name?: string;
  displayName?: string;
  description?: string;
  provider?: string;
  apiUrl?: string;
  externalModelName?: string;
  apiKey?: string;
  disabled?: boolean;
}): SafeModel {
  return {
    name: m.name || '',
    displayName: m.displayName || m.name || '',
    description: m.description || '',
    provider: m.provider || 'custom',
    apiUrl: m.apiUrl || '',
    externalModelName: m.externalModelName || '',
    keyMasked: maskKey(m.apiKey || ''),
    disabled: !!m.disabled,
  };
}

export function maskKey(key: string): string {
  if (!key) return '';
  if (key === 'none' || key.startsWith('fallback:')) return '(none)';
  if (key.length <= 10) return '••••••';
  return key.slice(0, 6) + '…' + key.slice(-4);
}

export function slugifyModelId(id: string): string {
  return id
    .trim()
    .toLowerCase()
    .replace(/^models\//, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface NewModel {
  name: string;
  displayName: string;
  description: string;
  provider: string;
  apiKey: string;
  apiUrl: string;
  externalModelName: string;
  disabled: boolean;
}

/**
 * Validates the dashboard form payload and fills provider defaults.
 * Returns { model } on success or { error } with a user-facing message.
 */
export function normalizeModelInput(body: unknown): { model?: NewModel; error?: string } {
  if (!body || typeof body !== 'object') return { error: 'Request body must be a JSON object.' };
  const b = body as Record<string, unknown>;
  const provider = String(b.provider || '').trim();
  if (!PRESET_IDS.has(provider)) return { error: 'Pick a provider from the list.' };

  const id = String(b.id || '').trim();
  if (!id) return { error: 'Model Name / ID is required.' };

  let apiKey = String(b.apiKey || '').trim();
  const preset = PROVIDERS.find((p) => p.id === provider)!;
  if (preset.needsKey && !apiKey) return { error: 'API Key is required for ' + preset.label + '.' };
  if (!preset.needsKey) apiKey = apiKey || 'none';

  let apiUrl = String(b.apiUrl || '').trim() || preset.url;
  if (!apiUrl) return { error: 'API URL is required for Custom / Other providers.' };
  if (!/^https?:\/\//i.test(apiUrl)) return { error: 'API URL must start with http:// or https://.' };

  const slug = slugifyModelId(id);
  if (!slug) return { error: 'Model Name / ID must contain letters or numbers.' };

  const displayName = String(b.displayName || '').trim() || id;
  return {
    model: {
      name: 'models/' + slug,
      displayName,
      description: 'Added via dashboard (' + preset.label + ')',
      provider,
      apiKey,
      apiUrl,
      externalModelName: id.trim(),
      disabled: false,
    },
  };
}

// ─── Connection test ──────────────────────────────────────────────────────

/** Same URL fix-ups handleCustomModelRequest applies before dialing a provider. */
export function resolveProviderUrl(provider: string, baseUrl: string, modelName: string, isStream: boolean): string {
  if (provider === 'google' || provider === 'ollama') {
    return registry.getProviderUrl(baseUrl, modelName, isStream, provider);
  }
  return registry.withChatCompletions(baseUrl);
}

export interface TestResult {
  ok: boolean;
  status?: number;
  latencyMs: number;
  message: string;
}

/** Sends a tiny "ping" generation through the real translator for this provider. */
export async function testModelConnection(input: {
  provider: string;
  apiKey: string;
  apiUrl: string;
  externalModelName: string;
}): Promise<TestResult> {
  const provider = input.provider === 'custom' || input.provider === 'openrouter' || input.provider === 'free-router' ? 'openai' : input.provider;
  const pingBody = {
    contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: pong' }] }],
    generationConfig: { maxOutputTokens: 16 },
  };
  const payload = JSON.stringify(registry.translateRequest(provider, pingBody, input.externalModelName));
  const headers = registry.getProviderHeaders(provider, input.apiKey || 'none') as Record<string, string>;
  const urlStr = resolveProviderUrl(provider, input.apiUrl, input.externalModelName, false);

  const started = Date.now();
  try {
    const res = await fetch(urlStr, {
      method: 'POST',
      headers,
      body: payload,
      signal: AbortSignal.timeout(20_000),
    });
    const latencyMs = Date.now() - started;
    const body = await res.text();
    if (res.ok) {
      let reply = '';
      try {
        reply = extractReplyText(provider, JSON.parse(body) as Record<string, unknown>);
      } catch {
        /* keep empty reply */
      }
      return {
        ok: true,
        status: res.status,
        latencyMs,
        message: reply ? 'Connected (' + latencyMs + ' ms). Model replied: ' + reply : 'Connected (' + latencyMs + ' ms)',
      };
    }
    return { ok: false, status: res.status, latencyMs, message: 'HTTP ' + res.status + ': ' + extractError(body) };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - started, message: (err as Error).message };
  }
}

function extractReplyText(provider: string, parsed: Record<string, unknown>): string {
  if (provider === 'anthropic') {
    const content = parsed.content as { type?: string; text?: string }[] | undefined;
    const text = (content || []).find((c) => c.type === 'text')?.text;
    return (text || '').slice(0, 80);
  }
  const choices = parsed.choices as { message?: { content?: string } }[] | undefined;
  return ((choices && choices[0]?.message?.content) || '').slice(0, 80);
}

function extractError(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === 'string') return parsed.error.slice(0, 200);
    if (parsed.error?.message) return parsed.error.message.slice(0, 200);
    if (parsed.message) return parsed.message.slice(0, 200);
  } catch {
    /* not JSON */
  }
  return body.slice(0, 200) || '(empty response)';
}

// ─── Dashboard HTML ───────────────────────────────────────────────────────

export function buildDashboardHtml(): string {
  return renderDashboardPage(PROVIDERS, appVersion());
}
