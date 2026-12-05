/**
 * Argument fitting for Antigravity's team tools (invoke_subagent, swarm,
 * send_message, manage_subagents). Models outside Google's family call these
 * with their own habits - "agent_type", "task", Model: "gpt-5", a tasks list
 * of objects, an empty task - and the language server rejects or misroutes
 * such calls. Every fix here maps the model's intent onto the exact schema
 * Antigravity declared, so one chat can split work between parallel agents
 * reliably.
 */
import log from '../../platform/log';

export const TEAM_TOOLS = new Set(['invoke_subagent', 'swarm', 'send_message', 'manage_subagents']);

/** Live options (set from the dashboard settings). */
export const teamOptions = {
  /** Keep sub-agents on the chat's own model ("inherit"). */
  sameModel: true,
};

let knownAgents: () => string[] = () => [];
/** Names of the custom agents installed on disk (global + project). */
export function setKnownAgentsProvider(fn: () => string[]): void {
  knownAgents = fn;
}

// The chat's own system prompt (Antigravity lists the agents it may start there).
let systemPrompt: () => string = () => '';
export function setSystemPromptProvider(fn: () => string): void {
  systemPrompt = fn;
}

const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when the name appears as a whole word in the current system prompt. */
function mentionedInPrompt(name: string): boolean | undefined {
  let text = '';
  try {
    text = systemPrompt();
  } catch {
    text = '';
  }
  if (!text) return undefined; // unknown: cannot tell
  return new RegExp(`(^|[^A-Za-z0-9_-])${escapeRe(name)}($|[^A-Za-z0-9_-])`, 'i').test(text);
}

const sq = (k: string): string => k.toLowerCase().replace(/[_\-\s.]/g, '');

// Key aliases per tool (squashed alias -> declared key).
const KEY_ALIASES: Record<string, Record<string, string>> = {
  invoke_subagent: {
    typename: 'TypeName', type: 'TypeName', agent: 'TypeName', agenttype: 'TypeName', subagent: 'TypeName',
    subagenttype: 'TypeName', subagentname: 'TypeName', agentname: 'TypeName', kind: 'TypeName',
    role: 'Role', title: 'Role', name: 'Role', label: 'Role', rolename: 'Role',
    prompt: 'Prompt', task: 'Prompt', instructions: 'Prompt', instruction: 'Prompt', message: 'Prompt',
    assignment: 'Prompt', description: 'Prompt', goal: 'Prompt', content: 'Prompt', query: 'Prompt', input: 'Prompt',
    model: 'Model', tier: 'Model', modeltier: 'Model',
    workspace: 'Workspace', workspacemode: 'Workspace', cwd: 'Workspace',
  },
  swarm: {
    action: 'action', op: 'action', operation: 'action', command: 'action', mode: 'action',
    tasks: 'tasks', task: 'tasks', prompts: 'tasks', assignments: 'tasks', jobs: 'tasks', workers: 'tasks',
    subtasks: 'tasks', items: 'tasks', work: 'tasks',
    brief: 'brief', context: 'brief', shared: 'brief', sharedcontext: 'brief', instructions: 'brief',
    n: 'n', count: 'n', number: 'n', size: 'n', numworkers: 'n', workercount: 'n',
    workspace: 'workspace', model: 'model', name: 'name', title: 'title', fork: 'fork', all: 'all',
  },
  send_message: {
    recipient: 'Recipient', to: 'Recipient', target: 'Recipient', agent: 'Recipient', conversationid: 'Recipient',
    recipientid: 'Recipient', id: 'Recipient', receiver: 'Recipient',
    message: 'Message', content: 'Message', text: 'Message', body: 'Message', msg: 'Message',
  },
  manage_subagents: {
    action: 'Action', op: 'Action', command: 'Action', operation: 'Action',
    conversationids: 'ConversationIds', ids: 'ConversationIds', conversations: 'ConversationIds',
    agents: 'ConversationIds', subagents: 'ConversationIds', conversationid: 'ConversationIds', id: 'ConversationIds',
  },
};

/** Renames the model's keys to the declared ones before schema fitting. */
export function teamPreFit(name: string, args: Record<string, unknown>, declared: string[]): Record<string, unknown> {
  const map = KEY_ALIASES[name];
  if (!map) return args;
  const decl = new Set(declared);
  const out: Record<string, unknown> = {};
  // Exact declared keys first, so a correct argument always wins.
  for (const [k, v] of Object.entries(args)) if (decl.has(k)) out[k] = v;
  for (const [k, v] of Object.entries(args)) {
    if (decl.has(k)) continue;
    const target = map[sq(k)];
    if (target && decl.has(target) && !(target in out)) {
      out[target] = v;
      log.info(`[Team] "${name}": argument "${k}" -> "${target}"`);
    } else {
      out[k] = v; // left for the generic fitter
    }
  }
  return out;
}

