/**
 * Team work support: what the gateway needs so that one chat can split a job
 * between parallel sub-agents (invoke_subagent / swarm / run_workflow) and
 * every agent keeps its own, clean conversation.
 *
 *  - conversationKey(): a short, stable id per agent conversation, so state
 *    that used to be kept per model (reasoning carried between turns) can no
 *    longer leak from one parallel agent into another on the same model.
 *  - Lanes: an optional per-model limit on simultaneous upstream requests.
 *    Extra requests wait in a queue instead of hammering the provider into
 *    429s and falling back to weaker models.
 *  - Team activity: which agent conversations are working right now, for the
 *    dashboard.
 */
import crypto from 'crypto';

interface PartLike {
  text?: unknown;
  thought?: unknown;
  functionCall?: unknown;
  functionResponse?: unknown;
}
interface BodyLike {
  systemInstruction?: { parts?: PartLike[] } | unknown;
  contents?: { role?: string; parts?: PartLike[] }[];
}

const textOf = (parts: PartLike[] | undefined): string =>
  (parts || [])
    .filter((p) => p && typeof p.text === 'string' && !p.thought)
    .map((p) => p.text as string)
    .join('');

function systemText(body: BodyLike): string {
  const si = body.systemInstruction as { parts?: PartLike[] } | undefined;
  return si && Array.isArray(si.parts) ? textOf(si.parts) : '';
}

/** First real user message of the conversation (the task for a sub-agent). */
export function firstUserText(body: unknown): string {
  const b = (body || {}) as BodyLike;
  for (const c of b.contents || []) {
    if (c && c.role !== 'model' && Array.isArray(c.parts)) {
      const t = textOf(c.parts).trim();
      if (t) return t;
    }
  }
  return '';
}

/**
 * Stable id of one agent conversation. Sub-agents get their own system
 * prompt and their own first message (the assignment), so two parallel
 * agents on the same model never share a key; later turns of the same agent
 * keep it, because only the start of the conversation is hashed.
 */
export function conversationKey(body: unknown): string {
  const b = (body || {}) as BodyLike;
  const seed = systemText(b).slice(0, 4000) + '\u0000' + firstUserText(b).slice(0, 4000);
  return crypto.createHash('sha1').update(seed).digest('hex').slice(0, 12);
}

/** Key for state that belongs to one model inside one conversation. */
export function scopedKey(modelName: string, body: unknown): string {
  return `${modelName}#${conversationKey(body)}`;
}

let streamSeq = 0;
/** Unique id for one upstream stream, so parallel streams never mix. */
export function newStreamKey(): string {
  streamSeq = (streamSeq + 1) % 1e9;
  return `ara_stream_${Date.now().toString(36)}_${streamSeq}`;
}

// ─── Lanes (per-model parallel limit) ─────────────────────────────────────

interface Lane {
  active: number;
  queue: { grant: () => void; at: number }[];
}
const lanes = new Map<string, Lane>();

/** Longest a request waits for a free lane before it goes anyway. */
export const LANE_MAX_WAIT_MS = 180_000;

/**
 * Waits for a free slot on `key` (limit <= 0 means unlimited). Resolves with
 * a release function that is safe to call more than once. A request never
 * waits longer than LANE_MAX_WAIT_MS - after that it runs anyway, so a stuck
 * request can never freeze the whole team.
 */
export function acquireLane(key: string, limit: number, maxWaitMs = LANE_MAX_WAIT_MS): Promise<() => void> {
  let lane = lanes.get(key);
  if (!lane) {
    lane = { active: 0, queue: [] };
    lanes.set(key, lane);
  }
  const l = lane;
  const makeRelease = (): (() => void) => {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      l.active = Math.max(0, l.active - 1);
      const next = l.queue.shift();
      if (next) next.grant();
      else if (l.active === 0) lanes.delete(key);
    };
  };
  if (limit <= 0 || l.active < limit) {
    l.active++;
    return Promise.resolve(makeRelease());
  }
  return new Promise((resolve) => {
    let granted = false;
    const entry = {
      at: Date.now(),
      grant: () => {
        if (granted) return;
        granted = true;
        clearTimeout(timer);
        l.active++;
        resolve(makeRelease());
      },
    };
    const timer = setTimeout(() => {
      const i = l.queue.indexOf(entry);
      if (i >= 0) l.queue.splice(i, 1);
      entry.grant();
    }, maxWaitMs);
    if (typeof timer.unref === 'function') timer.unref();
    l.queue.push(entry);
  });
}

export function laneStats(): { model: string; active: number; waiting: number }[] {
  return [...lanes.entries()].map(([model, l]) => ({ model, active: l.active, waiting: l.queue.length }));
}

// ─── Team activity ────────────────────────────────────────────────────────

export interface TeamMember {
  key: string;
  label: string;
  model: string;
  inFlight: number;
  requests: number;
  toolCalls: number;
  firstSeen: number;
  lastSeen: number;
  /** Tool calls that start or steer other agents. */
  delegations: number;
}

const members = new Map<string, TeamMember>();
const TEAM_TTL_MS = 15 * 60_000;
const DELEGATION_TOOLS = new Set(['invoke_subagent', 'swarm', 'run_workflow', 'send_message', 'define_subagent']);

function labelFor(body: unknown): string {
  const t = firstUserText(body).replace(/\s+/g, ' ').trim();
  return t.length > 90 ? t.slice(0, 87) + '...' : t || '(no prompt)';
}

function prune(now: number): void {
  for (const [k, m] of members) if (m.inFlight === 0 && now - m.lastSeen > TEAM_TTL_MS) members.delete(k);
  if (members.size > 200) {
    const oldest = [...members.values()].filter((m) => m.inFlight === 0).sort((a, b) => a.lastSeen - b.lastSeen);
    for (const m of oldest.slice(0, members.size - 200)) members.delete(m.key);
  }
}

/** Marks the start of one request; returns the function that marks its end. */
export function teamBegin(body: unknown, model: string): () => void {
  const now = Date.now();
  prune(now);
  const key = conversationKey(body);
  let m = members.get(key);
  if (!m) {
    m = { key, label: labelFor(body), model, inFlight: 0, requests: 0, toolCalls: 0, firstSeen: now, lastSeen: now, delegations: 0 };
    members.set(key, m);
  }
  m.model = model;
  m.inFlight++;
  m.requests++;
  m.lastSeen = now;
  const mm = m;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    mm.inFlight = Math.max(0, mm.inFlight - 1);
    mm.lastSeen = Date.now();
  };
}

/** Counts the tool calls an agent made (and how many of them delegate work). */
export function teamNoteToolCalls(body: unknown, names: string[]): void {
  if (names.length === 0) return;
  const m = members.get(conversationKey(body));
  if (!m) return;
  m.toolCalls += names.length;
  m.delegations += names.filter((n) => DELEGATION_TOOLS.has(n)).length;
  m.lastSeen = Date.now();
}

export interface TeamSnapshot {
  workingNow: number;
  agents: TeamMember[];
  lanes: { model: string; active: number; waiting: number }[];
}

/** Agent conversations seen in the last 15 minutes, busiest first. */
export function teamSnapshot(): TeamSnapshot {
  const now = Date.now();
  prune(now);
  const agents = [...members.values()]
    .map((m) => ({ ...m }))
    .sort((a, b) => b.inFlight - a.inFlight || b.lastSeen - a.lastSeen);
  return { workingNow: agents.filter((a) => a.inFlight > 0).length, agents, lanes: laneStats() };
}

/** Test helper. */
export function resetTeam(): void {
  members.clear();
  lanes.clear();
}
