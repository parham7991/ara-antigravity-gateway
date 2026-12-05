import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

vi.mock('../src/platform/log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { fitToolCall, rememberDeclaredTools, clearDeclaredTools } from '../src/gateway/translators/utils';
import { teamOptions, setKnownAgentsProvider, fixTypeName, fixWorkspace } from '../src/gateway/translators/teamTools';
import { mapGeminiToOpenAI, repairToolPairs, mapOpenAIChunkToGemini, type OpenAIMessage } from '../src/gateway/translators/openai';
import { mapAnthropicChunkToGemini, mapGeminiToAnthropic } from '../src/gateway/translators/anthropic';
import { modelReasoningContent } from '../src/gateway/shared';
import {
  acquireLane,
  conversationKey,
  scopedKey,
  teamBegin,
  teamNoteToolCalls,
  teamSnapshot,
  resetTeam,
  newStreamKey,
  laneStats,
} from '../src/gateway/team';
import { installTeamKit, teamKitStatus } from '../src/gateway/customize/teamKit';
import { parseFrontmatter } from '../src/gateway/customize/frontmatter';

const APP_TOOLS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'antigravity-app-tools.json'), 'utf-8'));

beforeEach(() => {
  clearDeclaredTools();
  rememberDeclaredTools(APP_TOOLS);
  teamOptions.sameModel = true;
  setKnownAgentsProvider(() => []);
  resetTeam();
});

// ─── invoke_subagent ──────────────────────────────────────────────────────

describe('invoke_subagent arguments', () => {
  it('maps another dialect onto the declared schema', () => {
    const r = fitToolCall('invoke_subagent', {
      agent_type: 'general-purpose',
      task: 'Write the README in docs/',
      model: 'gpt-5',
      workspace: 'isolated',
    });
    expect(r.args).toEqual({
      TypeName: 'self',
      Prompt: 'Write the README in docs/',
      Role: 'Write the README in docs/',
      Model: 'inherit',
      Workspace: 'branch',
    });
  });

  it('keeps sub-agents on the chat model while the option is on', () => {
    expect(fitToolCall('invoke_subagent', { TypeName: 'self', Role: 'r', Prompt: 'p', Model: 'pro' }).args.Model).toBe('inherit');
    expect(fitToolCall('invoke_subagent', { TypeName: 'self', Role: 'r', Prompt: 'p', Model: 'flash_lite' }).args.Model).toBe('inherit');
  });

  it('with the option off: tier words map to tiers, unknown models are dropped', () => {
    teamOptions.sameModel = false;
    expect(fitToolCall('invoke_subagent', { TypeName: 'self', Role: 'r', Prompt: 'p', Model: 'fast' }).args.Model).toBe('flash');
    expect(fitToolCall('invoke_subagent', { TypeName: 'self', Role: 'r', Prompt: 'p', Model: 'PRO' }).args.Model).toBe('pro');
    expect(fitToolCall('invoke_subagent', { TypeName: 'self', Role: 'r', Prompt: 'p', Model: 'flash-lite' }).args.Model).toBe('flash_lite');
    expect(fitToolCall('invoke_subagent', { TypeName: 'self', Role: 'r', Prompt: 'p', Model: 'claude-opus' }).args).not.toHaveProperty('Model');
  });

  it('a long prompt gives a short role', () => {
    const r = fitToolCall('invoke_subagent', { TypeName: 'self', Prompt: 'Refactor the payment module so that every provider shares one retry policy' });
    expect(r.args.Role).toBe('Refactor the payment module so that');
    expect(String(r.args.Role).length).toBeLessThanOrEqual(48);
  });

  it('missing TypeName becomes self; arguments as a JSON string are parsed', () => {
    const r = fitToolCall('invoke_subagent', JSON.stringify({ Role: 'Tests', Prompt: 'Add tests' }));
    expect(r.args).toEqual({ Role: 'Tests', Prompt: 'Add tests', TypeName: 'self' });
  });

  it('agent names: installed agents win, then built-in roles', () => {
    setKnownAgentsProvider(() => ['frontend-dev', 'worker', 'db-migrator']);
    expect(fixTypeName('Frontend_Dev')).toBe('frontend-dev');
    expect(fixTypeName('frontend')).toBe('frontend-dev'); // unique prefix
    expect(fixTypeName('worker')).toBe('worker'); // a real custom agent is never replaced by "self"
    expect(fixTypeName('db-migrator-agent')).toBe('db-migrator');
    expect(fixTypeName('researcher')).toBe('research');
    expect(fixTypeName('Browser')).toBe('browser');
    expect(fixTypeName('general_purpose')).toBe('self');
    expect(fixTypeName('totally-unknown-thing')).toBe('totally-unknown-thing');
  });

  it('a made-up agent name becomes self, but a name the chat lists is kept', () => {
    setKnownAgentsProvider(() => []);
    clearDeclaredTools();
    rememberDeclaredTools(APP_TOOLS, 'You can start these subagents: code-auditor, research, browser.');
    expect(fixTypeName('file_writer')).toBe('self');
    expect(fixTypeName('code-auditor')).toBe('code-auditor');
    expect(fixTypeName('Code-Auditor')).toBe('Code-Auditor');
    expect(fixTypeName('code')).toBe('self'); // part of a name is not the name
    const r = fitToolCall('invoke_subagent', { TypeName: 'file_writer', Role: 'Write a.txt', Prompt: 'Write a.txt' });
    expect(r.args.TypeName).toBe('self');
    clearDeclaredTools();
    rememberDeclaredTools(APP_TOOLS);
    expect(fixTypeName('file_writer')).toBe('file_writer'); // no system prompt: cannot tell, leave it
  });

  it('workspace words', () => {
    expect(fixWorkspace('current')).toBe('inherit');
    expect(fixWorkspace('Isolated')).toBe('branch');
    expect(fixWorkspace('worktree')).toBe('branch');
    expect(fixWorkspace('shared')).toBe('share');
    expect(fixWorkspace('moon')).toBeUndefined();
    expect(fitToolCall('invoke_subagent', { TypeName: 'self', Role: 'r', Prompt: 'p', Workspace: 'moon' }).args).not.toHaveProperty('Workspace');
  });
});

