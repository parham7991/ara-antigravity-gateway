/**
 * Loop guard: stop an agent that repeats the same tool call and gets the
 * same answer every time.
 *
 * Seen in real chats: a model polls manage_task "status" every few seconds
 * ("Status: RUNNING" forever), re-reads the same file, or retries the same
 * failing command - dozens of turns, each one re-sending the whole history.
 * Antigravity's own prompt says "do not poll", but weaker models ignore it.
 *
 * When the newest calls are the same tool with the same arguments and the
 * same result (timestamps ignored), a short note is added to the
 * instructions for that turn. The body is never mutated; nothing happens
 * for normal chats.
 */

interface Part {
  text?: unknown;
  thought?: unknown;
  functionCall?: { name?: unknown; args?: unknown };
  functionResponse?: { name?: unknown; response?: unknown };
}
interface Content {
  role?: string;
  parts?: Part[];
}
interface BodyLike {
  systemInstruction?: { parts?: { text?: unknown }[] };
  contents?: Content[];
}

export const LOOP_DEFAULTS = {
  /** Same call + same result this many times in a row counts as a loop. */
  repeats: 3,
};

export interface LoopInfo {
  name: string;
  count: number;
  polling: boolean;
}

// Timestamps, durations and ids change on every call even when nothing else does.
function normalize(v: unknown): string {
  let s: string;
  try {
    s = typeof v === 'string' ? v : JSON.stringify(v) ?? '';
  } catch {
    s = String(v);
  }
  return s
    .replace(/(Created|Completed|Started|Finished) At:[^\\\n"]*/gi, '')
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/g, 'T')
    .replace(/\b\d+(?:\.\d+)?\s?(?:ms|s|sec|seconds)\b/gi, 'D')
    .slice(0, 4000);
}

/** The newest run of identical tool calls with identical results, if it is long enough. */
export function detectLoop(body: unknown, repeats = LOOP_DEFAULTS.repeats): LoopInfo | null {
  const contents = ((body || {}) as BodyLike).contents;
  if (!Array.isArray(contents) || contents.length < repeats * 2) return null;
  // Walk back over (model call, tool result) pairs.
  const steps: { key: string; result: string; name: string }[] = [];
  for (let i = contents.length - 1; i >= 1 && steps.length < 12; i--) {
    const res = contents[i];
    const call = contents[i - 1];
    if (!res || !call || call.role !== 'model' || !Array.isArray(res.parts) || !Array.isArray(call.parts)) break;
    const calls = call.parts.filter((p) => p && p.functionCall);
    const results = res.parts.filter((p) => p && p.functionResponse);
    if (calls.length !== 1 || results.length !== 1) break; // parallel calls or plain text: not a simple loop
    const fc = calls[0].functionCall!;
    const name = typeof fc.name === 'string' ? fc.name : '';
    steps.push({ name, key: name + '|' + normalize(fc.args), result: normalize(results[0].functionResponse!.response) });
    i--; // consumed a pair
  }
  if (steps.length < repeats) return null;
  let count = 1;
  while (count < steps.length && steps[count].key === steps[0].key && steps[count].result === steps[0].result) count++;
  if (count < repeats) return null;
  const polling = /manage_task|manage_subagents|command_status|read_terminal|status/i.test(steps[0].key) || /RUNNING|IN_PROGRESS|pending/i.test(steps[0].result);
  return { name: steps[0].name, count, polling };
}

export function loopNote(l: LoopInfo, paused: boolean): string {
  const what = l.polling
    ? 'You are polling for a status that does not change. Antigravity notifies you automatically when a task or sub-agent finishes, so do not check it again.' +
      (paused ? ` ${l.name} is paused for this turn.` : '') +
      ' Do other useful work now (for example read the task log once), or end your turn and wait.'
    : 'Repeating it will give the same result. Stop and change approach: read the result carefully, try a different command or tool, or tell the user exactly what is blocking you.';
  return `[ARA loop guard] You called ${l.name} ${l.count} times in a row with the same arguments and got the same result. ${what}`;
}

/**
 * Adds the loop note to the newest tool result (where models actually read
 * it; a note in a 50k-token system prompt is ignored) and, for status
 * polling, hides the polled tool for this one turn - tested on real chats:
 * models that kept polling despite the note moved on once the tool was gone.
 * Returns the body unchanged when there is no loop.
 */
export function guardLoops<T>(body: T, repeats = LOOP_DEFAULTS.repeats): { body: T; loop: LoopInfo | null; paused: boolean } {
  const loop = detectLoop(body, repeats);
  if (!loop) return { body, loop: null, paused: false };
  const b = body as unknown as BodyLike & { tools?: { functionDeclarations?: { name?: unknown }[] }[] } & Record<string, unknown>;
  let paused = false;
  let tools = b.tools;
  if (loop.polling && Array.isArray(tools)) {
    const all = tools.flatMap((t) => (Array.isArray(t?.functionDeclarations) ? t.functionDeclarations : []));
    if (all.some((f) => f?.name === loop.name) && all.some((f) => f?.name !== loop.name)) {
      tools = tools.map((t) => (Array.isArray(t?.functionDeclarations) ? { ...t, functionDeclarations: t.functionDeclarations.filter((f) => f?.name !== loop.name) } : t));
      paused = true;
    }
  }
  const note = loopNote(loop, paused);
  const contents = [...(b.contents || [])];
  const last = contents[contents.length - 1];
  const parts = [...(last.parts || [])];
  const pi = parts.findIndex((p) => p && p.functionResponse);
  const fr = parts[pi].functionResponse!;
  const resp = fr.response;
  let response: unknown;
  if (resp && typeof resp === 'object' && !Array.isArray(resp) && typeof (resp as Record<string, unknown>).output === 'string') {
    response = { ...(resp as Record<string, unknown>), output: `${(resp as Record<string, unknown>).output}\n\n${note}` };
  } else if (resp && typeof resp === 'object' && !Array.isArray(resp)) {
    response = { ...(resp as Record<string, unknown>), ara_loop_guard: note };
  } else {
    response = { output: typeof resp === 'string' ? `${resp}\n\n${note}` : note };
  }
  parts[pi] = { ...parts[pi], functionResponse: { ...fr, response } };
  contents[contents.length - 1] = { ...last, parts };
  const out: Record<string, unknown> = { ...b, contents };
  if (paused) out.tools = tools;
  return { body: out as unknown as T, loop, paused };
}
