/**
 * Sub-agent access: custom sub-agents get the same working tools as the main
 * agent.
 *
 * Antigravity gives a custom agent (.agents/agents/<name>.md) only the tools
 * named in its "tools:" frontmatter, and the list defaults to empty. An agent
 * file written without that list therefore starts with reading, web search,
 * messaging and MCP tools only - no run_command, no write_file, no edit_file.
 * Real chats show what follows: the sub-agent tries to reach servers through
 * call_mcp_tool ("server shell is not allowed", "tool ... is not enabled"),
 * repeats that for dozens of turns, and finally reports that it cannot work.
 *
 * What ARA does about it:
 *  1. Learns the exact tool names this Antigravity build uses from the main
 *     agent's requests (App and IDE builds name them differently, and one
 *     unknown name in "tools:" can make a sub-agent hang).
 *  2. Remembers the project folders Antigravity reports as open, so their
 *     agent files are found without manual setup.
 *  3. When a sub-agent arrives without command/file tools, fixes the agent
 *     files (only pure sub-agents with no tools list at all; a list the user
 *     wrote is never changed; every file is backed up first) so the next run
 *     has full access.
 *  4. Tells the running sub-agent, which cannot gain tools mid-run, to stop
 *     looking for workarounds and hand the exact commands to its parent.
 */
import * as fs from 'fs';
import log from '../platform/log';
import { dataFile } from '../platform/paths';
import { discoverWorkspaces } from './customize/common';
import { listAgents, fixAgent, setWorkToolsProvider, type AgentInfo } from './customize/subagents';

export type ClientKind = 'app' | 'ide';

/** Tools a working sub-agent needs, per Antigravity build, in a sensible order. */
export const WORK_TOOLS: Record<ClientKind, string[]> = {
  app: [
    'read_file', 'write_file', 'edit_file', 'run_command', 'search_web', 'manage_task',
    'send_message', 'schedule', 'call_mcp_tool', 'list_resources', 'read_resource',
  ],
  ide: [
    'view_file', 'list_dir', 'grep_search', 'find_by_name', 'write_to_file', 'replace_file_content',
    'multi_replace_file_content', 'run_command', 'command_status', 'send_command_input', 'read_url_content', 'search_web',
  ],
};

/** The tools that let an agent change things: without them it can only read. */
export const HANDS: Record<ClientKind, string[]> = {
  app: ['run_command', 'write_file', 'edit_file'],
  ide: ['run_command', 'write_to_file', 'replace_file_content'],
};

interface SeenTools {
  client: ClientKind;
  tools: string[];
  at: string;
}

const SEEN_FILE = 'client-tools.json';
let seenCache: SeenTools | null | undefined;

function readSeen(): SeenTools | null {
  if (seenCache !== undefined) return seenCache;
  try {
    const raw = JSON.parse(fs.readFileSync(dataFile(SEEN_FILE), 'utf8')) as Partial<SeenTools>;
    seenCache =
      (raw.client === 'app' || raw.client === 'ide') && Array.isArray(raw.tools)
        ? { client: raw.client, tools: raw.tools.filter((t): t is string => typeof t === 'string'), at: String(raw.at || '') }
        : null;
  } catch {
    seenCache = null;
  }
  return seenCache;
}

function writeSeen(s: SeenTools): void {
  seenCache = s;
  try {
    fs.writeFileSync(dataFile(SEEN_FILE), JSON.stringify(s, null, 2) + '\n', 'utf8');
  } catch (e) {
    log.warn(`[Agents] could not save ${SEEN_FILE}: ${(e as Error).message}`);
  }
}

/** For tests. */
export function resetSubagentAccess(): void {
  seenCache = undefined;
  lastFixAt = 0;
  recent.length = 0;
  hinted.clear();
}

export function clientKind(tools: string[]): ClientKind {
  const ide = tools.filter((t) => ['view_file', 'write_to_file', 'replace_file_content', 'list_dir', 'grep_search'].includes(t)).length;
  const app = tools.filter((t) => ['read_file', 'write_file', 'edit_file', 'manage_task'].includes(t)).length;
  return ide > app ? 'ide' : 'app';
}

