/**
 * Unified Gateway: an Anthropic-compatible API surface over the configured
 * custom models, so tools that ONLY speak Anthropic (Claude Code rejects any
 * model name that is not claude-sonnet-4-5 etc.) can use every model the
 * proxy routes.
 *
 *   POST /v1/messages            (stream + non-stream, text + tool_use)
 *   POST /v1/messages/count_tokens
 *   GET  /v1/models
 *
 * Auth: one unified local key (x-api-key or Authorization: Bearer), stored in
 * ~/.ara/gateway/unified_key.json and shown in the dashboard.
 * ANY model name is accepted: an exact match routes to that model, anything
 * else (claude-sonnet-4-5, ...) routes through the Auto Smart Router.
 *
 * Pure module so it can be unit-tested directly.
 */

import * as fs from 'fs';
import { dataDir } from '../platform/paths';
import * as path from 'path';
import * as crypto from 'crypto';
import { withWriteLock } from '../platform/writeLock';
import { rejectDuplicateKeys } from '../platform/jsonSafety';
import { decryptString, encryptString, isDecryptionFailure, keyringProtectionMode } from '../platform/keystore';

// ─── Unified key store ────────────────────────────────────────────────────

/** Path is overridable so tests can isolate their key file. Resolved lazily:
 *  tests set the env var in beforeAll, after this module has been imported. */
function keyFile(): string {
  return process.env.ARA_UNIFIED_KEY_FILE || path.join(dataDir(), 'unified_key.json');
}

interface KeySnapshot { key: string; bytes: Buffer; plainSchema: boolean; protectedAtRest: boolean }

