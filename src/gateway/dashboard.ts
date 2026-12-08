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
  /** Provider type the model is saved with (defaults to id). Presets for OpenAI-compatible services use "custom". */
  base?: string;
}

export const PROVIDERS: ProviderPreset[] = [
  { id: 'openai', label: 'OpenAI (ChatGPT)', url: 'https://api.openai.com/v1/chat/completions', needsKey: true, keyHint: 'sk-...' },
  { id: 'anthropic', label: 'Anthropic (Claude)', url: 'https://api.anthropic.com/v1/messages', needsKey: true, keyHint: 'sk-ant-...' },
  { id: 'google', label: 'Google AI Studio (Gemini)', url: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, keyHint: 'AIza...' },
  { id: 'openrouter', label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', needsKey: true, keyHint: 'sk-or-v1-...' },
  { id: 'groq', label: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', needsKey: true, keyHint: 'gsk_...', base: 'custom' },
  { id: 'nvidia', label: 'NVIDIA NIM', url: 'https://integrate.api.nvidia.com/v1/chat/completions', needsKey: true, keyHint: 'nvapi-...', base: 'custom' },
  { id: 'cerebras', label: 'Cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', needsKey: true, keyHint: 'csk-...', base: 'custom' },
  { id: 'deepseek', label: 'DeepSeek', url: 'https://api.deepseek.com/v1/chat/completions', needsKey: true, keyHint: 'sk-...', base: 'custom' },
  { id: 'mistral', label: 'Mistral', url: 'https://api.mistral.ai/v1/chat/completions', needsKey: true, keyHint: 'API key', base: 'custom' },
  { id: 'xai', label: 'xAI (Grok)', url: 'https://api.x.ai/v1/chat/completions', needsKey: true, keyHint: 'xai-...', base: 'custom' },
  { id: 'together', label: 'Together AI', url: 'https://api.together.xyz/v1/chat/completions', needsKey: true, keyHint: 'API key', base: 'custom' },
  { id: 'fireworks', label: 'Fireworks', url: 'https://api.fireworks.ai/inference/v1/chat/completions', needsKey: true, keyHint: 'fw_...', base: 'custom' },
  { id: 'ollama', label: 'Ollama (Local)', url: 'http://localhost:11434/v1/chat/completions', needsKey: false, keyHint: 'no key needed' },
  { id: 'lmstudio', label: 'LM Studio (Local)', url: 'http://localhost:1234/v1/chat/completions', needsKey: false, keyHint: 'no key needed', base: 'custom' },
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
      provider: preset.base || provider,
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
  if (provider === 'openai' || provider === 'custom' || provider === 'openrouter' || provider === 'free-router') return registry.withChatCompletions(baseUrl);
  return baseUrl;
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
      redirect: 'manual', // Do not forward provider credentials to another URL.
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
      if (!reply.trim()) return { ok: false, status: res.status, latencyMs, message: 'HTTP ' + res.status + ': no recognizable text reply; verify the endpoint and model.' };
      return { ok: true, status: res.status, latencyMs, message: 'Connected (' + latencyMs + ' ms). Model replied: ' + reply };
    }
    return { ok: false, status: res.status, latencyMs, message: 'HTTP ' + res.status + ': ' + extractError(body) };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - started, message: (err as Error).message };
  }
}

function extractReplyText(provider: string, parsed: Record<string, unknown>): string {
  if (!parsed || typeof parsed !== 'object') return '';
  const family = registry.providerFamily(provider);
  if (family === 'anthropic') {
    const content = Array.isArray(parsed.content) ? parsed.content : [];
    const block = content.find((c: unknown) => c && typeof c === 'object' && (c as Record<string, unknown>).type === 'text' && typeof (c as Record<string, unknown>).text === 'string') as { text?: string } | undefined;
    return (block?.text || '').slice(0, 80);
  }
  if (family === 'google') {
    const candidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
    const parts = candidates[0]?.content?.parts;
    const part = Array.isArray(parts) ? parts.find((p: unknown) => p && typeof p === 'object' && typeof (p as Record<string, unknown>).text === 'string') : undefined;
    return (part?.text || '').slice(0, 80);
  }
  const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
  const text = choices[0]?.message?.content;
  return typeof text === 'string' ? text.slice(0, 80) : '';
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

// ─── Model catalog and local discovery ────────────────────────────────────

export interface CatalogModel {
  id: string;
  free: boolean;
  contextLength?: number;
}

export interface CatalogResult {
  ok: boolean;
  models: CatalogModel[];
  message?: string;
}

/** Base URL of an OpenAI-style API from a chat or messages URL. */
export function apiBaseUrl(url: string): string {
  return url
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(chat\/completions|completions|messages|responses)$/, '')
    .replace(/\/+$/, '');
}

function isFreeModel(id: string, pricing: unknown): boolean {
  if (/:free$|\/free$|-free$/i.test(id)) return true;
  if (pricing && typeof pricing === 'object') {
    const p = pricing as Record<string, unknown>;
    return String(p.prompt) === '0' && String(p.completion) === '0';
  }
  return false;
}

