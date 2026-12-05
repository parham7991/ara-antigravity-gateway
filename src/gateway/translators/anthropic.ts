/**
 * Anthropic provider translator.
 * Handles Gemini ↔ Anthropic request/response mapping and streaming SSE events.
 */
import log from '../../platform/log';
import * as fs from 'fs';
import * as path from 'path';

import {
  fitToolCall,
  newCallId,
  parseToolArguments,
  sanitizeSchema,
  formatTranslatedResponse,
  rememberDeclaredTools,
  trackTranslatedToolCall,
  restoreRewrittenArgs,
  ToolCallArgs,
} from './utils';
import {
  modelToolCallIds,
  activeStreamContexts,
  translatedToolCalls,
  stateTimestamps,
  touchStateTimestamp,
} from '../shared';
import { detectModelCapabilitiesByName } from '../modelUtils';

// ─── Types ────────────────────────────────────────────────────────────────

interface GeminiTool {
  functionDeclarations?: GeminiFunctionDeclaration[];
}

interface GeminiFunctionDeclaration {
  name: string;
  description?: string;
  parameters?: GeminiParameters;
}

interface GeminiParameters {
  type: string;
  properties?: Record<string, unknown>;
}

interface AnthropicTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

interface GeminiContent {
  role?: string;
  parts?: GeminiPart[];
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  functionCall?: GeminiFunctionCall;
  functionResponse?: GeminiFunctionResponse;
  fileData?: { mimeType: string; fileUri: string };
  inlineData?: { mimeType: string; data: string };
}

interface GeminiFunctionCall {
  name: string;
  args: Record<string, unknown>;
  id?: string;
}

interface GeminiFunctionResponse {
  name: string;
  response: unknown;
  id?: string;
}

interface GeminiRequestBody {
  systemInstruction?: { parts: GeminiPart[] };
  contents?: GeminiContent[];
  tools?: GeminiTool[];
  generationConfig?: {
    temperature?: number;
    maxOutputTokens?: number;
  };
}

export interface AnthropicContentBlock {
  type: 'text' | 'tool_use' | 'tool_result' | 'thinking';
  text?: string;
  thinking?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string | AnthropicContentBlock[];
}

export type AnthropicMessageRole = 'user' | 'assistant';

export interface AnthropicMessage {
  role: AnthropicMessageRole;
  content: string | AnthropicContentBlock[];
}

interface AnthropicRequestBody {
  model: string;
  messages: AnthropicMessage[];
  system?: string;
  max_tokens: number;
  temperature?: number;
  tools?: AnthropicTool[];
}

interface AnthropicResponse {
  content?: AnthropicContentBlock[];
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
  stop_reason?: string;
  type?: string;
  message?: { id: string };
  index?: number;
  content_block?: AnthropicContentBlock;
  delta?: {
    type?: string;
    text?: string;
    thinking?: string;
    partial_json?: string;
    stop_reason?: string;
  };
}

interface GeminiGenerateContentResponse {
  candidates: GeminiCandidate[];
  usageMetadata?: GeminiUsageMetadata;
}

interface GeminiCandidate {
  content: {
    parts: GeminiPart[];
    role: string;
  };
  finishReason: string;
  index: number;
}

interface GeminiUsageMetadata {
  promptTokenCount: number;
  candidatesTokenCount: number;
  totalTokenCount: number;
}

// ─── REQUEST: Gemini → Anthropic ──────────────────────────────────────────

function mapGeminiToolsToAnthropic(geminiTools: GeminiTool[], systemText?: string): AnthropicTool[] {
  if (!geminiTools || !Array.isArray(geminiTools)) return [];
  rememberDeclaredTools(geminiTools, systemText);
  const anthropicTools: AnthropicTool[] = [];
  for (const toolGroup of geminiTools) {
    if (toolGroup.functionDeclarations && Array.isArray(toolGroup.functionDeclarations)) {
      for (const func of toolGroup.functionDeclarations) {
        const params = func.parameters
          ? (structuredClone(func.parameters) as unknown as Record<string, unknown>)
          : { type: 'OBJECT', properties: {} };
        sanitizeSchema(params);
        if (!params.type) (params as Record<string, unknown>).type = 'object';
        if (!params.properties) (params as Record<string, unknown>).properties = {};
        anthropicTools.push({
          name: func.name,
          description: func.description || '',
          input_schema: params,
        });
      }
    }
  }
  return anthropicTools;
}

