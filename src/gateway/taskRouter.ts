/**
 * Task routes: each kind of request goes to the model that suits it.
 *
 * Idea from Claude Code Router, fitted to Antigravity: one chat does very
 * different jobs - a sub-agent grinding through file reads, a huge context
 * after an hour of work, a screenshot, a hard design question. One model is
 * rarely the best (or cheapest) for all of them.
 *
 * Kinds, first match wins:
 *  1. pinned      - "@ara:model-name" in your newest message: that model for this turn
 *  2. agent tag   - <ARA-MODEL>model-name</ARA-MODEL> in a custom agent's file
 *  3. image       - the request carries an image (needs a vision model)
 *  4. longContext - bigger than the token threshold (default 60k)
 *  5. subagent    - a sub-agent conversation
 *  6. think       - "think hard", "ultrathink", «عمیق فکر کن» in your newest message
 *  7. background  - short side request with no tools (titles, summaries)
 * Empty route = keep the model you picked. Unknown or disabled targets are
 * ignored, and the model you picked stays first in line behind the route.
 */

import type { TaskRoutes } from './guardSettings';

export type TaskKind = 'pinned' | 'agentTag' | 'image' | 'longContext' | 'subagent' | 'think' | 'background';

export interface TaskRoute {
  kind: TaskKind;
  target: string;
}

interface Part {
  text?: unknown;
  thought?: unknown;
  inlineData?: { mimeType?: unknown };
  fileData?: { mimeType?: unknown };
  functionResponse?: unknown;
}
interface Content {
  role?: string;
  parts?: Part[];
}
interface BodyLike {
  contents?: Content[];
  tools?: { functionDeclarations?: unknown[] }[];
  systemInstruction?: { parts?: { text?: unknown }[] };
}

function textOf(c: Content | undefined): string {
  if (!c || !Array.isArray(c.parts)) return '';
  return c.parts
    .filter((p) => p && typeof p.text === 'string' && !p.thought)
    .map((p) => p.text as string)
    .join('\n');
}

/** The user's own words in the newest real user message (not a tool result). */
export function latestUserWords(body: unknown): string {
  const contents = ((body || {}) as BodyLike).contents;
  if (!Array.isArray(contents)) return '';
  for (let i = contents.length - 1; i >= 0; i--) {
    const c = contents[i];
    if (!c || c.role !== 'user' || (c.parts || []).some((p) => p && p.functionResponse)) continue;
    const t = textOf(c);
    if (!t.trim()) continue;
    const m = /<USER_REQUEST>([\s\S]*?)(?:<\/USER_REQUEST>|$)/.exec(t);
    return (m ? m[1] : t).trim();
  }
  return '';
}

export const PIN_RE = /(?:^|\s)@ara:(?:"([^"\n]{1,120})"|([\w./:@-]{1,120}))/i;
export const AGENT_TAG_RE = /<ARA-MODEL>\s*([^<\n]{1,120}?)\s*<\/ARA-MODEL>/i;
export const THINK_RE = /\b(?:ultrathink|think\s+(?:very\s+)?hard(?:er)?|think\s+deeply|deep\s+think(?:ing)?|think\s+step\s+by\s+step)\b|(?:عمیق|خوب|دقیق|کامل)\s+فکر\s+کن/i;
const BACKGROUND_RE = /\b(?:generate|write|create|suggest)\b[^.\n]{0,40}\b(?:title|commit message|summary)\b|\bsummari[sz]e\s+(?:this|the)\s+(?:conversation|chat)\b/i;

export function pinnedModel(body: unknown): string {
  const m = PIN_RE.exec(latestUserWords(body));
  return m ? (m[1] || m[2] || '').trim() : '';
}

function systemTextOf(body: unknown): string {
  const si = ((body || {}) as BodyLike).systemInstruction;
  return si && Array.isArray(si.parts) ? si.parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('\n') : '';
}

export function hasImage(body: unknown): boolean {
  const contents = ((body || {}) as BodyLike).contents;
  if (!Array.isArray(contents)) return false;
  return contents.some((c) =>
    (c?.parts || []).some((p) => {
      const mt = (p && (p.inlineData?.mimeType ?? p.fileData?.mimeType)) || '';
      return typeof mt === 'string' && mt.startsWith('image/');
    }),
  );
}

function toolCount(body: unknown): number {
  const tools = ((body || {}) as BodyLike).tools;
  if (!Array.isArray(tools)) return 0;
  return tools.reduce((n, t) => n + (Array.isArray(t?.functionDeclarations) ? t.functionDeclarations.length : 0), 0);
}

export interface RouteInput {
  body: unknown;
  routes: TaskRoutes;
  /** Estimated request size in tokens. */
  tokens: number;
  isSubagent: boolean;
}

/** The route this request should take, or null to keep the picked model. */
export function pickTaskRoute(i: RouteInput): TaskRoute | null {
  const r = i.routes;
  const pin = pinnedModel(i.body);
  if (pin) return { kind: 'pinned', target: pin };
  const tag = AGENT_TAG_RE.exec(systemTextOf(i.body));
  if (tag && tag[1].trim()) return { kind: 'agentTag', target: tag[1].trim() };
  if (r.image && hasImage(i.body)) return { kind: 'image', target: r.image };
  if (r.longContext && i.tokens > r.longContextTokens) return { kind: 'longContext', target: r.longContext };
  if (r.subagent && i.isSubagent) return { kind: 'subagent', target: r.subagent };
  const words = latestUserWords(i.body);
  if (r.think && THINK_RE.test(words)) return { kind: 'think', target: r.think };
  if (r.background && toolCount(i.body) === 0) {
    const contents = ((i.body || {}) as BodyLike).contents;
    const short = Array.isArray(contents) && contents.length <= 2 && i.tokens < 8000;
    if (short || BACKGROUND_RE.test(words)) return { kind: 'background', target: r.background };
  }
  return null;
}

export interface Named {
  name: string;
  displayName: string;
  externalModelName: string;
  _slug?: string;
  disabled?: boolean;
}

const norm = (s: string): string => s.toLowerCase().replace(/[\s_]+/g, '-');
// "gpt-oss-120b (free)", "gpt_oss 120b free" and "GPT-OSS-120B-free" all read the same
const compact = (s: string): string => s.toLowerCase().replace(/^models\//, '').replace(/[^\p{L}\p{N}]+/gu, '');

/** Finds a model by display name, id, upstream name or slug (case, spaces and punctuation ignored). */
export function findModelByName<T extends Named>(models: T[], want: string): T | null {
  const w = norm(want.trim());
  if (!w) return null;
  const names = (m: T): string[] => [m.displayName, m.name, m.externalModelName, m._slug].filter((n): n is string => typeof n === 'string' && !!n);
  const exact = models.find((m) => names(m).some((n) => norm(n) === w));
  if (exact) return exact;
  const c = compact(want);
  if (!c) return null;
  const same = models.filter((m) => names(m).some((n) => compact(n) === c));
  if (same.length === 1) return same[0];
  const loose = models.filter((m) => [m.displayName, m.externalModelName].some((n) => typeof n === 'string' && compact(n).includes(c)));
  return loose.length === 1 ? loose[0] : null;
}

export const TASK_LABELS: Record<TaskKind, string> = {
  pinned: '@ara pin',
  agentTag: 'agent tag',
  image: 'image',
  longContext: 'long context',
  subagent: 'sub-agent',
  think: 'think',
  background: 'background',
};
