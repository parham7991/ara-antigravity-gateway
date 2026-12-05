/**
 * Reads an Antigravity chat log (brain/<id>/.system_generated/logs/
 * transcript.jsonl) into a short summary and a readable chat file.
 *
 * Everything is plain text extraction - no model call - so it is instant,
 * free and works offline. Unknown lines are skipped; the format differs a
 * little between Antigravity builds, so every field is read defensively.
 */

export interface ChatDigest {
  title: string;
  userMessages: { ts: string; text: string }[];
  lastAnswer: string;
  files: string[];
  commands: string[];
  toolCalls: number;
  models: string[];
  first: string;
  last: string;
}

const FILE_TOOLS = new Set(['write_to_file', 'replace_file_content', 'multi_replace_file_content', 'write_file', 'edit_file', 'create_file']);

function str(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v == null) return '';
  try {
    return JSON.stringify(v);
  } catch {
    return '';
  }
}

/** Args are often JSON inside JSON; decode a quoted string once more. */
function unq(v: unknown): unknown {
  if (typeof v === 'string' && v.length > 1 && v[0] === '"' && v[v.length - 1] === '"') {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  return v;
}

export function oneLine(s: string, max: number): string {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/** The user's own words: Antigravity wraps them with metadata tags. */
export function userWords(content: unknown): string {
  let t = str(content);
  const m = t.match(/<USER_REQUEST>([\s\S]*?)(<\/USER_REQUEST>|$)/);
  if (m) t = m[1];
  t = t.replace(/<ADDITIONAL_METADATA>[\s\S]*?(<\/ADDITIONAL_METADATA>|$)/g, '');
  return t.trim();
}

interface ToolCallLike {
  name?: string;
  function?: { name?: string; arguments?: unknown };
  args?: unknown;
  arguments?: unknown;
}

function toolArgs(tc: ToolCallLike): Record<string, unknown> {
  let a: unknown = tc.args ?? tc.arguments ?? tc.function?.arguments ?? {};
  if (typeof a === 'string') {
    try {
      a = JSON.parse(a);
    } catch {
      a = { raw: a };
    }
  }
  if (!a || typeof a !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a as Record<string, unknown>)) out[k] = unq(v);
  return out;
}

/** Parses transcript.jsonl text. */
export function digestTranscript(jsonl: string): ChatDigest {
  const d: ChatDigest = { title: '', userMessages: [], lastAnswer: '', files: [], commands: [], toolCalls: 0, models: [], first: '', last: '' };
  for (const line of jsonl.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let e: Record<string, unknown>;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!e || typeof e !== 'object') continue;
    const ts = str(e.created_at || e.createdAt || e.timestamp || '');
    if (ts) {
      if (!d.first) d.first = ts;
      d.last = ts;
    }
    const type = str(e.type).toUpperCase();
    const role = str(e.role).toLowerCase();
    const source = str(e.source).toUpperCase();
    if (type === 'USER_INPUT' || (!type && role === 'user')) {
      if (source && !source.startsWith('USER')) continue; // task / system inputs
      const text = userWords(e.content ?? e.text);
      if (text) {
        d.userMessages.push({ ts, text });
        if (!d.title) d.title = oneLine(text, 90);
      }
    } else if (type === 'PLANNER_RESPONSE' || (!type && (role === 'assistant' || role === 'model'))) {
      const model = str(e.model);
      if (model && !d.models.includes(model)) d.models.push(model);
      const text = e.content ?? e.response ?? e.text;
      if (typeof text === 'string' && text.trim()) d.lastAnswer = text.trim();
      const calls = (Array.isArray(e.tool_calls) ? e.tool_calls : Array.isArray(e.toolCalls) ? e.toolCalls : []) as ToolCallLike[];
      for (const tc of calls) {
        d.toolCalls++;
        const name = tc.name || tc.function?.name || '';
        const a = toolArgs(tc);
        if (name === 'run_command' && a.CommandLine) d.commands.push(oneLine(str(a.CommandLine), 200));
        if (FILE_TOOLS.has(name)) {
          const f = str(a.TargetFile || a.Path || a.AbsolutePath || a.path || '');
          if (f) {
            const i = d.files.indexOf(f);
            if (i >= 0) d.files.splice(i, 1);
            d.files.push(f);
          }
        }
      }
    }
  }
  return d;
}