// ─── swarm / manage_subagents / send_message ──────────────────────────────

describe('swarm, manage_subagents, send_message arguments', () => {
  it('swarm: objects become task strings, empty tasks are removed, action is inferred', () => {
    const r = fitToolCall('swarm', {
      brief: 'Translate the docs',
      tasks: [{ task: 'docs/a.md' }, '', '  docs/b.md ', { role: 'Checker', prompt: 'check links' }],
    });
    expect(r.args).toEqual({ brief: 'Translate the docs', tasks: ['docs/a.md', 'docs/b.md', 'Checker: check links'], action: 'add' });
  });

  it('swarm: a JSON string list, a mismatched n, a model tier and a single "task"', () => {
    const r = fitToolCall('swarm', { action: 'spawn', tasks: '["one","two"]', n: 5, model: 'flash' });
    expect(r.args).toEqual({ action: 'add', tasks: ['one', 'two'] });
    const single = fitToolCall('swarm', { action: 'add', task: 'only one' });
    expect(single.args.tasks).toEqual(['only one']);
  });

  it('swarm: every task empty -> no tasks key at all (Antigravity rejects empty assignments)', () => {
    const r = fitToolCall('swarm', { action: 'add', tasks: ['', '   '] });
    expect(r.args).toEqual({ action: 'add' });
  });

  it('swarm: actions and workspace', () => {
    expect(fitToolCall('swarm', { action: 'stop_all' }).args).toEqual({ action: 'kill', all: true });
    expect(fitToolCall('swarm', { action: 'list' }).args).toEqual({ action: 'status' });
    expect(fitToolCall('swarm', {}).args).toEqual({ action: 'status' });
    expect(fitToolCall('swarm', { action: 'add', tasks: ['x'], workspace: 'Branch' }).args.workspace).toBe('branch');
    expect(fitToolCall('swarm', { action: 'add', tasks: ['x'], workspace: 'nowhere' }).args).not.toHaveProperty('workspace');
  });

  it('manage_subagents', () => {
    expect(fitToolCall('manage_subagents', { action: 'stop all' }).args).toEqual({ Action: 'kill_all' });
    expect(fitToolCall('manage_subagents', { ids: ['a', ' b '] }).args).toEqual({ ConversationIds: ['a', 'b'], Action: 'kill' });
    expect(fitToolCall('manage_subagents', { Action: 'status' }).args).toEqual({ Action: 'list' });
  });

  it('send_message', () => {
    expect(fitToolCall('send_message', { to: ' conv-1 ', content: { need: 'db url' } }).args).toEqual({
      Recipient: 'conv-1',
      Message: '{"need":"db url"}',
    });
  });

  it('an optional value outside its enum is dropped for any tool', () => {
    rememberDeclaredTools([
      { functionDeclarations: [{ name: 'x_tool', parameters: { type: 'OBJECT', properties: { Mode: { type: 'STRING', enum: ['a', 'b'] }, Q: { type: 'STRING' } }, required: ['Q'] } }] },
    ]);
    expect(fitToolCall('x_tool', { Q: 'hi', Mode: 'zzz' }).args).toEqual({ Q: 'hi' });
    expect(fitToolCall('x_tool', { Q: 'hi', Mode: 'B' }).args).toEqual({ Q: 'hi', Mode: 'b' });
  });
});

