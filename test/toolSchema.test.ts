import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  clearDeclaredTools,
  fitToolCall,
  getDeclaredTool,
  parseToolArguments,
  rememberDeclaredTools,
  resolveToolName,
  sanitizeSchema,
  translateToolCallToNative,
} from '../src/gateway/translators/utils';
import { mapGeminiToOpenAI, mapOpenAIChunkToGemini, mapOpenAIToGemini, flushOpenAIStream } from '../src/gateway/translators/openai';
import { mapAnthropicChunkToGemini, mapGeminiToAnthropic } from '../src/gateway/translators/anthropic';

// Real tool declarations sent by the current Antigravity app (descriptions removed).
const APP_TOOLS = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'antigravity-app-tools.json'), 'utf-8'),
) as { functionDeclarations: { name: string; parameters: Record<string, unknown> }[] }[];
const DECLS = APP_TOOLS[0].functionDeclarations;

type Json = Record<string, unknown>;

/** Mirrors the IDE's validation: required keys, no unknown keys, primitive types. */
function validate(name: string, args: Json): string[] {
  const decl = DECLS.find((d) => d.name === name);
  if (!decl) return [`unknown tool ${name}`];
  const p = decl.parameters as { properties?: Record<string, { type?: string }>; required?: string[]; additionalProperties?: boolean };
  const props = p.properties || {};
  const errors: string[] = [];
  for (const r of p.required || []) if (!(r in args)) errors.push(`missing ${r}`);
  for (const [k, v] of Object.entries(args)) {
    const def = props[k];
    if (!def) {
      if (p.additionalProperties !== true) errors.push(`unknown ${k}`);
      continue;
    }
    const t = (def.type || '').toLowerCase();
    const ok =
      !t ||
      (t === 'string' && typeof v === 'string') ||
      (t === 'integer' && Number.isInteger(v)) ||
      (t === 'number' && typeof v === 'number') ||
      (t === 'boolean' && typeof v === 'boolean') ||
      (t === 'array' && Array.isArray(v)) ||
      (t === 'object' && v !== null && typeof v === 'object' && !Array.isArray(v));
    if (!ok) errors.push(`${k} should be ${t}, got ${JSON.stringify(v)}`);
  }
  return errors;
}

const CONF = 'server {\n    listen 443 ssl http2;\n    server_name agent.eoeo.ir;\n    proxy_set_header Connection "upgrade";\n}\n';