const day = (ts: string): string => (ts ? ts.replace('T', ' ').slice(0, 16) : '');

/** Markdown summary kept next to the backup (also what new chats are told). */
export function summaryMarkdown(d: ChatDigest, meta: { id: string; workspace?: string }): string {
  const L: string[] = [];
  L.push(`# ${d.title || 'Chat ' + meta.id}`);
  L.push('');
  L.push(`- Chat id: ${meta.id}`);
  if (meta.workspace) L.push(`- Project: ${meta.workspace}`);
  if (d.first) L.push(`- Time: ${day(d.first)} → ${day(d.last)} UTC`);
  if (d.models.length) L.push(`- Models: ${d.models.join(', ')}`);
  L.push(`- Messages from the user: ${d.userMessages.length} · tool calls: ${d.toolCalls}`);
  L.push('');
  L.push('## What the user asked');
  const asks = d.userMessages.length > 6 ? [d.userMessages[0], ...d.userMessages.slice(-5)] : d.userMessages;
  for (const m of asks) L.push(`- [${day(m.ts)}] ${oneLine(m.text, 400)}`);
  if (d.files.length) {
    L.push('');
    L.push('## Files changed');
    for (const f of d.files.slice(-25)) L.push(`- ${f}`);
  }
  if (d.commands.length) {
    L.push('');
    L.push('## Last commands');
    for (const c of d.commands.slice(-10)) L.push(`- \`${c.replace(/`/g, "'")}\``);
  }
  if (d.lastAnswer) {
    L.push('');
    L.push('## Last answer');
    L.push(d.lastAnswer.length > 1500 ? d.lastAnswer.slice(0, 1500) + '…' : d.lastAnswer);
  }
  return L.join('\n') + '\n';
}

/** Full readable chat: every user message, every answer, one line per tool call. */
export function chatMarkdown(jsonl: string, title: string): string {
  const L: string[] = [`# ${title}`, ''];
  for (const line of jsonl.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let e: Record<string, unknown>;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = day(str(e.created_at || e.createdAt || ''));
    const type = str(e.type).toUpperCase();
    const source = str(e.source).toUpperCase();
    if (type === 'USER_INPUT') {
      const t = userWords(e.content);
      if (t) L.push('', `### ${source && !source.startsWith('USER') ? 'Task' : 'User'} · ${ts}`, '', t, '');
    } else if (type === 'PLANNER_RESPONSE') {
      const t = e.content ?? e.response ?? e.text;
      if (typeof t === 'string' && t.trim()) L.push(`**Agent · ${ts}:** ${t.trim()}`, '');
      const calls = (Array.isArray(e.tool_calls) ? e.tool_calls : []) as ToolCallLike[];
      for (const tc of calls) {
        const name = tc.name || tc.function?.name || 'tool';
        const a = toolArgs(tc);
        const what = name === 'run_command' ? str(a.CommandLine) : str(a.TargetFile || a.AbsolutePath || a.Path || a.Url || a.Query || '') || oneLine(str(a), 160);
        L.push(`- \`${name}\` ${oneLine(what, 240)}`);
      }
    }
  }
  return L.join('\n') + '\n';
}

/** Short note for a new chat about earlier chats in the same project. */
export function startNote(items: { digest: ChatDigest; updated: number }[], maxChars = 2500): string {
  if (!items.length) return '';
  const L: string[] = [
    'Notes from earlier chats in this project, saved by ARA. Use them as background; check the files before relying on details.',
  ];
  for (const { digest: d, updated } of items) {
    L.push('');
    L.push(`• "${d.title || 'untitled'}" (${new Date(updated).toISOString().slice(0, 16).replace('T', ' ')} UTC)`);
    for (const m of d.userMessages.slice(-3)) L.push(`  - asked: ${oneLine(m.text, 220)}`);
    if (d.files.length) L.push(`  - files changed: ${d.files.slice(-8).join(', ')}`);
    if (d.lastAnswer) L.push(`  - last answer: ${oneLine(d.lastAnswer, 450)}`);
  }
  const text = L.join('\n');
  return text.length > maxChars ? text.slice(0, maxChars - 1) + '…' : text;
}
