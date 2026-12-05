/**
 * Slim history: shorten old tool outputs in long chats before they go to
 * the model.
 *
 * In an agent chat most of the prompt is tool output (file reads, command
 * logs, search pages), and every turn sends all of it again. Research on
 * coding agents (JetBrains, "The Complexity Trap", NeurIPS DL4Code 2025)
 * found that simply hiding old tool outputs halves the cost without hurting
 * results, and does as well as summarizing them with a model - with no extra
 * model call. Anthropic's context editing (clear_tool_uses) works the same
 * way: keep the last few tool results, replace older ones with a note.
 *
 * Rules here:
 *  - nothing happens until the chat is big (triggerTokens);
 *  - the newest `keepRecent` tool results are never touched;
 *  - only big outputs are shortened, to their first `headChars` characters
 *    plus a note telling the agent to run the tool again if it needs more;
 *  - the trimmed zone grows in steps of `step` results, so the start of
 *    the prompt stays the same for several turns (provider prompt caches);
 *  - user and assistant text, tool calls and the first message are never
 *    changed, and the caller's body is never mutated;
 *  - skipped when it would save less than `minSavedTokens`.
 */

export const SLIM_DEFAULTS = {
  /** Start trimming when the history is bigger than this (estimated tokens). */
  triggerTokens: 24_000,
  /** Newest tool results always kept in full. */
  keepRecent: 8,
  /** Only outputs longer than this many characters are shortened. */
  minChars: 1_500,
  /** Characters kept from the start of a shortened output. */
  headChars: 400,
  /** The trimmed zone moves in steps of this many tool results. */
  step: 4,
  /** Do nothing unless at least this many tokens are saved. */
  minSavedTokens: 1_000,
};

export type SlimOptions = Partial<typeof SLIM_DEFAULTS>;

export interface SlimStats {
  /** Tool outputs shortened. */
  trimmed: number;
  tokensBefore: number;
  tokensAfter: number;
  savedTokens: number;
}

interface Part {
  text?: unknown;
  functionResponse?: { name?: string; id?: string; response?: unknown; [k: string]: unknown };
  [k: string]: unknown;
}
interface Content {
  role?: string;
  parts?: Part[];
}
interface BodyLike {
  request?: BodyLike;
  contents?: Content[];
  [k: string]: unknown;
}

const CHARS_PER_TOKEN = 4;
export const SLIM_MARK = '[ARA: older tool output shortened';

const tokensOf = (chars: number): number => Math.ceil(chars / CHARS_PER_TOKEN);

function sizeOf(v: unknown): number {
  try {
    return JSON.stringify(v ?? '').length;
  } catch {
    return 0;
  }
}

/** The readable text of a tool result (most tools answer {output: "..."}). */
export function responseText(resp: unknown): string {
  if (typeof resp === 'string') return resp;
  if (resp && typeof resp === 'object') {
    const o = resp as Record<string, unknown>;
    for (const k of ['output', 'content', 'result', 'text', 'stdout']) {
      if (typeof o[k] === 'string') return o[k] as string;
    }
  }
  try {
    return JSON.stringify(resp ?? '');
  } catch {
    return '';
  }
}

/** True when the response was already shortened (by us, earlier). */
function alreadySlim(resp: unknown): boolean {
  return responseText(resp).includes(SLIM_MARK);
}

/**
 * Returns a body with old, big tool outputs shortened, or the same body and
 * null stats when nothing was worth changing.
 */
export function slimBody<T>(body: T, options: SlimOptions = {}): { body: T; stats: SlimStats | null } {
  const o = { ...SLIM_DEFAULTS, ...options };
  const root = body as unknown as BodyLike;
  if (!root || typeof root !== 'object') return { body, stats: null };
  const inner = root.request && Array.isArray(root.request.contents) ? root.request : root;
  const contents = inner.contents;
  if (!Array.isArray(contents) || contents.length < 3) return { body, stats: null };

  const before = sizeOf(contents);
  if (tokensOf(before) < o.triggerTokens) return { body, stats: null };

  // Every tool result, oldest first (the first message is never touched).
  const spots: { ci: number; pi: number }[] = [];
  contents.forEach((c, ci) => {
    if (ci === 0 || !c || !Array.isArray(c.parts)) return;
    c.parts.forEach((p, pi) => {
      if (p && typeof p === 'object' && p.functionResponse && typeof p.functionResponse === 'object') spots.push({ ci, pi });
    });
  });
  const keep = Math.max(0, o.keepRecent);
  const step = Math.max(1, o.step);
  const zone = Math.floor(Math.max(0, spots.length - keep) / step) * step;
  if (zone <= 0) return { body, stats: null };

  const newContents = contents.slice();
  const copied = new Set<number>();
  let trimmed = 0;
  for (const { ci, pi } of spots.slice(0, zone)) {
    const part = contents[ci].parts![pi];
    const fr = part.functionResponse!;
    const size = sizeOf(fr.response);
    if (size <= o.minChars || alreadySlim(fr.response)) continue;
    const text = responseText(fr.response);
    const head = text.slice(0, o.headChars).trimEnd();
    const note = `${SLIM_MARK} to save space: ${text.length} characters, first ${head.length} kept. Run the tool again if you need the full text.]`;
    if (!copied.has(ci)) {
      newContents[ci] = { ...contents[ci], parts: contents[ci].parts!.slice() };
      copied.add(ci);
    }
    newContents[ci].parts![pi] = { ...part, functionResponse: { ...fr, response: { output: head ? `${head}\n…\n${note}` : note } } };
    trimmed++;
  }
  if (!trimmed) return { body, stats: null };

  const after = sizeOf(newContents);
  const saved = tokensOf(before) - tokensOf(after);
  if (saved < o.minSavedTokens) return { body, stats: null };

  const newInner = { ...inner, contents: newContents };
  const out = (inner === root ? newInner : { ...root, request: newInner }) as unknown as T;
  return { body: out, stats: { trimmed, tokensBefore: tokensOf(before), tokensAfter: tokensOf(after), savedTokens: saved } };
}