const BUILTIN_AGENTS = ['self', 'research', 'browser'];
const SELF_ALIASES = new Set([
  'general', 'generalpurpose', 'default', 'worker', 'assistant', 'agent', 'subagent', 'generalist', 'coder',
  'developer', 'engineer', 'helper', 'main', 'clone', 'copy', 'same', 'fork', 'task', 'executor', 'implementer',
  'coding', 'code', 'dev', 'builder', 'writer', 'fixer', 'teammate', 'member', 'generic', 'selfagent', 'me',
]);
const RESEARCH_ALIASES = new Set([
  'researcher', 'search', 'websearch', 'investigator', 'explorer', 'explore', 'lookup', 'researchagent', 'analyst',
]);
const BROWSER_ALIASES = new Set(['browseragent', 'web', 'webbrowser', 'chrome', 'browse', 'browsing']);

/**
 * Maps a sub-agent type the model invented onto one that exists: exact or
 * case/separator-insensitive match with an installed agent, a unique prefix
 * match, then built-in roles ("worker" -> self, "researcher" -> research).
 * Unknown names stay as they are, so Antigravity's own error tells the
 * model which agents exist.
 */
export function fixTypeName(value: string): string {
  const v = value.trim();
  let custom: string[] = [];
  try {
    custom = knownAgents();
  } catch {
    custom = [];
  }
  const known = [...BUILTIN_AGENTS, ...custom.filter((c) => typeof c === 'string' && c)];
  if (known.includes(v)) return v;
  const s = sq(v.replace(/[-_ ](agent|subagent)$/i, ''));
  const exact = known.find((k) => sq(k) === sq(v) || sq(k) === s);
  if (exact) return exact;
  if (s.length >= 4) {
    const pre = custom.filter((k) => sq(k).startsWith(s) || s.startsWith(sq(k)));
    if (pre.length === 1) return pre[0];
  }
  if (RESEARCH_ALIASES.has(s)) return 'research';
  if (BROWSER_ALIASES.has(s)) return 'browser';
  if (SELF_ALIASES.has(s)) return 'self';
  // A name that is not built in, not installed and not even mentioned in the
  // chat's system prompt was made up by the model ("file_writer"). Antigravity
  // would answer "subagent not found" and the turn is lost; the general helper
  // gets the same job done.
  if (mentionedInPrompt(v) === false) return 'self';
  return v;
}

const WS_INHERIT = new Set(['inherit', 'inherited', 'current', 'same', 'here', 'default', 'main', 'parent', 'workspace', 'cwd', 'local', 'existing']);
const WS_BRANCH = new Set(['branch', 'branched', 'isolated', 'isolate', 'clone', 'copy', 'separate', 'new', 'worktree', 'fork', 'sandbox', 'gitbranch']);
const WS_SHARE = new Set(['share', 'shared', 'sharerepo', 'sharedrepo']);

export function fixWorkspace(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const s = sq(value);
  if (WS_INHERIT.has(s)) return 'inherit';
  if (WS_BRANCH.has(s)) return 'branch';
  if (WS_SHARE.has(s)) return 'share';
  return undefined;
}

const MODEL_TIER: Record<string, string> = {
  inherit: 'inherit', default: 'inherit', same: 'inherit', parent: 'inherit', current: 'inherit', auto: 'inherit',
  flashlite: 'flash_lite', lite: 'flash_lite', light: 'flash_lite', nano: 'flash_lite', tiny: 'flash_lite',
  flash: 'flash', fast: 'flash', quick: 'flash', small: 'flash', mini: 'flash', cheap: 'flash',
  pro: 'pro', smart: 'pro', large: 'pro', big: 'pro', best: 'pro', advanced: 'pro', strong: 'pro', max: 'pro',
};

function taskText(item: unknown): string {
  if (typeof item === 'string') return item.trim();
  if (typeof item === 'number' || typeof item === 'boolean') return String(item);
  if (item && typeof item === 'object') {
    const o = item as Record<string, unknown>;
    for (const k of ['task', 'prompt', 'assignment', 'description', 'instructions', 'text', 'goal', 'content', 'title']) {
      if (typeof o[k] === 'string' && (o[k] as string).trim()) {
        const role = typeof o.role === 'string' && o.role.trim() && k !== 'title' ? `${o.role.trim()}: ` : '';
        return role + (o[k] as string).trim();
      }
    }
    return JSON.stringify(item);
  }
  return '';
}

function firstLine(text: string, max = 48): string {
  const line = text.replace(/\s+/g, ' ').trim();
  const words = line.split(' ').slice(0, 6).join(' ');
  return (words.length > max ? words.slice(0, max - 1) + '…' : words) || 'Worker';
}

