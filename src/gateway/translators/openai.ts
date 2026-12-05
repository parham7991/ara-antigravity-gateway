/**
 * OpenAI/Ollama provider translator.
 * Handles Gemini ↔ OpenAI/Ollama request/response mapping and streaming chunks.
 */
import * as fs from 'fs';
import * as path from 'path';

import log from '../../platform/log';
import {
  fitToolCall,
  newCallId,
  sanitizeSchema,
  translateToolCallToNative,
  formatTranslatedResponse,
  rememberDeclaredTools,
  trackTranslatedToolCall,
  restoreRewrittenArgs,
  ToolCallArgs,
} from './utils';
import {
  modelToolCallIds,
  modelReasoningContent,
  activeStreamContexts,
  translatedToolCalls,
  stateTimestamps,
  touchStateTimestamp,
} from '../shared';
import { scopedKey } from '../team';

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

interface OpenAITool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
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

export interface OpenAIMessage {
  role: string;
  content: string | null;
  tool_calls?: OpenAIToolCall[];
  tool_call_id?: string;
  reasoning_content?: string;
}

interface OpenAIToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

interface OpenAIRequestBody {
  model: string;
  messages: OpenAIMessage[];
  temperature?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  tools?: OpenAITool[];
  stream?: boolean;
}

interface OpenAIResponse {
  choices?: OpenAIChoice[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface OpenAIChoice {
  message?: {
    content: string;
    reasoning_content?: string;
    reasoning?: string;
    tool_calls?: OpenAIToolCall[];
  };
  finish_reason?: string;
  delta?: {
    content?: string;
    reasoning_content?: string;
    reasoning?: string;
    tool_calls?: OpenAIToolCallDelta[];
  };
}

interface OpenAIToolCallDelta {
  index?: number;
  id?: string;
  function?: {
    name?: string;
    arguments?: string;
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

interface DSMLParsedResult {
  functionCalls: { name: string; args: Record<string, unknown> }[];
  cleanText: string;
}

// ─── REQUEST: Gemini → OpenAI ──────────────────────────────────────────────

function mapGeminiToolsToOpenAI(geminiTools: GeminiTool[], systemText?: string): OpenAITool[] {
  if (!geminiTools || !Array.isArray(geminiTools)) return [];
  rememberDeclaredTools(geminiTools, systemText);
  const openaiTools: OpenAITool[] = [];
  for (const toolGroup of geminiTools) {
    if (toolGroup.functionDeclarations && Array.isArray(toolGroup.functionDeclarations)) {
      for (const func of toolGroup.functionDeclarations) {
        const params = func.parameters
          ? (structuredClone(func.parameters) as unknown as Record<string, unknown>)
          : { type: 'object', properties: {} };
        sanitizeSchema(params);
        if (!params.type) (params as Record<string, unknown>).type = 'object';
        if (!params.properties) (params as Record<string, unknown>).properties = {};
        openaiTools.push({
          type: 'function',
          function: {
            name: func.name,
            description: func.description || '',
            parameters: params,
          },
        });
      }
    }
  }
  return openaiTools;
}

const NO_RESULT = '(no result - the call was cancelled or did not finish)';

/**
 * OpenAI-style APIs reject a history where an assistant tool call has no
 * matching tool message, or a tool message answers no call ("tool_call_ids
 * did not have response messages"). Parallel work makes both more likely:
 * a cancelled sub-agent, a result that arrives in a later turn. Repairs in
 * place: results pair with their calls in order, missing results get a short
 * placeholder, and stray results become plain user text.
 */
export function repairToolPairs(messages: OpenAIMessage[]): void {
  const out: OpenAIMessage[] = [];
  let fixed = 0;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0) {
      out.push(m);
      const tools: OpenAIMessage[] = [];
      let j = i + 1;
      while (j < messages.length && messages[j].role === 'tool') tools.push(messages[j++]);
      const ids = m.tool_calls.map((tc) => tc.id);
      const answered = new Map<string, OpenAIMessage>();
      const stray: OpenAIMessage[] = [];
      for (const t of tools) {
        if (t.tool_call_id && ids.includes(t.tool_call_id) && !answered.has(t.tool_call_id)) answered.set(t.tool_call_id, t);
        else stray.push(t);
      }
      // Results whose id got lost pair with the calls still unanswered, in order.
      for (const id of ids) {
        if (answered.has(id)) continue;
        const t = stray.shift();
        if (t) {
          answered.set(id, { ...t, tool_call_id: id });
          fixed++;
        }
      }
      for (const id of ids) {
        const t = answered.get(id);
        if (t) out.push(t);
        else {
          out.push({ role: 'tool', content: NO_RESULT, tool_call_id: id });
          fixed++;
        }
      }
      for (const t of stray) {
        out.push({ role: 'user', content: `[Tool result]\n${t.content ?? ''}` });
        fixed++;
      }
      i = j - 1;
    } else if (m.role === 'tool') {
      out.push({ role: 'user', content: `[Tool result]\n${m.content ?? ''}` });
      fixed++;
    } else {
      out.push(m);
    }
  }
  if (fixed > 0) {
    log.info(`[OpenAI] repaired ${fixed} tool call/result pairing(s) in the history`);
    messages.splice(0, messages.length, ...out);
  }
}

export function mapGeminiToOpenAI(geminiBody: GeminiRequestBody, modelName: string): OpenAIRequestBody {
  const messages: OpenAIMessage[] = [];
  // Call ids of the latest assistant turn, by tool name, so responses that
  // arrive without an id still pair with the right call.
  const pendingIds: Record<string, string[]> = {};

  if (geminiBody.systemInstruction && geminiBody.systemInstruction.parts) {
    const systemText = geminiBody.systemInstruction.parts.map((p) => p.text || '').join('');
    if (systemText) {
      messages.push({ role: 'system', content: systemText });
    }
  }

  if (geminiBody.contents) {
    for (const item of geminiBody.contents) {
      if (item.parts) {
        const hasFunctionCall = item.parts.some((p) => p.functionCall);
        const hasFunctionResponse = item.parts.some((p) => p.functionResponse);

        if (hasFunctionCall && item.role === 'model') {
          const toolCalls: OpenAIToolCall[] = [];
          const textBefore = item.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('');
          for (const p of item.parts) {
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
              toolCalls.push({
                id: callId,
                type: 'function',
                function: {
                  name: originalName,
                  arguments: typeof originalArgs === 'string' ? originalArgs : JSON.stringify(originalArgs || {}),
                },
              });
            }
          }
          const ownReasoning = item.parts.filter((p) => p.thought && p.text).map((p) => p.text).join('');
          const am: OpenAIMessage = { role: 'assistant', content: textBefore || null, tool_calls: toolCalls };
          if (ownReasoning) am.reasoning_content = ownReasoning;
          messages.push(am);
        } else if (hasFunctionResponse) {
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
              messages.push({ role: 'tool', content: contentStr, tool_call_id: toolCallId });
            }
          }
          // Text sent together with tool results (for example a finished
          // sub-agent's report) must not be lost: it follows the results.
          const extra = item.parts.filter((p) => p.text && !p.thought && !p.functionResponse).map((p) => p.text).join('\n');
          if (extra.trim()) messages.push({ role: 'user', content: extra });
        } else {
          const role = item.role === 'model' ? 'assistant' : item.role || 'user';
          let content = '';
          let reasoning_content = '';
          if (role === 'assistant') {
            const regularParts = (item.parts || []).filter((p) => !p.thought);
            const thoughtParts = (item.parts || []).filter((p) => p.thought);
            content = regularParts.map((p) => p.text || '').join('');
            reasoning_content = thoughtParts.map((p) => p.text || '').join('');
          } else {
            const parts = item.parts || [];
            const partsContent: string[] = [];
            for (const p of parts) {
              if (p.text) {
                partsContent.push(p.text);
              } else if (p.fileData) {
                const fd = p.fileData as { mimeType: string; fileUri: string };
                // Try to read local files directly
                try {
                  const url = new URL(fd.fileUri);
                  if (url.protocol === 'file:') {
                    // Strip the leading slash only for drive-letter paths (file:///C:/...); a bare
                    // leading slash on POSIX is already an absolute path and must stay.
                    const pathname = /^[A-Za-z]:\//.test(url.pathname) ? url.pathname.replace(/^\//, '') : url.pathname;
                    const fileContent = fs.readFileSync(pathname.replace(/\//g, path.sep), 'utf-8');
                    partsContent.push(`[File content from ${fd.fileUri}]:\n${fileContent}`);
                  } else {
                    partsContent.push(`[File reference: ${fd.fileUri} (${fd.mimeType})]`);
                  }
                } catch {
                  partsContent.push(`[File reference: ${fd.fileUri} (${fd.mimeType})]`);
                }
              } else if (p.inlineData) {
                const id = p.inlineData as { mimeType: string; data: string };
                if (id.mimeType && id.mimeType.startsWith('image/')) {
                  partsContent.push(`[Image: data:${id.mimeType};base64,${id.data}]`);
                } else {
                  partsContent.push(`[Inline data: ${id.mimeType}, length: ${(id.data || '').length} chars]`);
                }
              }
            }
            content = partsContent.join('\n');
          }
          const msg: OpenAIMessage = { role, content };
          if (reasoning_content) msg.reasoning_content = reasoning_content;
          messages.push(msg);
        }
      }
    }
  }

  repairToolPairs(messages);

  // Inject reasoning_content into assistant messages missing it
  let lastAssistantIdx = -1;
  for (let i = 0; i < messages.length; i++) {
    if (messages[i].role === 'assistant') lastAssistantIdx = i;
  }
  for (let i = 0; i < messages.length; i++) {
    if (messages[i].role === 'assistant' && !(messages[i] as OpenAIMessage).reasoning_content) {
      // Scoped to this conversation: parallel agents on one model never
      // receive each other's reasoning.
      const preservedReasoning = modelReasoningContent.get(scopedKey(modelName, geminiBody)) || '';
      messages[i].reasoning_content = i === lastAssistantIdx && preservedReasoning ? preservedReasoning : '';
    }
  }

  // Models requiring max_completion_tokens instead of max_tokens:
  // - Legacy o-series: o1, o3, o4-mini (any format: o1, o1-mini, openai/o3, etc.)
  // - Legacy gpt-4.1 series: gpt-4.1, 4.1-mini, gpt-4.1-nano (any prefix)
  // - GPT-5.x thinking/pro: gpt-5.4-thinking, gpt-5.5-pro, etc.
  //   (OpenAI unified under GPT-5.x in Feb 2026, deprecated all previous models)
  const lowerName = modelName.toLowerCase();
  const isThinkingModel = /thinking|reasoning/i.test(lowerName);
  const isReasoningModel = /(^|\/|^openai\/)(o1|o3|o4)(-|$|mini|pro)/i.test(lowerName);
  const is41Model = /(^|\/|^openai\/)(gpt-)?4\.1(-|mini|nano)/i.test(lowerName);
  const is5Pro = /(^|\/|^openai\/)(gpt-)?5\.5-pro/i.test(lowerName);
  const is5Thinking = /(^|\/|^openai\/)(gpt-)?5\.4/i.test(lowerName);
  const needsCompletionTokens = isThinkingModel || isReasoningModel || is41Model || is5Pro || is5Thinking;
  const needsNoTemperature = isThinkingModel || isReasoningModel;

  const maxTokens = geminiBody.generationConfig?.maxOutputTokens ?? 4000;
  const payload: OpenAIRequestBody = {
    model: modelName,
    messages,
    ...(needsNoTemperature ? {} : { temperature: geminiBody.generationConfig?.temperature ?? 0.7 }),
    ...(needsCompletionTokens ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
  };

  if (geminiBody.tools && Array.isArray(geminiBody.tools)) {
    const openaiTools = mapGeminiToolsToOpenAI(geminiBody.tools, (geminiBody.systemInstruction?.parts || []).map((p) => p.text || '').join('\n'));
    if (openaiTools.length > 0) payload.tools = openaiTools;
  }

  return payload;
}

// ─── RESPONSE: OpenAI → Gemini ─────────────────────────────────────────────

function parseDSMLToolCalls(text: string): DSMLParsedResult | null {
  try {
    const invokeRegex = /<DSML\|invoke name="([^"]+)">([\s\S]*?)<\/DSML\|invoke>/g;
    const functionCalls: { name: string; args: Record<string, unknown> }[] = [];
    let invokeMatch: RegExpExecArray | null;
    while ((invokeMatch = invokeRegex.exec(text)) !== null) {
      const funcName = invokeMatch[1];
      const paramsBlock = invokeMatch[2];
      const args: Record<string, unknown> = {};
      const paramRegex = /<DSML\|parameter name="([^"]+)"(?: string="([^"]+)")?>([\s\S]*?)<\/DSML\|parameter>/g;
      let paramMatch: RegExpExecArray | null;
      while ((paramMatch = paramRegex.exec(paramsBlock)) !== null) {
        const paramName = paramMatch[1];
        let paramValue: unknown = paramMatch[3].trim();
        const isString = paramMatch[2] === 'true';
        if (!isString) {
          try {
            paramValue = JSON.parse(paramValue as string);
          } catch (e) {
            log.debug('[OpenAI] DSML param parse fallback:', (e as Error).message); /* keep as string */
          }
        }
        args[paramName] = paramValue;
      }
      functionCalls.push({ name: funcName, args });
    }
    if (functionCalls.length === 0) return null;
    log.info(
      `[Proxy] Detected ${functionCalls.length} DSML tool call(s): ${functionCalls.map((f) => f.name).join(', ')}`,
    );
    let cleanText = text;
    cleanText = cleanText.replace(/<DSML\|tool_calls>[\s\S]*?<\/DSML\|tool_calls>/g, '');
    cleanText = cleanText.replace(/<DSML\|invoke name="[^"]+">[\s\S]*?<\/DSML\|invoke>/g, '');
    cleanText = cleanText.trim();
    return { functionCalls, cleanText };
  } catch (e) {
    log.error('[Proxy] Failed to parse DSML tool calls:', e);
    return null;
  }
}