/**
 * Anthropic rejects a tool_use without a tool_result right after it, and a
 * tool_result that answers no tool_use. Parallel sub-agent work (cancelled
 * calls, late results) makes both possible; repair in place.
 */
export function repairAnthropicToolPairs(messages: AnthropicMessage[]): void {
  let fixed = 0;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const uses =
      m.role === 'assistant' && Array.isArray(m.content)
        ? m.content.filter((b) => b.type === 'tool_use' && b.id).map((b) => b.id as string)
        : [];
    const prevUses = (() => {
      const p = messages[i - 1];
      return p && p.role === 'assistant' && Array.isArray(p.content)
        ? p.content.filter((b) => b.type === 'tool_use' && b.id).map((b) => b.id as string)
        : [];
    })();
    // Stray tool_result blocks (no matching tool_use just before) -> text.
    if (m.role === 'user' && Array.isArray(m.content)) {
      m.content = m.content.map((b) => {
        if (b.type === 'tool_result' && !prevUses.includes(b.tool_use_id || '')) {
          fixed++;
          const c = typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? '');
          return { type: 'text', text: `[Tool result]\n${c}` } as AnthropicContentBlock;
        }
        return b;
      });
    }
    if (uses.length === 0) continue;
    const next = messages[i + 1];
    const results =
      next && next.role === 'user' && Array.isArray(next.content)
        ? next.content.filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id)
        : [];
    const missing = uses.filter((id) => !results.includes(id));
    if (missing.length === 0) continue;
    const blocks: AnthropicContentBlock[] = missing.map((id) => ({
      type: 'tool_result',
      tool_use_id: id,
      content: '(no result - the call was cancelled or did not finish)',
    }));
    fixed += missing.length;
    if (next && next.role === 'user') {
      // tool_result blocks must come first in the user message.
      const rest = typeof next.content === 'string' ? [{ type: 'text', text: next.content } as AnthropicContentBlock] : next.content;
      next.content = [...blocks, ...rest.filter((b) => !(typeof b.text === 'string' && b.type === 'text' && !b.text))];
    } else {
      messages.splice(i + 1, 0, { role: 'user', content: blocks });
    }
  }
  if (fixed > 0) log.info(`[Anthropic] repaired ${fixed} tool_use/tool_result pairing(s) in the history`);
}