describe('tool calls are fitted to the schema the IDE declared (real app schema)', () => {
  beforeEach(() => {
    clearDeclaredTools();
    rememberDeclaredTools(APP_TOOLS);
  });

  it('loads all 23 declared tools', () => {
    expect(DECLS.length).toBe(23);
    for (const d of DECLS) expect(getDeclaredTool(d.name)).toBeDefined();
  });

  // Every failure seen in the call logs on 2026-12-01/02.
  it.each([
    ['write_file', { Path: 'E:\\AI\\scratch\\eoeo_agent.conf', Content: CONF }],
    ['read_file', { Path: 'E:\\AI\\ANTI\\OFFL\\main.py' }],
    ['manage_task', { Action: 'status', TaskId: 'task-1.2' }],
    ['update_focus', { focus: 'Fix nginx config in /etc/nginx/sites-available/agent.conf' }],
  ])('real failure case %s now validates', (name, args) => {
    const out = fitToolCall(name, args);
    expect(out.name).toBe(name);
    expect(validate(name, out.args)).toEqual([]);
    expect(out.args).not.toHaveProperty('AbsolutePath');
  });

  it('keeps write_file content and path intact, sets Overwrite so existing files are replaced', () => {
    const out = fitToolCall('write_file', { Path: 'E:\\a.conf', Content: CONF });
    expect(out.args).toEqual({ Path: 'E:\\a.conf', Content: CONF, Overwrite: true });
    const app = fitToolCall('write_file', { Path: 'E:\\a.log', Content: 'x', Append: true });
    expect(app.args).not.toHaveProperty('Overwrite');
  });

  it.each([
    ['write_file', { AbsolutePath: 'E:\\a.conf', CodeContent: CONF }],
    ['write_file', { file_path: 'E:\\a.conf', content: CONF, overwrite: 'true' }],
    ['write_file', { TargetFile: 'E:\\a.conf', text: CONF }],
    ['write_file', { filename: 'E:\\a.conf', Content: CONF, junk: 1, Cwd: 'E:\\' }],
    ['read_file', { AbsolutePath: '/x/y.ts', StartLine: '10', EndLine: '20' }],
    ['read_file', { file: '/x/y.ts', start_line: 1, end_line: 5 }],
    ['edit_file', { TargetFile: '/x.ts', TargetContent: 'a', ReplacementContent: 'b' }],
    ['edit_file', { path: '/x.ts', old_string: 'a', new_string: 'b' }],
    ['run_command', { CommandLine: 'npm test' }],
    ['run_command', { command: 'dir', Cwd: 'E:\\AI', WaitMsBeforeAsync: '3000', IsDaemon: 'false' }],
    ['search_web', { q: 'nginx websocket proxy' }],
    ['manage_task', { Action: 'STATUS', TaskId: 7 }],
    ['manage_subagents', { Action: 'list', ConversationIds: 'abc' }],
    ['search_marketplace', { queries: '["nginx"]', limit: '5' }],
    ['schedule', { Prompt: 'check', DurationSeconds: '60', ExactTiming: 'yes' }],
    ['send_message', { Recipient: 'main', Message: 'done' }],
    ['call_mcp_tool', { ServerName: 's', ToolName: 't', Arguments: { a: 1 } }],
    ['list_plugin_accounts', { anything: 'x' }],
    ['update_steps', { steps: [{ title: 'a' }] }],
    ['invoke_subagent', { TypeName: 'coder', Role: 'dev', Prompt: 'go' }],
  ])('%s %j validates after fitting', (name, args) => {
    const out = fitToolCall(name, args);
    expect(validate(out.name, out.args)).toEqual([]);
  });

  it('maps argument dialects to the declared names', () => {
    expect(fitToolCall('edit_file', { path: '/x.ts', old_string: 'a', new_string: 'b' }).args).toEqual({
      Path: '/x.ts',
      Target: 'a',
      Replacement: 'b',
    });
    expect(fitToolCall('read_file', { file: '/y', StartLine: '3' }).args).toEqual({ Path: '/y', StartLine: 3 });
    expect(fitToolCall('manage_task', { Action: 'STATUS' }).args.Action).toBe('status'); // enum case
  });

  it('fills required run_command fields the model forgot', () => {
    const out = fitToolCall('run_command', { CommandLine: 'git status --short' });
    expect(out.args.toolSummary).toBe('Run git status --short');
    expect(out.args.WaitMsBeforeAsync).toBe(5000);
  });

  it('never uses file content as the path', () => {
    const out = fitToolCall('write_file', { text: CONF, filename: 'E:\\a.conf' });
    expect(out.args.Path).toBe('E:\\a.conf');
    expect(out.args.Content).toBe(CONF);
    const noPath = fitToolCall('write_file', { Content: CONF });
    expect(noPath.args.Path).toBeUndefined(); // reported, not invented from the content
  });

  it('resolves tool names from other agent dialects to the declared tools', () => {
    expect(resolveToolName('view_file')).toBe('read_file');
    expect(resolveToolName('write_to_file')).toBe('write_file');
    expect(resolveToolName('replace_file_content')).toBe('edit_file');
    expect(resolveToolName('functions.write_file')).toBe('write_file');
    expect(resolveToolName('default_api:run_command')).toBe('run_command');
    expect(resolveToolName('Read_File')).toBe('read_file');
    expect(resolveToolName('bash')).toBe('run_command');
    expect(resolveToolName('totally_unknown')).toBe('totally_unknown');
    const vf = fitToolCall('view_file', { AbsolutePath: '/a.ts' });
    expect(vf).toEqual({ name: 'read_file', args: { Path: '/a.ts' } });
  });

  it('leaves run_command untouched when the IDE runs shell commands itself', () => {
    for (const cmd of ['ls src', 'cat /p/a.txt', 'grep -r foo .', 'echo "a b" > /p/b.txt']) {
      expect(translateToolCallToNative('run_command', { CommandLine: cmd, Cwd: '/p' }).name).toBe('run_command');
    }
  });

  it('does not touch tools the IDE did not declare', () => {
    expect(fitToolCall('mystery_tool', { path: 'a.b', x: 1 }).args).toEqual({ path: 'a.b', x: 1 });
  });
});