/** Turn a provider's model-list response into a sorted, de-duplicated list. */
export function parseModelList(provider: string, body: unknown): CatalogModel[] {
  const out = new Map<string, CatalogModel>();
  if (!body || typeof body !== 'object') return [];
  const b = body as Record<string, unknown>;
  if (provider === 'google') {
    for (const m of (b.models as Record<string, unknown>[] | undefined) || []) {
      const methods = (m.supportedGenerationMethods as string[] | undefined) || [];
      if (methods.length && !methods.includes('generateContent')) continue;
      const id = String(m.name || '').replace(/^models\//, '');
      if (id) out.set(id, { id, free: false, contextLength: Number(m.inputTokenLimit) || undefined });
    }
  } else {
    const list = (b.data as Record<string, unknown>[] | undefined) || (b.models as Record<string, unknown>[] | undefined) || [];
    for (const m of list) {
      const id = String(m.id || m.name || m.model || '').trim();
      if (!id) continue;
      const ctx = Number(m.context_length || m.context_window || m.max_context_length) || undefined;
      out.set(id, { id, free: isFreeModel(id, m.pricing), contextLength: ctx });
    }
  }
  return [...out.values()].sort((x, y) => x.id.localeCompare(y.id));
}

/** Ask the provider which models this key can use. */
export async function listProviderModels(input: { provider: string; apiUrl: string; apiKey: string }): Promise<CatalogResult> {
  const preset = PROVIDERS.find((p) => p.id === input.provider);
  const provider = preset ? preset.base || preset.id : input.provider;
  const rawUrl = (input.apiUrl || '').trim() || (preset ? preset.url : '');
  if (!/^https?:\/\//i.test(rawUrl)) return { ok: false, models: [], message: 'Enter the API URL first.' };
  const key = (input.apiKey || '').trim();
  const headers: Record<string, string> = { Accept: 'application/json' };
  let url: string;
  if (provider === 'google') {
    if (!key) return { ok: false, models: [], message: 'Enter the API key first.' };
    const base = rawUrl.replace(/\/+$/, '').replace(/\/models.*$/, '');
    url = base + '/models?pageSize=1000';
    headers['x-goog-api-key'] = key;
  } else if (provider === 'anthropic') {
    if (!key) return { ok: false, models: [], message: 'Enter the API key first.' };
    url = apiBaseUrl(rawUrl) + '/models?limit=1000';
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
  } else {
    url = apiBaseUrl(rawUrl) + '/models';
    if (key && key !== 'none') headers.Authorization = 'Bearer ' + key;
  }
  try {
    const res = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    const text = await res.text();
    if (!res.ok) return { ok: false, models: [], message: 'HTTP ' + res.status + ': ' + extractError(text) };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, models: [], message: 'The provider did not return a model list.' };
    }
    const models = parseModelList(provider, parsed);
    return { ok: true, models, message: models.length ? undefined : 'No models returned.' };
  } catch (err) {
    return { ok: false, models: [], message: (err as Error).message };
  }
}

export interface LocalServer {
  name: string;
  preset: string;
  url: string;
  models: string[];
}

/** Model servers people run on their own PC, by default port. */
export const LOCAL_SERVERS: { name: string; port: number; preset: string }[] = [
  { name: 'Ollama', port: 11434, preset: 'ollama' },
  { name: 'LM Studio', port: 1234, preset: 'lmstudio' },
  { name: 'llama.cpp / LocalAI', port: 8080, preset: 'custom' },
  { name: 'vLLM', port: 8000, preset: 'custom' },
  { name: 'Jan', port: 1337, preset: 'custom' },
  { name: 'KoboldCpp', port: 5001, preset: 'custom' },
  { name: 'text-generation-webui', port: 5000, preset: 'custom' },
  { name: 'LiteLLM', port: 4000, preset: 'custom' },
];

/** Probe the default ports above and list the servers that answer with a model list. */
export async function discoverLocalServers(host = '127.0.0.1', timeoutMs = 1500): Promise<LocalServer[]> {
  const found = await Promise.all(
    LOCAL_SERVERS.map(async (s) => {
      const base = 'http://' + host + ':' + s.port + '/v1';
      try {
        const res = await fetch(base + '/models', { signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) return null;
        const models = parseModelList('custom', await res.json()).map((m) => m.id);
        if (!models.length) return null;
        const url = s.preset === 'ollama' || s.preset === 'lmstudio' ? PROVIDERS.find((p) => p.id === s.preset)!.url : base + '/chat/completions';
        return { name: s.name, preset: s.preset, url, models: models.slice(0, 200) } as LocalServer;
      } catch {
        return null;
      }
    }),
  );
  return found.filter((x): x is LocalServer => !!x);
}

// ─── Dashboard HTML ───────────────────────────────────────────────────────

export function buildDashboardHtml(): string {
  return renderDashboardPage(PROVIDERS, appVersion());
}