/** Tool names a sub-agent should get on this machine (only names the main agent really has). */
export function workToolsForClient(): string[] {
  const seen = readSeen();
  if (!seen || seen.tools.length === 0) return [...WORK_TOOLS.app];
  const list = WORK_TOOLS[seen.client].filter((t) => seen.tools.includes(t));
  return list.length >= 3 ? list : [...WORK_TOOLS[seen.client]];
}

// ─── Reading a request ───────────────────────────────────────────────────

interface PartLike {
  text?: unknown;
}
interface BodyLike {
  systemInstruction?: { parts?: PartLike[] };
  tools?: { functionDeclarations?: { name?: unknown }[] }[];
}

export function declaredTools(body: unknown): string[] {
  const b = (body || {}) as BodyLike;
  const out: string[] = [];
  for (const t of Array.isArray(b.tools) ? b.tools : []) {
    for (const f of Array.isArray(t?.functionDeclarations) ? t.functionDeclarations : []) {
      if (f && typeof f.name === 'string') out.push(f.name);
    }
  }
  return out;
}

export function systemText(body: unknown): string {
  const si = ((body || {}) as BodyLike).systemInstruction;
  return si && Array.isArray(si.parts) ? si.parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('') : '';
}

export function isSubagentRequest(body: unknown): boolean {
  return /<subagent_reminder>|You are running as a subagent/i.test(systemText(body));
}

/** "Active Workspaces:" list from Antigravity's user_information block. */
export function activeWorkspaces(sys: string): string[] {
  const m = /Active Workspaces:\s*\n((?:[ \t]*-[ \t]*[^\n]+\n?)+)/i.exec(sys);
  if (!m) return [];
  return m[1]
    .split('\n')
    .map((l) => l.replace(/^[ \t]*-[ \t]*/, '').trim())
    .filter((l) => l.length > 1 && l.length < 400);
}

/** First line of the agent's own instructions, to name it in logs and the dashboard. */
export function agentTitle(sys: string): string {
  const m = /<System Prompt>\s*([^\n]+)/i.exec(sys);
  const line = (m ? m[1] : sys.split('\n').find((l) => l.trim()) || '').trim();
  return line.length > 90 ? line.slice(0, 89) + '…' : line;
}

// ─── What happened lately (dashboard) ───────────────────────────────────

export interface LimitedSubagent {
  title: string;
  missing: string[];
  at: string;
}
const recent: LimitedSubagent[] = [];
export interface AgentFixReport {
  at: string;
  fixed: string[];
  skipped: string[];
}
let lastReport: AgentFixReport | null = null;

export function subagentAccessState(): { client: ClientKind | null; workTools: string[]; limited: LimitedSubagent[]; lastFix: AgentFixReport | null } {
  const seen = readSeen();
  return { client: seen ? seen.client : null, workTools: workToolsForClient(), limited: [...recent], lastFix: lastReport };
}

// ─── Fixing agent files ──────────────────────────────────────────────────

/** True when the file has no tools list at all (Antigravity then gives no working tools). */
export function needsTools(a: AgentInfo): boolean {
  return a.subagent && a.kind !== 'misplaced' && a.editable && a.tools.length === 0 && !a.issues.some((i) => i.code === 'tools-string');
}

/**
 * Gives every pure sub-agent without a tools list the working tools.
 * withMain: also fix agents that can be the main agent (manual button only).
 */
export function fixAllAgents(withMain = false): AgentFixReport {
  const fixed: string[] = [];
  const skipped: string[] = [];
  let agents: AgentInfo[] = [];
  try {
    agents = listAgents();
  } catch (e) {
    log.warn(`[Agents] could not list agents: ${(e as Error).message}`);
  }
  for (const a of agents) {
    if (!needsTools(a)) continue;
    if (a.mainAgent && !withMain) {
      skipped.push(`${a.name} (also a main agent)`);
      continue;
    }
    try {
      fixAgent(a.file, 'full-tools');
      fixed.push(a.name);
    } catch (e) {
      skipped.push(`${a.name} (${(e as Error).message})`);
    }
  }
  lastReport = { at: new Date().toISOString(), fixed, skipped };
  if (fixed.length) log.info(`[Agents] gave sub-agents their working tools: ${fixed.join(', ')}`);
  if (skipped.length) log.info(`[Agents] not changed: ${skipped.join('; ')}`);
  return lastReport;
}