/** Read without treating corrupt, linked, or unreadable files as missing. */
function readUnifiedSnapshot(file: string): KeySnapshot | null {
  let st: fs.Stats;
  try { st = fs.lstatSync(file); }
  catch (err) { if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null; throw err; }
  if (!st.isFile() || st.nlink > 1 || st.size > 64 * 1024) throw new Error('Unified key file requires review.');
  const bytes = fs.readFileSync(file);
  const text = bytes.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error('Unified key file requires review.');
  let value: unknown;
  try { rejectDuplicateKeys(text); value = JSON.parse(text); }
  catch { throw new Error('Unified key file requires review.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof (value as { key?: unknown }).key !== 'string' || !(value as { key: string }).key.trim()) {
    throw new Error('Unified key file requires review.');
  }
  const stored = (value as { key: string }).key;
  // Protected form: AES-256-GCM under the local keyring (DPAPI-wrapped on
  // Windows by default). A value that cannot be decrypted is never replaced.
  const key = stored.startsWith('ara1:') ? decryptString(stored) : stored;
  if (isDecryptionFailure(key) || !key.trim()) throw new Error('Unified key file requires review.');
  return { key, bytes, plainSchema: Object.keys(value).length === 1, protectedAtRest: stored.startsWith('ara1:') };
}

/** Publish a fully staged key; do not delete a working key before rotation. */
/** On-disk value: protected whenever new keyrings are protected (Windows default). */
export function unifiedKeyDiskValue(key: string): string {
  return keyringProtectionMode() === 'dpapi' ? encryptString(key) : key;
}

/** Read the stored form only (for status reporting; never returns the key). */
export function unifiedKeyStatus(): 'missing' | 'plain' | 'protected' | 'invalid' {
  try { const s = readUnifiedSnapshot(keyFile()); return !s ? 'missing' : s.protectedAtRest ? 'protected' : 'plain'; }
  catch { return 'invalid'; }
}

/** Explicitly encrypt an existing plaintext Unified key in place, keeping its value. */
export function protectUnifiedKey(): 'missing' | 'already-protected' | 'protected' {
  const file = keyFile();
  return withWriteLock(file, () => {
    const current = readUnifiedSnapshot(file);
    if (!current) return 'missing';
    if (current.protectedAtRest) return 'already-protected';
    if (!current.plainSchema) throw new Error('Unified key metadata requires review before protection.');
    const stored = encryptString(current.key);
    if (decryptString(stored) !== current.key) throw new Error('Unified key protection could not be verified; file unchanged.');
    const tmp = `${file}.ara-tmp-${process.pid}-${crypto.randomBytes(12).toString('hex')}`;
    try {
      fs.writeFileSync(tmp, JSON.stringify({ key: stored }, null, 2), { flag: 'wx', mode: 0o600 });
      const again = readUnifiedSnapshot(file);
      if (!again || !again.bytes.equals(current.bytes)) throw new Error('Unified key changed during protection.');
      fs.renameSync(tmp, file);
    } finally { try { fs.rmSync(tmp, { force: true }); } catch { /* treat as secret */ } }
    const after = readUnifiedSnapshot(file);
    if (!after || after.key !== current.key || !after.protectedAtRest) throw new Error('Unified key protection could not be verified.');
    return 'protected';
  });
}

function publishUnifiedKey(file: string, previous: KeySnapshot | null): string {
  const key = 'sk-ara-' + crypto.randomBytes(24).toString('hex');
  const stored = unifiedKeyDiskValue(key);
  const tmp = `${file}.ara-tmp-${process.pid}-${crypto.randomBytes(12).toString('hex')}`;
  let owned = true;
  try {
    try { fs.writeFileSync(tmp, JSON.stringify({ key: stored }, null, 2), { flag: 'wx', mode: 0o600 }); }
    catch (err) { if ((err as NodeJS.ErrnoException).code === 'EEXIST') owned = false; throw err; }
    if (!previous) {
      fs.linkSync(tmp, file); // no overwrite of a competing first creation
    } else {
      if (!previous.plainSchema) throw new Error('Unified key metadata requires review before rotation.');
      const current = readUnifiedSnapshot(file);
      if (!current || !current.bytes.equals(previous.bytes)) throw new Error('Unified key changed during rotation.');
      fs.renameSync(tmp, file);
    }
    return key;
  } finally {
    if (owned) try { fs.rmSync(tmp, { force: true }); } catch { /* staging key may remain; treat as secret */ }
  }
}

/** Reads an existing key; first creation is staged and never overwrites another file. */
export function getUnifiedKey(): string {
  const file = keyFile();
  const current = readUnifiedSnapshot(file);
  if (current) return current.key;
  return withWriteLock(file, () => {
    const winner = readUnifiedSnapshot(file);
    return winner ? winner.key : publishUnifiedKey(file, null);
  });
}

/** Rotate under a cooperative lock while retaining the old key on failure. */
export function resetUnifiedKey(): string {
  const file = keyFile();
  return withWriteLock(file, () => publishUnifiedKey(file, readUnifiedSnapshot(file)));
}

/** True when the request carries the unified key (x-api-key or Bearer). */
export function hasUnifiedKey(headers: Record<string, string | string[] | undefined>): boolean {
  let expected: string;
  try { expected = getUnifiedKey(); } catch { return false; }
  const apiKey = headers['x-api-key'];
  const auth = headers['authorization'];
  const provided = Array.isArray(apiKey) ? apiKey[0] : apiKey;
  if (provided && provided.trim() === expected) return true;
  const bearer = typeof auth === 'string' ? auth.replace(/^Bearer\s+/i, '').trim() : '';
  return bearer === expected;
}

// ─── Anthropic request -> Gemini body ─────────────────────────────────────

export interface AnthropicContentBlock {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: string | unknown[];
  source?: unknown;
  [key: string]: unknown;
}

export interface AnthropicMessage {
  role?: string;
  content?: string | AnthropicContentBlock[];
}

export interface AnthropicTool {
  name?: string;
  description?: string;
  input_schema?: unknown;
}

export interface AnthropicMessagesRequest {
  model?: string;
  system?: string | AnthropicContentBlock[];
  messages?: AnthropicMessage[];
  max_tokens?: number;
  stream?: boolean;
  tools?: AnthropicTool[];
  temperature?: number;
  [key: string]: unknown;
}

interface GeminiPart {
  text?: string;
  functionCall?: { name?: string; args?: unknown };
  functionResponse?: { name?: string; response?: unknown };
  [key: string]: unknown;
}

/** Maps an Anthropic /v1/messages body to the proxy's internal Gemini shape. */
export function anthropicToGemini(body: AnthropicMessagesRequest): {
  contents: { role?: string; parts: GeminiPart[] }[];
  systemInstruction?: { parts: GeminiPart[] };
  generationConfig?: { maxOutputTokens?: number; temperature?: number };
  tools?: { functionDeclarations: unknown[] }[];
} {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  // tool_use ids appear in assistant turns; tool_results reference them.
  const toolNames = new Map<string, string>();
  for (const msg of messages) {
    if (msg.role !== 'assistant' || !Array.isArray(msg.content)) continue;
    for (const b of msg.content) {
      if (b.type === 'tool_use' && b.id) toolNames.set(b.id, b.name || b.id);
    }
  }

  const contents: { role?: string; parts: GeminiPart[] }[] = [];
  for (const msg of messages) {
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const parts: GeminiPart[] = [];
    if (typeof msg.content === 'string') {
      if (msg.content) parts.push({ text: msg.content });
    } else if (Array.isArray(msg.content)) {
      for (const b of msg.content) {
        if (b.type === 'text') {
          if (b.text) parts.push({ text: b.text });
        } else if (b.type === 'tool_use') {
          parts.push({ functionCall: { name: b.name, args: (b.input as unknown) ?? {} } });
        } else if (b.type === 'tool_result') {
          const name = (b.tool_use_id && toolNames.get(b.tool_use_id)) || b.tool_use_id || 'tool';
          const value = typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? '');
          parts.push({ functionResponse: { name, response: { result: value } } });
        } else if (b.type === 'image') {
          parts.push({ text: '[image attached]' });
        }
      }
    }
    if (parts.length > 0) contents.push({ role, parts });
  }

  const out: ReturnType<typeof anthropicToGemini> = { contents };
  if (body.system) {
    const text = typeof body.system === 'string' ? body.system : body.system.map((b) => b.text || '').join('\n');
    if (text) out.systemInstruction = { parts: [{ text }] };
  }
  out.generationConfig = {
    maxOutputTokens: typeof body.max_tokens === 'number' ? body.max_tokens : 8192,
    ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
  };
  if (Array.isArray(body.tools) && body.tools.length > 0) {
    out.tools = [
      {
        functionDeclarations: body.tools.map((t) => ({
          name: t.name,
          description: t.description || '',
          parameters: t.input_schema || { type: 'object', properties: {} },
        })),
      },
    ];
  }
  return out;
}