describe('legacy builds without a schema keep the old behaviour', () => {
  beforeEach(() => clearDeclaredTools());
  it('maps path to AbsolutePath for known file tools', () => {
    expect(fitToolCall('write_file', { path: 'E:\\a.conf', Content: 'x' }).args.AbsolutePath).toBe('E:\\a.conf');
  });
  it('never adds AbsolutePath to unrelated tools', () => {
    expect(fitToolCall('update_focus', { focus: 'edit /etc/a.conf' }).args).toEqual({ focus: 'edit /etc/a.conf' });
  });
  it('still translates shell commands when no schema is known', () => {
    expect(translateToolCallToNative('run_command', { CommandLine: 'cat a.txt', Cwd: '/p' }).name).toBe('view_file');
  });
});

describe('tool argument parsing', () => {
  it.each([
    ['{"Path":"/a"}', { Path: '/a' }],
    ['{}{"Path":"/a"}', { Path: '/a' }],
    ['"{\\"Path\\":\\"/a\\"}"', { Path: '/a' }],
    ['```json\n{"Path":"/a"}\n```', { Path: '/a' }],
    ['{"Content":"line1\nline2"}', { Content: 'line1\nline2' }],
    ['{"Path":"/a","Content":"abc', { Path: '/a', Content: 'abc' }],
    ['', {}],
  ])('%j', (raw, expected) => {
    expect(parseToolArguments(raw)).toEqual(expected);
  });
});

describe('request schema sent to OpenAI-compatible providers', () => {
  it('numeric keywords are numbers and every type is lowercase, at any depth', () => {
    const body = mapGeminiToOpenAI({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }], tools: structuredClone(APP_TOOLS) } as never, 'm');
    const s = JSON.stringify(body.tools);
    expect(s).not.toMatch(/"(minLength|maxLength|minItems|maxItems|minimum|maximum)":"/);
    expect(s).not.toMatch(/"type":"[A-Z]/);
    expect(body.tools!.length).toBe(23);
    for (const t of body.tools!) {
      expect((t.function.parameters as Json).type).toBe('object');
    }
  });

  it('sanitizeSchema handles nested items, anyOf and nullable', () => {
    const node: Json = {
      type: 'OBJECT',
      properties: {
        a: { type: 'ARRAY', minItems: '1', items: { type: 'OBJECT', properties: { b: { type: 'STRING', minLength: '2' } } } },
        c: { anyOf: [{ type: 'INTEGER', maximum: '5' }, { type: 'NULL' }] },
        d: { type: 'STRING', nullable: true },
      },
    };
    sanitizeSchema(node);
    expect(node).toEqual({
      type: 'object',
      properties: {
        a: { type: 'array', minItems: 1, items: { type: 'object', properties: { b: { type: 'string', minLength: 2 } } } },
        c: { anyOf: [{ type: 'integer', maximum: 5 }, { type: 'null' }] },
        d: { type: ['string', 'null'] },
      },
    });
  });

  it('pairs tool results with the right call ids even when the IDE omits ids', () => {
    const body = mapGeminiToOpenAI(
      {
        contents: [
          { role: 'user', parts: [{ text: 'go' }] },
          {
            role: 'model',
            parts: [
              { functionCall: { name: 'read_file', args: { Path: '/a' }, id: 'id-a' } },
              { functionCall: { name: 'read_file', args: { Path: '/b' }, id: 'id-b' } },
            ],
          },
          {
            role: 'user',
            parts: [
              { functionResponse: { name: 'read_file', response: { output: 'A' } } },
              { functionResponse: { name: 'read_file', response: { output: 'B' } } },
            ],
          },
        ],
        tools: structuredClone(APP_TOOLS),
      } as never,
      'pair-model',
    );
    const toolMsgs = body.messages.filter((m) => m.role === 'tool') as { tool_call_id: string }[];
    expect(toolMsgs.map((m) => m.tool_call_id)).toEqual(['id-a', 'id-b']);
  });
});