export function mapOpenAIToGemini(openAiRes: OpenAIResponse, modelName: string): GeminiGenerateContentResponse {
  const choice = openAiRes.choices?.[0];

  if (choice?.message?.tool_calls && choice.message.tool_calls.length > 0) {
    const parts: GeminiPart[] = choice.message.tool_calls.map((tc) => {
      const fitted = fitToolCall(tc.function.name, tc.function.arguments);
      const translated = trackTranslatedToolCall(modelName, fitted.name, fitted.args as ToolCallArgs, tc.id);
      return { functionCall: { name: translated.name, args: translated.args as Record<string, unknown>, id: tc.id } };
    });
    return {
      candidates: [{ content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 }],
      usageMetadata: {
        promptTokenCount: openAiRes.usage?.prompt_tokens || 0,
        candidatesTokenCount: openAiRes.usage?.completion_tokens || 0,
        totalTokenCount: openAiRes.usage?.total_tokens || 0,
      },
    };
  }

  const text = choice?.message?.content || '';
  const dsml = parseDSMLToolCalls(text);
  if (dsml && dsml.functionCalls.length > 0) {
    const parts: GeminiPart[] = dsml.functionCalls.map((fc) => {
      const fitted = fitToolCall(fc.name, fc.args);
      const tr = translateToolCallToNative(fitted.name, fitted.args as ToolCallArgs);
      return { functionCall: { name: tr.name, args: tr.args as Record<string, unknown> } };
    });
    if (dsml.cleanText) parts.unshift({ text: dsml.cleanText });
    return {
      candidates: [{ content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 }],
      usageMetadata: {
        promptTokenCount: openAiRes.usage?.prompt_tokens || 0,
        candidatesTokenCount: openAiRes.usage?.completion_tokens || 0,
        totalTokenCount: openAiRes.usage?.total_tokens || 0,
      },
    };
  }

  const reasoning = choice?.message?.reasoning_content || choice?.message?.reasoning || '';
  const parts: GeminiPart[] = [];
  if (reasoning) parts.push({ text: reasoning, thought: true });
  if (text) parts.push({ text });
  const finishReason = choice?.finish_reason === 'stop' ? 'STOP' : 'OTHER';
  return {
    candidates: [{ content: { parts, role: 'model' }, finishReason, index: 0 }],
    usageMetadata: {
      promptTokenCount: openAiRes.usage?.prompt_tokens || 0,
      candidatesTokenCount: openAiRes.usage?.completion_tokens || 0,
      totalTokenCount: openAiRes.usage?.total_tokens || 0,
    },
  };
}