export function mapGeminiToAnthropic(geminiBody: GeminiRequestBody, modelName: string): AnthropicRequestBody {
  const messages: AnthropicMessage[] = [];
  const pendingIds: Record<string, string[]> = {};
  let system: string | undefined = undefined;

  if (geminiBody.systemInstruction && geminiBody.systemInstruction.parts) {
    system = geminiBody.systemInstruction.parts.map((p) => p.text || '').join('');
  }

  if (geminiBody.contents) {
    for (const item of geminiBody.contents) {
      if (item.parts) {
        const hasFunctionCall = item.parts.some((p) => p.functionCall);
        const hasFunctionResponse = item.parts.some((p) => p.functionResponse);

        if (hasFunctionCall && item.role === 'model') {
          const contentBlocks: AnthropicContentBlock[] = [];
          for (const p of item.parts) {
            if (p.text && !p.thought) contentBlocks.push({ type: 'text', text: p.text });
            if (p.functionCall) {
              const callId = p.functionCall.id || newCallId();
              (pendingIds[p.functionCall.name] ||= []).push(callId);
              let originalName = p.functionCall.name;
              let originalArgs = p.functionCall.args;
              const translatedInfo = translatedToolCalls.get(callId);
              if (translatedInfo) {
                originalName = translatedInfo.originalName;
                originalArgs = { CommandLine: translatedInfo.cmd, Cwd: translatedInfo.cwd };
              }
              originalArgs = restoreRewrittenArgs(callId, originalName, originalArgs) as typeof originalArgs;
              contentBlocks.push({
                type: 'tool_use',
                id: callId,
                name: originalName,
                input: parseToolArguments(originalArgs ?? {}),
              });
            }
          }
          messages.push({ role: 'assistant', content: contentBlocks });
        } else if (hasFunctionResponse) {
          const contentBlocks: AnthropicContentBlock[] = [];
          for (const p of item.parts) {
            if (p.functionResponse) {
              const funcName = p.functionResponse.name || '';
              const modelTCIds = modelToolCallIds.get(modelName) || {};
              const toolCallId =
                p.functionResponse.id || pendingIds[funcName]?.shift() || modelTCIds[funcName] || 'call_' + funcName;
              const responseData = p.functionResponse.response;
              let contentStr = '';
              const translatedInfo = translatedToolCalls.get(toolCallId);
              if (translatedInfo) {
                contentStr = formatTranslatedResponse(translatedInfo, responseData);
              } else {
                contentStr = typeof responseData === 'string' ? responseData : JSON.stringify(responseData || {});
              }
              contentBlocks.push({
                type: 'tool_result',
                tool_use_id: toolCallId,
                content: contentStr,
              });
            }
          }
          // Text sent with the results (a finished sub-agent's report) stays.
          const extra = item.parts.filter((p) => p.text && !p.thought && !p.functionResponse).map((p) => p.text).join('\n');
          if (extra.trim()) contentBlocks.push({ type: 'text', text: extra });
          messages.push({ role: 'user', content: contentBlocks });
        } else {
          const roleStr = item.role === 'model' ? 'assistant' : item.role || 'user';
          let content = '';
          if (item.parts) {
            const partsContent: string[] = [];
            for (const p of item.parts) {
              if (p.text) { partsContent.push(p.text); }
              else if (p.fileData) {
                const fd = p.fileData;
                try {
                  const url = new URL(fd.fileUri);
                  if (url.protocol === 'file:') {
                    // Strip the leading slash only for drive-letter paths (file:///C:/...); a bare
                    // leading slash on POSIX is already an absolute path and must stay.
                    const pathname = /^[A-Za-z]:\//.test(url.pathname) ? url.pathname.replace(/^\//, '') : url.pathname;
                    partsContent.push(`[File:\n${fs.readFileSync(pathname.replace(/\//g, path.sep), 'utf-8')}\n]`);
                  } else {
                    partsContent.push(`[File: ${fd.fileUri} (${fd.mimeType})]`);
                  }
                } catch {
                  partsContent.push(`[File: ${fd.fileUri} (${fd.mimeType})]`);
                }
              }
              else if (p.inlineData) { const id = p.inlineData; partsContent.push(`[${id.mimeType}: ${id.data}]`); }
            }
            content = partsContent.join('\n');
          }
          if (roleStr === 'system') {
            system = (system || '') + '\n' + content;
          } else {
            messages.push({ role: roleStr as AnthropicMessageRole, content });
          }
        }
      }
    }
  }

  repairAnthropicToolPairs(messages);

  const result: AnthropicRequestBody = {
    model: modelName,
    messages,
    system,
    max_tokens: geminiBody.generationConfig?.maxOutputTokens ?? 16000,
  };

  // Claude thinking models don't support temperature (centralized detection)
  const { isThinkingModel } = detectModelCapabilitiesByName(modelName);
  if (!isThinkingModel) {
    const temp = geminiBody.generationConfig?.temperature;
    if (temp !== undefined && temp !== null) result.temperature = temp;
  }

  if (geminiBody.tools && Array.isArray(geminiBody.tools)) {
    const anthTools = mapGeminiToolsToAnthropic(geminiBody.tools, (geminiBody.systemInstruction?.parts || []).map((p) => p.text || '').join('\n'));
    if (anthTools.length > 0) result.tools = anthTools;
  }

  return result;
}

// ─── RESPONSE: Anthropic → Gemini ─────────────────────────────────────────

export function mapAnthropicToGemini(anthRes: AnthropicResponse, modelName: string): GeminiGenerateContentResponse {
  const contentBlocks = anthRes.content || [];
  const parts: GeminiPart[] = [];
  const functionCalls: GeminiPart[] = [];

  for (const block of contentBlocks) {
    if (block.type === 'text' && block.text) {
      parts.push({ text: block.text });
    } else if (block.type === 'thinking' && block.thinking) {
      parts.push({ text: block.thinking, thought: true });
    } else if (block.type === 'tool_use') {
      const fitted = fitToolCall(block.name || '', block.input || {});
      const translated = trackTranslatedToolCall(modelName, fitted.name, fitted.args as ToolCallArgs, block.id || newCallId());

      functionCalls.push({
        functionCall: { name: translated.name, args: translated.args as Record<string, unknown>, id: translated.id },
      });
    }
  }

  if (functionCalls.length > 0) {
    return {
      candidates: [
        { content: { parts: [...parts, ...functionCalls], role: 'model' }, finishReason: 'TOOL_CALL', index: 0 },
      ],
      usageMetadata: {
        promptTokenCount: anthRes.usage?.input_tokens || 0,
        candidatesTokenCount: anthRes.usage?.output_tokens || 0,
        totalTokenCount: (anthRes.usage?.input_tokens || 0) + (anthRes.usage?.output_tokens || 0),
      },
    };
  }

  const finishReason =
    anthRes.stop_reason === 'end_turn' ? 'STOP' : anthRes.stop_reason === 'max_tokens' ? 'MAX_TOKENS' : 'OTHER';

  return {
    candidates: [{ content: { parts, role: 'model' }, finishReason, index: 0 }],
    usageMetadata: {
      promptTokenCount: anthRes.usage?.input_tokens || 0,
      candidatesTokenCount: anthRes.usage?.output_tokens || 0,
      totalTokenCount: (anthRes.usage?.input_tokens || 0) + (anthRes.usage?.output_tokens || 0),
    },
  };
}