describe('OpenAI responses and streams', () => {
  beforeEach(() => {
    clearDeclaredTools();
    rememberDeclaredTools(APP_TOOLS);
  });

  const call = (name: string, args: unknown, id = 'c1') => ({
    id,
    type: 'function',
    function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
  });

  it('non-stream: the exact response that looped yesterday is now valid', () => {
    const r = mapOpenAIToGemini(
      { choices: [{ message: { role: 'assistant', content: '', tool_calls: [call('write_file', { Path: 'E:\\x.conf', Content: CONF })] } }] } as never,
      'm',
    ) as { candidates: { content: { parts: { functionCall: { name: string; args: Json } }[] } }[] };
    const fc = r.candidates[0].content.parts[0].functionCall;
    expect(fc.name).toBe('write_file');
    expect(validate(fc.name, fc.args)).toEqual([]);
  });

  it('stream: repeated names, "{}"-prefixed args and split chunks', () => {
    const id = 's-' + Math.random();
    const chunks = [
      { id, choices: [{ delta: { tool_calls: [{ index: 0, id: 'c9', function: { name: 'write_file', arguments: '{}' } }] } }] },
      { id, choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'write_file', arguments: '{"Path":"E:\\\\a.conf",' } }] } }] },
      { id, choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"Content":"x"}' } }] } }] },
      { id, choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    ];
    let last: unknown = null;
    for (const c of chunks) last = mapOpenAIChunkToGemini(c as never, 'm') ?? last;
    const fc = (last as { content: { parts: { functionCall: { name: string; args: Json } }[] } }).content.parts[0].functionCall;
    expect(fc.name).toBe('write_file');
    expect(fc.args).toEqual({ Path: 'E:\\a.conf', Content: 'x', Overwrite: true });
  });

  it('stream: a tool without arguments is not lost when the model ends with "stop"', () => {
    const id = 's-' + Math.random();
    mapOpenAIChunkToGemini({ id, choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'list_plugin_accounts' } }] } }] } as never, 'm');
    const end = mapOpenAIChunkToGemini({ id, choices: [{ delta: {}, finish_reason: 'stop' }] } as never, 'm') as {
      finishReason: string;
      content: { parts: { functionCall: { name: string } }[] };
    };
    expect(end.finishReason).toBe('TOOL_CALL');
    expect(end.content.parts[0].functionCall.name).toBe('list_plugin_accounts');
  });

  it('stream: tool calls are flushed when the provider closes without finish_reason', () => {
    const id = 's-' + Math.random();
    mapOpenAIChunkToGemini(
      { id, choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_file', arguments: '{"Path":"/a"}' } }] } }] } as never,
      'm',
    );
    const flushed = flushOpenAIStream(id, 'm') as { content: { parts: { functionCall: { args: Json } }[] } };
    expect(flushed.content.parts[0].functionCall.args).toEqual({ Path: '/a' });
    expect(flushOpenAIStream(id, 'm')).toBeNull();
  });
});