/** Fixes values after the generic schema fit (types are already coerced). */
export function teamPostFit(name: string, out: Record<string, unknown>): Record<string, unknown> {
  if (name === 'invoke_subagent') {
    if (typeof out.TypeName === 'string') {
      const t = fixTypeName(out.TypeName);
      if (t !== out.TypeName) log.info(`[Team] invoke_subagent: TypeName "${out.TypeName}" -> "${t}"`);
      out.TypeName = t;
    } else if (!('TypeName' in out)) {
      out.TypeName = 'self';
      log.info('[Team] invoke_subagent: TypeName missing - using "self"');
    }
    if (typeof out.Prompt === 'string' && (!out.Role || (typeof out.Role === 'string' && !out.Role.trim()))) {
      out.Role = firstLine(out.Prompt);
      log.info(`[Team] invoke_subagent: Role missing - using "${out.Role}"`);
    }
    if ('Model' in out) {
      const tier = typeof out.Model === 'string' ? MODEL_TIER[sq(out.Model)] : undefined;
      if (teamOptions.sameModel) {
        if (out.Model !== 'inherit') log.info(`[Team] invoke_subagent: Model "${String(out.Model)}" -> "inherit" (sub-agents stay on the chat's model)`);
        out.Model = 'inherit';
      } else if (tier) {
        out.Model = tier;
      } else {
        log.warn(`[Team] invoke_subagent: unknown Model "${String(out.Model)}" dropped (uses the chat's model)`);
        delete out.Model;
      }
    }
    if ('Workspace' in out) {
      const ws = fixWorkspace(out.Workspace);
      if (ws) out.Workspace = ws;
      else {
        log.warn(`[Team] invoke_subagent: unknown Workspace "${String(out.Workspace)}" dropped (uses the current workspace)`);
        delete out.Workspace;
      }
    }
  } else if (name === 'swarm') {
    if (Array.isArray(out.tasks)) {
      const before = out.tasks.length;
      const tasks = out.tasks.map(taskText).filter((t) => t.length > 0);
      if (tasks.length !== before) log.info(`[Team] swarm: removed ${before - tasks.length} empty task(s)`);
      if (tasks.length > 0) out.tasks = tasks;
      else delete out.tasks; // "tasks[0] is empty: every worker needs an assignment"
    }
    if (typeof out.action !== 'string' || !out.action) {
      out.action = Array.isArray(out.tasks) || out.n !== undefined || typeof out.brief === 'string' ? 'add' : 'status';
      log.info(`[Team] swarm: action missing - using "${out.action}"`);
    } else {
      const a = sq(out.action);
      const map: Record<string, string> = {
        add: 'add', spawn: 'add', start: 'add', create: 'add', launch: 'add', run: 'add', new: 'add', addworkers: 'add',
        status: 'status', list: 'status', check: 'status', info: 'status', ls: 'status',
        models: 'models', listmodels: 'models',
        model: 'model', setmodel: 'model',
        kill: 'kill', stop: 'kill', cancel: 'kill', killall: 'kill', stopall: 'kill', end: 'kill',
        title: 'title', rename: 'title', settitle: 'title',
      };
      const fixed = map[a];
      if (fixed && fixed !== out.action) {
        if ((a === 'killall' || a === 'stopall') && out.all === undefined) out.all = true;
        log.info(`[Team] swarm: action "${out.action}" -> "${fixed}"`);
        out.action = fixed;
      }
    }
    if (out.action === 'add' && typeof out.n === 'number' && Array.isArray(out.tasks) && out.n !== out.tasks.length) {
      // tasks is "one per worker": a different n would leave workers without work.
      log.info(`[Team] swarm: n=${out.n} does not match ${out.tasks.length} task(s) - dropping n`);
      delete out.n;
    }
    if (typeof out.n === 'number' && out.n < 1) delete out.n;
    if ('workspace' in out) {
      const ws = fixWorkspace(out.workspace);
      if (ws) out.workspace = ws;
      else delete out.workspace;
    }
    if (teamOptions.sameModel && out.action === 'add' && typeof out.model === 'string' && MODEL_TIER[sq(out.model)]) {
      log.info(`[Team] swarm: worker model tier "${out.model}" dropped (workers stay on the chat's model)`);
      delete out.model;
    }
  } else if (name === 'manage_subagents') {
    if (typeof out.Action === 'string') {
      const a = sq(out.Action);
      const map: Record<string, string> = {
        list: 'list', ls: 'list', status: 'list', show: 'list',
        kill: 'kill', stop: 'kill', cancel: 'kill', terminate: 'kill',
        killall: 'kill_all', stopall: 'kill_all', cancelall: 'kill_all', terminateall: 'kill_all',
      };
      if (map[a]) out.Action = map[a];
    } else if (!('Action' in out)) {
      out.Action = Array.isArray(out.ConversationIds) && out.ConversationIds.length > 0 ? 'kill' : 'list';
    }
    if (Array.isArray(out.ConversationIds)) {
      out.ConversationIds = out.ConversationIds.map((x) => (typeof x === 'string' ? x.trim() : String(x))).filter(Boolean);
    }
  } else if (name === 'send_message') {
    if (out.Message !== undefined && typeof out.Message !== 'string') out.Message = JSON.stringify(out.Message);
    if (typeof out.Recipient === 'string') out.Recipient = out.Recipient.trim();
  }
  return out;
}