let lastFixAt = 0;
const FIX_EVERY_MS = 60_000;

/** Running sub-agents already told about their missing tools (one note per conversation start). */
const hinted = new Set<string>();

export function subagentHint(missing: string[]): string {
  return (
    '\n\n<ara_subagent_access>\n' +
    `This sub-agent was started WITHOUT these tools: ${missing.join(', ')} (its agent file had no "tools:" list). ` +
    'Do not try to work around that with call_mcp_tool, MCP servers, scripts for other tools or repeated retries - those calls fail and waste turns. ' +
    'Do the reading and analysis you can, then immediately use send_message to give the parent agent the exact commands to run or the exact file changes to make, and stop. ' +
    'ARA updates the agent file, so the next time this agent is started it has these tools.\n' +
    '</ara_subagent_access>'
  );
}

function withHint(body: Record<string, unknown>, hint: string): Record<string, unknown> {
  const si = (body.systemInstruction || {}) as { parts?: PartLike[] };
  const parts = Array.isArray(si.parts) ? [...si.parts] : [];
  parts.push({ text: hint });
  return { ...body, systemInstruction: { ...si, parts } };
}

export interface AccessResult<T> {
  body: T;
  /** Tools the sub-agent lacks (empty for main agents and complete sub-agents). */
  missing: string[];
}

/**
 * Called once per client request, before translation. Learns tool names and
 * project folders from main-agent requests; for a sub-agent without working
 * tools it fixes the agent files (at most once a minute) and adds a short
 * note to that sub-agent's instructions. enabled=false only observes.
 */
export function checkSubagentAccess<T>(body: T, enabled = true): AccessResult<T> {
  try {
    const tools = declaredTools(body);
    if (tools.length === 0) return { body, missing: [] };
    const sys = systemText(body);
    const sub = isSubagentRequest(body);
    if (!sub) {
      if (tools.includes('invoke_subagent')) {
        const client = clientKind(tools);
        const seen = readSeen();
        const sorted = [...new Set(tools)].sort();
        if (!seen || seen.client !== client || seen.tools.join(',') !== sorted.join(',')) {
          writeSeen({ client, tools: sorted, at: new Date().toISOString() });
        }
      }
      const added = discoverWorkspaces(activeWorkspaces(sys));
      if (added.length) log.info(`[Agents] found project folder(s) from Antigravity: ${added.join(', ')}`);
      return { body, missing: [] };
    }
    const client = readSeen()?.client || clientKind(tools);
    const missing = HANDS[client].filter((t) => !tools.includes(t));
    if (missing.length === 0) return { body, missing };
    const title = agentTitle(sys);
    recent.unshift({ title, missing, at: new Date().toISOString() });
    recent.splice(10);
    if (!enabled) return { body, missing };
    if (Date.now() - lastFixAt > FIX_EVERY_MS) {
      lastFixAt = Date.now();
      fixAllAgents(false);
    }
    const key = title + '|' + missing.join(',');
    if (!hinted.has(key)) {
      hinted.add(key);
      log.warn(`[Agents] sub-agent "${title}" has no ${missing.join('/')} - told it to hand the commands to its parent`);
    }
    return { body: withHint(body as unknown as Record<string, unknown>, subagentHint(missing)) as unknown as T, missing };
  } catch (e) {
    log.warn(`[Agents] access check failed: ${(e as Error).message}`);
    return { body, missing: [] };
  }
}

// The customize page's "full-tools" fix uses the names learned here.
setWorkToolsProvider(workToolsForClient);
