/**
 * Slim prompt: a shorter Antigravity system prompt for custom models.
 *
 * Measured on a real Antigravity 2.38 request: the system prompt was about
 * 66,000 characters (~16k tokens). More than half of it is lists - every
 * installed skill with its full description (35k characters), a marketplace
 * ad block (5k), sub-agent descriptions (11k). The model reads all of it
 * again on every single turn. Big models cope; small and free models lose
 * the actual task in the noise, and every token is paid for.
 *
 * What changes (only these blocks, only for custom models):
 *  - <skills>: each skill keeps its name and exact SKILL.md path (the agent
 *    still opens the file when a skill fits) and the first sentence of its
 *    description;
 *  - <subagents>: each sub-agent keeps its name and a short description;
 *  - <featured_plugins>: one line pointing at search_marketplace;
 *  - <slash_commands>: names with a short hint.
 * Never touched: identity, tool rules, <user_rules> (your own rules),
 * <user_information>, MCP servers, artifacts, and everything outside those
 * blocks. The result is the same for the same input, so provider prompt
 * caches keep working.
 */

export interface SlimPromptStats {
  charsBefore: number;
  charsAfter: number;
  savedTokens: number;
  blocks: string[];
}

/** First sentence (or line), cut at max characters on a word boundary. */
export function firstSentence(text: string, max: number): string {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  const m = /^(.+?[.!?؟。])(?:\s|$)/.exec(t);
  if (m && m[1].length >= 20) t = m[1];
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:]+$/, '') + '…';
}

/**
 * Shortens "- name (path): description" / "- name: description" entries.
 * Everything between two entries belongs to the first one (descriptions
 * often run over several lines and paragraphs). A note after the list
 * ("The following items were excluded ...") is kept as it is.
 */
const LIST_NOTE = /\b(?:excluded|omitted|truncated|not shown|hidden|context budget)\b/i;

export function compactList(block: string, entryRe: RegExp, maxDesc: number): string {
  const lines = block.split('\n');
  let last = -1;
  lines.forEach((l, i) => {
    if (entryRe.test(l)) last = i;
  });
  if (last < 0) return block;
  const out: string[] = [];
  let cur: { head: string; desc: string[] } | null = null;
  let closed = false; // a note after the list was found: keep the rest as it is
  const flush = (): void => {
    if (!cur) return;
    const d = firstSentence(cur.desc.join(' '), maxDesc);
    out.push(d ? `${cur.head} ${d}` : cur.head.replace(/:$/, ''));
    cur = null;
  };
  let tail = false; // past the last entry's first paragraph: drop its extra paragraphs
  lines.forEach((line, i) => {
    if (closed) {
      out.push(line);
      return;
    }
    if (tail) {
      if (!line.trim()) out.push(line);
      else if (LIST_NOTE.test(line)) {
        // a note about the list ("items were excluded ...") is kept, and so is the rest
        closed = true;
        out.push(line);
      }
      return;
    }
    const m = entryRe.exec(line);
    if (m) {
      flush();
      cur = { head: m[1], desc: [line.slice(m[0].length)] };
      return;
    }
    if (!cur) {
      out.push(line);
      return;
    }
    if (!line.trim() && i > last) {
      flush();
      tail = true;
      out.push(line);
      return;
    }
    if (line.trim()) cur.desc.push(line.trim());
  });
  flush();
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

const SKILL_ENTRY = /^(- [^\s(][^(\n]{0,120} \([^)\n]+\):)\s?/;
const NAMED_ENTRY = /^(- [\w/@.:-]{1,80}:)\s?/;

function replaceBlock(text: string, tag: string, fn: (inner: string) => string): { text: string; changed: boolean } {
  const open = `<${tag}>`;
  const close = `</${tag}>`;
  const a = text.indexOf(open);
  if (a < 0) return { text, changed: false };
  const b = text.indexOf(close, a + open.length);
  if (b < 0) return { text, changed: false };
  const inner = text.slice(a + open.length, b);
  const next = fn(inner);
  if (next === inner) return { text, changed: false };
  return { text: text.slice(0, a + open.length) + next + text.slice(b), changed: true };
}

export const PLUGINS_NOTE =
  '\nThe Agent Marketplace has more plugins (Google Workspace, cloud, design, data and more). When the task needs a product or service the installed tools do not cover, call search_marketplace before working around it.\n';

/** Slims one system prompt text. */
export function slimPromptText(text: string): { text: string; blocks: string[] } {
  let t = text;
  const blocks: string[] = [];
  const step = (tag: string, fn: (inner: string) => string): void => {
    const r = replaceBlock(t, tag, fn);
    if (r.changed) {
      t = r.text;
      blocks.push(tag);
    }
  };
  step('skills', (inner) => (inner.length < 3000 ? inner : compactList(inner, SKILL_ENTRY, 160)));
  step('subagents', (inner) => {
    if (inner.length < 3000) return inner;
    const at = inner.indexOf('Available subagents:');
    if (at < 0) return inner;
    return inner.slice(0, at) + compactList(inner.slice(at), NAMED_ENTRY, 320);
  });
  step('featured_plugins', (inner) => (inner.length < 800 ? inner : PLUGINS_NOTE));
  step('slash_commands', (inner) => (inner.length < 900 ? inner : compactList(inner, /^(- \/[\w-]{1,40}:)\s?/, 90)));
  return { text: t, blocks };
}

interface BodyLike {
  systemInstruction?: { parts?: { text?: unknown }[]; [k: string]: unknown };
  [k: string]: unknown;
}

/**
 * Returns a body with a slimmer system prompt, or the same body and null
 * stats when nothing changed. The caller's body is never mutated.
 */
export function slimPromptBody<T>(body: T, minSavedChars = 2000): { body: T; stats: SlimPromptStats | null } {
  const b = body as unknown as BodyLike;
  const parts = b && b.systemInstruction && Array.isArray(b.systemInstruction.parts) ? b.systemInstruction.parts : null;
  if (!parts || parts.length === 0) return { body, stats: null };
  let before = 0;
  let after = 0;
  const blocks: string[] = [];
  const next = parts.map((p) => {
    if (!p || typeof p.text !== 'string') return p;
    before += p.text.length;
    const r = slimPromptText(p.text);
    after += r.text.length;
    blocks.push(...r.blocks);
    return r.text === p.text ? p : { ...p, text: r.text };
  });
  if (before - after < minSavedChars) return { body, stats: null };
  const out = { ...b, systemInstruction: { ...b.systemInstruction, parts: next } } as unknown as T;
  return { body: out, stats: { charsBefore: before, charsAfter: after, savedTokens: Math.round((before - after) / 4), blocks } };
}