describe('Anthropic streams', () => {
  beforeEach(() => {
    clearDeclaredTools();
    rememberDeclaredTools(APP_TOOLS);
  });

  it('collects input_json_delta arguments (they were always empty before)', () => {
    const m = 'claude-x';
    const ev = (e: Json) => mapAnthropicChunkToGemini(e as never, m);
    ev({ type: 'message_start', message: { id: 'msg_1' } });
    ev({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu_1', name: 'edit_file' } });
    ev({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"Path":"/a.ts","Tar' } });
    ev({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: 'get":"x","Replacement":"y"}' } });
    const out = ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' } }) as {
      content: { parts: { functionCall: { name: string; args: Json; id: string } }[] };
    };
    const fc = out.content.parts[0].functionCall;
    expect(fc).toEqual({ name: 'edit_file', args: { Path: '/a.ts', Target: 'x', Replacement: 'y' }, id: 'tu_1' });
  });

  it('request: Anthropic tool schema is sanitized too', () => {
    const body = mapGeminiToAnthropic({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }], tools: structuredClone(APP_TOOLS) } as never, 'claude-x');
    const s = JSON.stringify(body.tools);
    expect(s).not.toMatch(/"(minLength|minItems|maxItems)":"/);
    expect(s).not.toMatch(/"type":"[A-Z]/);
  });
});

describe('fuzz: every declared tool survives common model mistakes', () => {
  beforeEach(() => {
    clearDeclaredTools();
    rememberDeclaredTools(APP_TOOLS);
  });

  const sample = (t: string | undefined, en?: unknown[]): unknown => {
    if (en && en.length) return en[0];
    switch ((t || '').toLowerCase()) {
      case 'integer':
        return 7;
      case 'number':
        return 1.5;
      case 'boolean':
        return true;
      case 'array':
        return [];
      case 'object':
        return {};
      default:
        return 'value-1';
    }
  };
  const snake = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();

  const mutations: [string, (args: Json, types: Record<string, string | undefined>) => Json][] = [
    ['valid', (a) => a],
    ['numbers and booleans as strings', (a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === 'number' || typeof v === 'boolean' ? String(v) : v]))],
    ['snake_case keys', (a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [snake(k), v]))],
    ['lowercase keys', (a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k.toLowerCase(), v]))],
    ['extra junk keys', (a) => ({ ...a, Cwd: '/x', AbsolutePath: '/y.txt', reasoning: 'because' })],
    ['null optional values', (a) => ({ ...a, __n: null })],
  ];

  for (const decl of DECLS) {
    for (const [label, mutate] of mutations) {
      it(`${decl.name}: ${label}`, () => {
        const p = decl.parameters as { properties?: Record<string, { type?: string; enum?: unknown[] }> };
        const props = p.properties || {};
        const types = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v.type]));
        const valid: Json = {};
        for (const [k, v] of Object.entries(props)) valid[k] = sample(v.type, v.enum);
        const out = fitToolCall(decl.name, mutate(valid, types));
        expect(out.name).toBe(decl.name);
        expect(validate(decl.name, out.args)).toEqual([]);
      });
    }
  }
});

describe('schema isolation and IDE rules', () => {
  it('Append and Overwrite are never both true', () => {
    clearDeclaredTools();
    rememberDeclaredTools(APP_TOOLS);
    const out = fitToolCall('write_file', { Path: '/a', Content: 'x', Append: true, Overwrite: true });
    expect(out.args).toEqual({ Path: '/a', Content: 'x', Append: true });
  });

  it('each request keeps its own tool schema across async callbacks', async () => {
    clearDeclaredTools();
    const other = [{ functionDeclarations: [{ name: 'Write', parameters: { type: 'OBJECT', properties: { file_path: { type: 'STRING' }, content: { type: 'STRING' } }, required: ['file_path', 'content'] } }] }];
    const run = (tools: unknown, name: string, args: Json) =>
      new Promise<{ name: string; args: Json }>((resolve) => {
        setImmediate(() => {
          rememberDeclaredTools(tools as never);
          setTimeout(() => resolve(fitToolCall(name, args)), 5);
        });
      });
    const [app, cc] = await Promise.all([
      run(APP_TOOLS, 'write_file', { path: '/a', content: 'x' }),
      run(other, 'Write', { path: '/a', text: 'x' }),
    ]);
    expect(app).toEqual({ name: 'write_file', args: { Path: '/a', Content: 'x', Overwrite: true } });
    expect(cc).toEqual({ name: 'Write', args: { file_path: '/a', content: 'x' } });
  });
});