// ─── Parallel streams never mix ───────────────────────────────────────────

describe('parallel streams', () => {
  it('OpenAI: two streams with the same chunk id stay apart with per-stream keys', () => {
    const k1 = newStreamKey();
    const k2 = newStreamKey();
    expect(k1).not.toBe(k2);
    const start = (id: string) => ({ id: 'same', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name: 'write_file', arguments: '' } }] } }] });
    const part = (s: string) => ({ id: 'same', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: s } }] } }] });
    const end = { id: 'same', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] };
    const a = JSON.stringify({ Path: '/a.ts', Content: 'A' });
    const b = JSON.stringify({ Path: '/b.ts', Content: 'B' });
    mapOpenAIChunkToGemini(start('ca') as never, 'm', k1);
    mapOpenAIChunkToGemini(start('cb') as never, 'm', k2);
    mapOpenAIChunkToGemini(part(a.slice(0, 9)) as never, 'm', k1);
    mapOpenAIChunkToGemini(part(b.slice(0, 5)) as never, 'm', k2);
    mapOpenAIChunkToGemini(part(a.slice(9)) as never, 'm', k1);
    mapOpenAIChunkToGemini(part(b.slice(5)) as never, 'm', k2);
    const ra = mapOpenAIChunkToGemini(end as never, 'm', k1)!;
    const rb = mapOpenAIChunkToGemini(end as never, 'm', k2)!;
    const fa = ra.content.parts[0].functionCall as { id: string; args: Record<string, unknown> };
    const fb = rb.content.parts[0].functionCall as { id: string; args: Record<string, unknown> };
    expect(fa.id).toBe('ca');
    expect(fa.args).toMatchObject({ Path: '/a.ts', Content: 'A' });
    expect(fb.id).toBe('cb');
    expect(fb.args).toMatchObject({ Path: '/b.ts', Content: 'B' });
  });

  it('Anthropic: two interleaved streams on one model stay apart with per-stream keys', () => {
    const k1 = newStreamKey();
    const k2 = newStreamKey();
    const ev = (k: string, e: Record<string, unknown>) => mapAnthropicChunkToGemini(e as never, 'claude', k);
    ev(k1, { type: 'message_start', message: { id: 'm1' } });
    ev(k2, { type: 'message_start', message: { id: 'm2' } });
    ev(k1, { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't1', name: 'read_file' } });
    ev(k2, { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't2', name: 'read_file' } });
    ev(k1, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"Path":"/one"}' } });
    ev(k2, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"Path":"/two"}' } });
    const r1 = ev(k1, { type: 'message_delta', delta: { stop_reason: 'tool_use' } })!;
    const r2 = ev(k2, { type: 'message_delta', delta: { stop_reason: 'tool_use' } })!;
    expect(r1.content.parts[0].functionCall).toMatchObject({ id: 't1', args: { Path: '/one' } });
    expect(r2.content.parts[0].functionCall).toMatchObject({ id: 't2', args: { Path: '/two' } });
  });
});

// ─── Conversation-scoped state ────────────────────────────────────────────