// ─── Gemini response -> Anthropic response ────────────────────────────────

interface GeminiCandidate {
  content?: { parts?: GeminiPart[]; role?: string };
  finishReason?: string;
}

function stopReasonOf(finishReason: string | undefined): string {
  if (finishReason === 'MAX_TOKENS') return 'max_tokens';
  if (finishReason === 'TOOL_CALL' || finishReason === 'OTHER') return 'end_turn';
  return 'end_turn';
}

/** Maps one Gemini candidate's parts to Anthropic content blocks. */
export function geminiPartsToAnthropicContent(parts: GeminiPart[] | undefined): AnthropicContentBlock[] {
  const blocks: AnthropicContentBlock[] = [];
  for (const p of parts || []) {
    if (typeof p.text === 'string' && p.text) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'text') last.text += p.text;
      else blocks.push({ type: 'text', text: p.text });
    } else if (p.functionCall && p.functionCall.name) {
      blocks.push({
        type: 'tool_use',
        id: 'toolu_' + crypto.randomBytes(12).toString('hex'),
        name: p.functionCall.name,
        input: (p.functionCall.args as unknown) ?? {},
      });
    }
    // thought parts and non-content parts are gateway-invisible
  }
  return blocks;
}

/** Maps a translated Gemini response (candidates shape) to an Anthropic message. */
export function geminiToAnthropicResponse(
  geminiResponse: { candidates?: GeminiCandidate[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number } } | null | undefined,
  model: string,
): Record<string, unknown> {
  const cand = geminiResponse?.candidates?.[0];
  const content = geminiPartsToAnthropicContent(cand?.content?.parts);
  const usage = geminiResponse?.usageMetadata || {};
  return {
    id: 'msg_' + crypto.randomBytes(12).toString('hex'),
    type: 'message',
    role: 'assistant',
    model,
    content,
    stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : stopReasonOf(cand?.finishReason),
    stop_sequence: null,
    usage: {
      input_tokens: usage.promptTokenCount ?? 0,
      output_tokens: usage.candidatesTokenCount ?? usage.totalTokenCount ?? 0,
    },
  };
}