// ─── STREAM CHUNK: OpenAI → Gemini ────────────────────────────────────────

export function mapOpenAIChunkToGemini(
  chunk: OpenAIResponse,
  modelName: string,
  streamKey?: string,
): GeminiCandidate | null {
  const choice = chunk.choices?.[0];
  if (!choice) return null;
  const delta = choice.delta;
  // The caller's per-stream key wins: chunk ids are optional, sometimes
  // change per chunk, and some providers reuse one id for every stream -
  // parallel sub-agents would then share (and corrupt) one tool-call buffer.
  const streamId = streamKey || ((chunk as Record<string, unknown>).id as string) || 'default_stream';

  if (!activeStreamContexts.has(streamId)) {
    activeStreamContexts.set(streamId, { accumulatedText: '', accumulatedReasoning: '', toolCalls: {} });
    touchStateTimestamp(stateTimestamps.streamCtx, streamId);
  }
  const context = activeStreamContexts.get(streamId)!;

  if (delta?.tool_calls && Array.isArray(delta.tool_calls)) {
    for (const tc of delta.tool_calls) {
      const idx = tc.index ?? 0;
      if (!context.toolCalls[idx]) context.toolCalls[idx] = { id: '', name: '', arguments: '' };
      const slot = context.toolCalls[idx];
      if (tc.id) slot.id = tc.id;
      const nm = tc.function?.name;
      // Spec: the name arrives once. Some providers repeat the full name in
      // every delta - never concatenate it into "write_filewrite_file".
      if (nm) slot.name = !slot.name || nm.startsWith(slot.name) ? nm : slot.name === nm ? slot.name : slot.name + nm;
      const a = tc.function?.arguments as unknown;
      if (a && typeof a === 'object') slot.arguments = JSON.stringify(a);
      else if (typeof a === 'string' && a) slot.arguments += a;
    }
  }

  let text = delta?.content || '';
  const reasoning = delta?.reasoning_content || delta?.reasoning || '';
  if (reasoning) {
    context.accumulatedReasoning += reasoning;
    return { content: { parts: [{ text: reasoning, thought: true }], role: 'model' }, finishReason: 'OTHER', index: 0 };
  }
  if (text) context.accumulatedText += text;

  const dsml = parseDSMLToolCalls(context.accumulatedText);
  if (dsml && dsml.functionCalls.length > 0) {
    const parts: GeminiPart[] = dsml.functionCalls.map((fc) => {
      const fitted = fitToolCall(fc.name, fc.args);
      const tr = translateToolCallToNative(fitted.name, fitted.args as ToolCallArgs);
      return { functionCall: { name: tr.name, args: tr.args as Record<string, unknown> } };
    });
    context.accumulatedText = '';
    return { content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 };
  }

  const finishReason = choice.finish_reason;
  if (finishReason === 'stop' || finishReason === 'length') {
    // Check for pending native tool_calls before closing stream
    const pendingToolCalls = Object.values(context.toolCalls).filter((tc) => tc.name);
    if (pendingToolCalls.length > 0) {
      const parts: GeminiPart[] = pendingToolCalls.map((tc) => {
        const fitted = fitToolCall(tc.name, tc.arguments);
        const translated = trackTranslatedToolCall(modelName, fitted.name, fitted.args as ToolCallArgs, tc.id || newCallId());
        return { functionCall: { name: translated.name, args: translated.args as Record<string, unknown>, id: translated.id } };
      });
      activeStreamContexts.delete(streamId);
      if (text) parts.unshift({ text });
      return { content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 };
    }
    // Check for accumulated DSML tool calls
    if (context.accumulatedText) {
      const dsml2 = parseDSMLToolCalls(context.accumulatedText);
      if (dsml2 && dsml2.functionCalls.length > 0) {
        const parts: GeminiPart[] = dsml2.functionCalls.map((fc) => {
          const fitted = fitToolCall(fc.name, fc.args);
          const tr = translateToolCallToNative(fitted.name, fitted.args as ToolCallArgs);
          return { functionCall: { name: tr.name, args: tr.args as Record<string, unknown> } };
        });
        if (dsml2.cleanText) parts.unshift({ text: dsml2.cleanText });
        activeStreamContexts.delete(streamId);
        return { content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 };
      }
    }
    activeStreamContexts.delete(streamId);
    return { content: { parts: text ? [{ text }] : [], role: 'model' }, finishReason: 'STOP', index: 0 };
  }

  // Only emit tool calls when finishReason signals completion (args are fully accumulated)
  if (finishReason === 'tool_calls' || finishReason === 'function_call') {
    const parts: GeminiPart[] = Object.values(context.toolCalls)
      .filter((tc) => tc.name)
      .map((tc) => {
        const fitted = fitToolCall(tc.name, tc.arguments);
        const translated = trackTranslatedToolCall(modelName, fitted.name, fitted.args as ToolCallArgs, tc.id || newCallId());
        return { functionCall: { name: translated.name, args: translated.args as Record<string, unknown>, id: translated.id } };
      });
    activeStreamContexts.delete(streamId);
    if (text) parts.unshift({ text });
    if (parts.length === 0) return { content: { parts: [], role: 'model' }, finishReason: 'STOP', index: 0 };
    return { content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 };
  }

  if (text) {
    return { content: { parts: [{ text }], role: 'model' }, finishReason: 'OTHER', index: 0 };
  }

  return null;
}

/**
 * Emits tool calls still buffered when a stream ends without a
 * finish_reason (some providers just close the connection). Returns null when
 * nothing is pending.
 */
export function flushOpenAIStream(streamId: string, modelName: string): GeminiCandidate | null {
  const context = activeStreamContexts.get(streamId);
  if (!context) return null;
  activeStreamContexts.delete(streamId);
  const pending = Object.values(context.toolCalls).filter((tc) => tc.name);
  if (pending.length === 0) return null;
  const parts: GeminiPart[] = pending.map((tc) => {
    const fitted = fitToolCall(tc.name, tc.arguments);
    const translated = trackTranslatedToolCall(modelName, fitted.name, fitted.args as ToolCallArgs, tc.id || newCallId());
    return { functionCall: { name: translated.name, args: translated.args as Record<string, unknown>, id: translated.id } };
  });
  log.info(`[OpenAI] stream ended without finish_reason - flushed ${parts.length} tool call(s)`);
  return { content: { parts, role: 'model' }, finishReason: 'TOOL_CALL', index: 0 };
}

export { mapGeminiToolsToOpenAI };