describe('conversation-scoped reasoning', () => {
  const convo = (task: string) => ({
    systemInstruction: { parts: [{ text: 'worker' }] },
    contents: [
      { role: 'user', parts: [{ text: task }] },
      { role: 'model', parts: [{ text: 'working' }] },
      { role: 'user', parts: [{ text: 'continue' }] },
    ],
  });

  it('keys differ per conversation and stay stable across turns', () => {
    const a = convo('task A');
    const b = convo('task B');
    expect(conversationKey(a)).not.toBe(conversationKey(b));
    const aLater = { ...a, contents: [...a.contents, { role: 'model', parts: [{ text: 'more' }] }] };
    expect(conversationKey(aLater)).toBe(conversationKey(a));
  });

  it("one agent's carried reasoning never reaches a parallel agent on the same model", () => {
    const a = convo('task A');
    const b = convo('task B');
    modelReasoningContent.set(scopedKey('deepseek-reasoner', a), 'secret plan of A');
    const forA = mapGeminiToOpenAI(a as never, 'deepseek-reasoner');
    const forB = mapGeminiToOpenAI(b as never, 'deepseek-reasoner');
    expect(forA.messages.find((m) => m.role === 'assistant')!.reasoning_content).toBe('secret plan of A');
    expect(forB.messages.find((m) => m.role === 'assistant')!.reasoning_content).toBe('');
    modelReasoningContent.clear();
  });

  it("an assistant tool-call turn keeps its own thought text as reasoning_content", () => {
    const body = {
      contents: [
        { role: 'user', parts: [{ text: 'go' }] },
        { role: 'model', parts: [{ text: 'plan: split in two', thought: true }, { functionCall: { name: 'read_file', args: { Path: '/a' }, id: 'c1' } }] },
        { role: 'user', parts: [{ functionResponse: { name: 'read_file', id: 'c1', response: { output: 'x' } } }] },
      ],
    };
    const out = mapGeminiToOpenAI(body as never, 'm');
    expect(out.messages[1].reasoning_content).toBe('plan: split in two');
  });
});

// ─── Tool call / result pairing ───────────────────────────────────────────

describe('tool call/result pairing repair', () => {
  const call = (id: string) => ({ id, type: 'function' as const, function: { name: 'invoke_subagent', arguments: '{}' } });

  it('missing results get a placeholder, lost ids pair in order, stray results become text', () => {
    const msgs: OpenAIMessage[] = [
      { role: 'user', content: 'go' },
      { role: 'assistant', content: null, tool_calls: [call('a'), call('b'), call('c')] },
      { role: 'tool', content: 'A', tool_call_id: 'a' },
      { role: 'tool', content: 'lost id', tool_call_id: 'zzz' },
      { role: 'user', content: 'next' },
      { role: 'tool', content: 'orphan', tool_call_id: 'q' },
    ];
    repairToolPairs(msgs);
    expect(msgs.map((m) => [m.role, m.tool_call_id ?? '', m.content])).toEqual([
      ['user', '', 'go'],
      ['assistant', '', null],
      ['tool', 'a', 'A'],
      ['tool', 'b', 'lost id'],
      ['tool', 'c', '(no result - the call was cancelled or did not finish)'],
      ['user', '', 'next'],
      ['user', '', '[Tool result]\norphan'],
    ]);
  });

  it('a clean history is left untouched', () => {
    const msgs: OpenAIMessage[] = [
      { role: 'assistant', content: null, tool_calls: [call('a'), call('b')] },
      { role: 'tool', content: 'A', tool_call_id: 'a' },
      { role: 'tool', content: 'B', tool_call_id: 'b' },
    ];
    const copy = JSON.parse(JSON.stringify(msgs));
    repairToolPairs(msgs);
    expect(msgs).toEqual(copy);
  });

  it('Anthropic: a tool_use without result gets one; text sent with results is kept', () => {
    const out = mapGeminiToAnthropic(
      {
        contents: [
          { role: 'user', parts: [{ text: 'go' }] },
          { role: 'model', parts: [{ functionCall: { name: 'invoke_subagent', args: {}, id: 'u1' } }, { functionCall: { name: 'invoke_subagent', args: {}, id: 'u2' } }] },
          { role: 'user', parts: [{ functionResponse: { name: 'invoke_subagent', id: 'u1', response: { ok: 1 } } }, { text: 'worker 1 finished' }] },
        ],
      } as never,
      'claude-sonnet',
    );
    const last = out.messages[2].content as { type: string; tool_use_id?: string; text?: string }[];
    expect(last.filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id).sort()).toEqual(['u1', 'u2']);
    expect(last.findIndex((b) => b.type === 'text')).toBeGreaterThan(last.map((b) => b.type).lastIndexOf('tool_result'));
    expect(last.find((b) => b.type === 'text')!.text).toBe('worker 1 finished');
  });
});