// ─── Gemini stream chunks -> Anthropic SSE frames ─────────────────────────

/**
 * Stateful framer: feed it the same mapped Gemini candidate chunks the proxy
 * already produces, and it emits valid Anthropic SSE frames
 * (message_start -> content_block_start/delta/stop -> message_delta -> message_stop).
 */
export class AnthropicStreamFramer {
  private started = false;
  private openBlock = -1; // index of the currently open text block, -1 = none
  private blockCount = 0;
  private outputChars = 0;
  private stopReason = 'end_turn';
  private readonly model: string;

  constructor(model: string) {
    this.model = model;
  }

  private frame(event: string, data: unknown): string {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  }

  private messageStart(): string {
    this.started = true;
    return this.frame('message_start', {
      type: 'message_start',
      message: {
        id: 'msg_' + crypto.randomBytes(12).toString('hex'),
        type: 'message',
        role: 'assistant',
        model: this.model,
        content: [],
        usage: { input_tokens: 0, output_tokens: 1 },
      },
    });
  }

  private closeOpenBlock(): string {
    if (this.openBlock < 0) return '';
    const out = this.frame('content_block_stop', { type: 'content_block_stop', index: this.openBlock });
    this.openBlock = -1;
    return out;
  }

  /** Feed one mapped Gemini candidate chunk. Returns the SSE text to write. */
  feed(chunk: { candidates?: GeminiCandidate[] }): string {
    let out = this.started ? '' : this.messageStart();
    const cand = chunk?.candidates?.[0];
    if (!cand) return out;
    if (cand.finishReason) this.stopReason = stopReasonOf(cand.finishReason);
    for (const p of cand.content?.parts || []) {
      if (typeof p.text === 'string' && p.text) {
        if (this.openBlock < 0) {
          this.openBlock = this.blockCount++;
          out += this.frame('content_block_start', {
            type: 'content_block_start',
            index: this.openBlock,
            content_block: { type: 'text', text: '' },
          });
        }
        this.outputChars += p.text.length;
        out += this.frame('content_block_delta', {
          type: 'content_block_delta',
          index: this.openBlock,
          delta: { type: 'text_delta', text: p.text },
        });
      } else if (p.functionCall && p.functionCall.name) {
        out += this.closeOpenBlock();
        const idx = this.blockCount++;
        const blockId = 'toolu_' + crypto.randomBytes(12).toString('hex');
        out += this.frame('content_block_start', {
          type: 'content_block_start',
          index: idx,
          content_block: { type: 'tool_use', id: blockId, name: p.functionCall.name, input: {} },
        });
        this.outputChars += JSON.stringify(p.functionCall.args ?? {}).length;
        out += this.frame('content_block_delta', {
          type: 'content_block_delta',
          index: idx,
          delta: { type: 'input_json_delta', partial_json: JSON.stringify(p.functionCall.args ?? {}) },
        });
        out += this.frame('content_block_stop', { type: 'content_block_stop', index: idx });
        this.stopReason = 'tool_use';
      }
      // thought parts are gateway-invisible
    }
    return out;
  }

  /** End of upstream stream: closes blocks and finishes the message. */
  finish(): string {
    let out = this.started ? '' : this.messageStart();
    out += this.closeOpenBlock();
    out += this.frame('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: this.stopReason, stop_sequence: null },
      usage: { output_tokens: Math.ceil(this.outputChars / 4) },
    });
    out += this.frame('message_stop', { type: 'message_stop' });
    return out;
  }
}

/** Rough token estimate for /v1/messages/count_tokens. */
export function estimateTokens(body: unknown): number {
  return Math.ceil(JSON.stringify(body ?? '').length / 4);
}