// ─── STREAM CHUNK: Anthropic SSE → Gemini ─────────────────────────────────

export function mapAnthropicChunkToGemini(
  chunk: AnthropicResponse,
  modelName: string,
  streamKey?: string,
): GeminiCandidate | null {
  const type = chunk.type;
  // Only message_start carries the message id; later events belong to the
  // latest message started for this model. With a per-stream key from the
  // caller, parallel streams on one model stay apart.
  if (!streamKey && type === 'message_start' && chunk.message?.id) currentAnthropicStream.set(modelName, chunk.message.id);
  const streamId =
    streamKey || chunk.message?.id || currentAnthropicStream.get(modelName) || 'anthropic_stream:' + modelName;

  if (!activeStreamContexts.has(streamId)) {
    activeStreamContexts.set(streamId, { accumulatedText: '', accumulatedReasoning: '', toolCalls: {} });
    touchStateTimestamp(stateTimestamps.streamCtx, streamId);
  }
  const context = activeStreamContexts.get(streamId)!;

  if (type === 'content_block_start') {
    const block = chunk.content_block;
    const idx = chunk.index ?? 0;
    if (block?.type === 'tool_use') {
      context.toolCalls[idx] = { id: block.id || '', name: block.name || '', arguments: '' };
    }
  }

  if (type === 'content_block_delta') {
    const delta = chunk.delta;
    const idx = chunk.index ?? 0;
    if (delta?.type === 'text_delta') {
      const text = delta.text || '';
      context.accumulatedText += text;
      return { content: { parts: [{ text }], role: 'model' }, finishReason: 'OTHER', index: 0 };
    } else if (delta?.type === 'thinking_delta') {
      const thinkingText = delta.thinking || '';
      context.accumulatedReasoning += thinkingText;
      return {
        content: { parts: [{ text: thinkingText, thought: true }], role: 'model' },
        finishReason: 'OTHER',
        index: 0,
      };
    } else if (delta?.type === 'input_json_delta' || delta?.type === 'input_delta') {
      if (context.toolCalls[idx]) {
        context.toolCalls[idx].arguments += delta.partial_json || '';
      }
    }
  }

  if (type === 'message_delta') {
    const delta = chunk.delta;
    const pending = Object.values(context.toolCalls).filter((tc) => tc.name);
    if (delta?.stop_reason === 'tool_use' || (delta?.stop_reason && pending.length > 0)) {
      const parts = emitAnthropicToolCalls(pending, modelName);
      activeStreamContexts.delete(streamId);
      return { content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 };
    }
  }

  if (type === 'message_stop') {
    const pending = Object.values(context.toolCalls).filter((tc) => tc.name);
    activeStreamContexts.delete(streamId);
    if (!streamKey) currentAnthropicStream.delete(modelName);
    if (pending.length > 0) {
      return { content: { parts: emitAnthropicToolCalls(pending, modelName), role: 'model' }, finishReason: 'TOOL_CALL', index: 0 };
    }
    return { content: { parts: [], role: 'model' }, finishReason: 'STOP', index: 0 };
  }

  return null;
}

const currentAnthropicStream = new Map<string, string>();

function emitAnthropicToolCalls(
  pending: { id: string; name: string; arguments: string }[],
  modelName: string,
): GeminiPart[] {
  return pending.map((tc) => {
    const fitted = fitToolCall(tc.name, tc.arguments);
    const translated = trackTranslatedToolCall(modelName, fitted.name, fitted.args as ToolCallArgs, tc.id || newCallId());
    return { functionCall: { name: translated.name, args: translated.args as Record<string, unknown>, id: translated.id } };
  });
}

export { mapGeminiToolsToAnthropic };