// ─── Lanes and team activity ──────────────────────────────────────────────

describe('lanes', () => {
  it('limit 2: the third request waits until one finishes', async () => {
    const r1 = await acquireLane('m', 2);
    const r2 = await acquireLane('m', 2);
    let third = false;
    const p3 = acquireLane('m', 2).then((r) => {
      third = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(third).toBe(false);
    expect(laneStats()).toEqual([{ model: 'm', active: 2, waiting: 1 }]);
    r1();
    r1(); // releasing twice is harmless
    const r3 = await p3;
    expect(third).toBe(true);
    expect(laneStats()).toEqual([{ model: 'm', active: 2, waiting: 0 }]);
    r2();
    r3();
    expect(laneStats()).toEqual([]);
  });

  it('no limit never waits; a stuck lane times out instead of blocking forever', async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => acquireLane('free', 0)));
    all.forEach((r) => r());
    const hold = await acquireLane('stuck', 1);
    const t0 = Date.now();
    const late = await acquireLane('stuck', 1, 30);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(25);
    hold();
    late();
  });
});

describe('team activity', () => {
  it('counts agents working at the same time and the work a lead handed out', () => {
    const lead = { contents: [{ role: 'user', parts: [{ text: 'build the shop' }] }] };
    const w1 = { contents: [{ role: 'user', parts: [{ text: 'cart page' }] }] };
    const w2 = { contents: [{ role: 'user', parts: [{ text: 'checkout API' }] }] };
    const endLead = teamBegin(lead, 'Free Elite');
    teamNoteToolCalls(lead, ['invoke_subagent', 'invoke_subagent', 'read_file']);
    endLead();
    const e1 = teamBegin(w1, 'Free Elite');
    const e2 = teamBegin(w2, 'Free Elite');
    let snap = teamSnapshot();
    expect(snap.workingNow).toBe(2);
    expect(snap.agents).toHaveLength(3);
    const l = snap.agents.find((a) => a.label === 'build the shop')!;
    expect(l.delegations).toBe(2);
    expect(l.toolCalls).toBe(3);
    e1();
    e1();
    e2();
    snap = teamSnapshot();
    expect(snap.workingNow).toBe(0);
  });
});

// ─── Team kit ─────────────────────────────────────────────────────────────

describe('team kit', () => {
  let ws = '';
  beforeEach(() => {
    ws = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-team-'));
  });
  afterEach(() => fs.rmSync(ws, { recursive: true, force: true }));

  it('installs lead, worker, reviewer and the skill; never overwrites', () => {
    const t = { scope: 'workspace' as const, workspace: ws };
    expect(teamKitStatus(t).installed).toEqual([]);
    const r = installTeamKit(t);
    expect(r.created).toEqual(['parallel-team', 'team-lead', 'worker', 'reviewer']);
    const lead = parseFrontmatter(fs.readFileSync(path.join(ws, '.agents', 'agents', 'team-lead.md'), 'utf8'));
    expect(lead.data).toMatchObject({ name: 'team-lead', model: 'inherit', mainAgent: true, subagent: false });
    expect(lead.data.skills).toEqual(['parallel-team']);
    expect(lead.data).not.toHaveProperty('tools'); // no pinned tool list -> nothing can hang
    const worker = parseFrontmatter(fs.readFileSync(path.join(ws, '.agents', 'agents', 'worker.md'), 'utf8'));
    expect(worker.data).toMatchObject({ mainAgent: false, subagent: true });
    const skill = parseFrontmatter(fs.readFileSync(path.join(ws, '.agents', 'skills', 'parallel-team', 'SKILL.md'), 'utf8'));
    expect(skill.data.name).toBe('parallel-team');
    expect(String(skill.data.description).length).toBeLessThan(1024);
    expect(skill.body.split('\n').length).toBeLessThan(500);

    fs.writeFileSync(path.join(ws, '.agents', 'agents', 'worker.md'), 'mine');
    const again = installTeamKit(t);
    expect(again.created).toEqual([]);
    expect(again.skipped).toEqual(['parallel-team', 'team-lead', 'worker', 'reviewer']);
    expect(fs.readFileSync(path.join(ws, '.agents', 'agents', 'worker.md'), 'utf8')).toBe('mine');
    expect(teamKitStatus(t).missing).toEqual([]);
  });
});
