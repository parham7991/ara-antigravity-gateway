/**
 * Custom agents / subagents (.agents/agents/<name>.md): find, check, fix, create.
 *
 * Antigravity's own docs list a known issue: a misspelled tool name in an
 * agent's "tools" list can make the subagent hang. Other frequent problems:
 * agent files saved straight into .agents/ (never discovered), a model tier
 * that does not exist, both mainAgent and subagent turned off, and skills
 * paths that point nowhere.
 */

import * as fs from 'fs';
import * as path from 'path';
import { Issue, Target, globalRoot, rootFor, listWorkspaces, writeFileSafe, moveInto, moveToTrash, NAME_RE, slugName, closest, worst } from './common';
import { parseFrontmatter, writeFrontmatter, FrontValue } from './frontmatter';

/** Tools of the Antigravity App 2.37/2.38 agent (captured from real requests). */
export const APP_TOOLS = [
  'read_file', 'write_file', 'edit_file', 'run_command', 'search_web', 'ask_question',
  'manage_task', 'update_focus', 'update_steps', 'schedule', 'run_workflow',
  'invoke_subagent', 'define_subagent', 'manage_subagents', 'send_message', 'swarm',
  'call_mcp_tool', 'list_resources', 'read_resource', 'search_marketplace', 'list_plugin_accounts',
];

/** Tool names used by the Antigravity IDE agent (found in the 2.38 language server). */
export const IDE_TOOLS = [
  'view_file', 'view_file_outline', 'view_code_item', 'view_content_chunk', 'list_dir', 'find_by_name',
  'grep_search', 'codebase_search', 'write_to_file', 'replace_file_content', 'multi_replace_file_content',
  'command_status', 'send_command_input', 'read_terminal', 'read_url_content', 'browser_subagent',
  'generate_image', 'task_boundary', 'notify_user', 'open_browser_url', 'read_browser_page', 'capture_browser_screenshot',
];

export const KNOWN_TOOLS = [...APP_TOOLS, ...IDE_TOOLS];

/**
 * Tools a working sub-agent gets from the "full-tools" fix. ARA learns the
 * exact names from the main agent's requests (see subagentAccess.ts); until
 * then the App names are used.
 */
let workTools: () => string[] = () => [
  'read_file', 'write_file', 'edit_file', 'run_command', 'search_web', 'manage_task',
  'send_message', 'schedule', 'call_mcp_tool', 'list_resources', 'read_resource',
];
export function setWorkToolsProvider(fn: () => string[]): void {
  workTools = fn;
}
/** The working tool list for this machine's Antigravity build. */
export function currentWorkTools(): string[] {
  return workTools();
}
/** Main-agent extras added when the fixed agent can also be picked as the main agent. */
const MAIN_EXTRAS = ['ask_question', 'update_steps', 'invoke_subagent', 'manage_subagents'];

export const TOOL_GROUPS: { label: string; tools: string[] }[] = [
  { label: 'Files', tools: ['read_file', 'write_file', 'edit_file'] },
  { label: 'Commands', tools: ['run_command'] },
  { label: 'Web', tools: ['search_web'] },
  { label: 'Planning', tools: ['manage_task', 'update_focus', 'update_steps', 'ask_question', 'schedule', 'run_workflow'] },
  { label: 'Team', tools: ['invoke_subagent', 'define_subagent', 'manage_subagents', 'send_message', 'swarm'] },
  { label: 'MCP & plugins', tools: ['call_mcp_tool', 'list_resources', 'read_resource', 'search_marketplace', 'list_plugin_accounts'] },
  { label: 'Antigravity IDE', tools: IDE_TOOLS },
];

export const MODEL_TIERS = ['inherit', 'flash', 'flash_lite', 'pro'];
export const EXEC_POLICIES = ['off', 'auto', 'eager', 'sandbox'];
const KNOWN_KEYS = ['name', 'description', 'tools', 'mainAgent', 'subagent', 'model', 'commandExecutionPolicy', 'permissionMode', 'mcpServers', 'skills', 'plugins', 'kind', 'hooks'];
const NOT_AGENTS = new Set(['agents.md', 'gemini.md', 'readme.md', 'claude.md', 'changelog.md']);

export interface AgentInfo {
  name: string;
  file: string;
  location: string;
  kind: 'global' | 'workspace' | 'misplaced';
  workspace?: string;
  description: string;
  model: string;
  tools: string[];
  skills: string[];
  mainAgent: boolean;
  subagent: boolean;
  policy: string;
  editable: boolean;
  status: 'ok' | 'warn' | 'error';
  issues: Issue[];
}

interface AgentPlace {
  file: string;
  location: string;
  kind: AgentInfo['kind'];
  workspace?: string;
  root: string;
}

function agentFilesIn(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isFile() && e.name.toLowerCase().endsWith('.md')) out.push(path.join(dir, e.name));
    else if (e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'agent.md'))) out.push(path.join(dir, e.name, 'agent.md'));
  }
  return out;
}

function looksLikeAgent(file: string): boolean {
  if (NOT_AGENTS.has(path.basename(file).toLowerCase())) return false;
  try {
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    const keys = Object.keys(fm.data).concat(fm.complex);
    return fm.closed && keys.includes('description') && keys.some((k) => ['tools', 'model', 'subagent', 'mainAgent', 'commandExecutionPolicy'].includes(k));
  } catch {
    return false;
  }
}

export function agentPlaces(): AgentPlace[] {
  const out: AgentPlace[] = [];
  const g = globalRoot();
  for (const f of agentFilesIn(path.join(g, 'agents'))) out.push({ file: f, location: 'Global (all projects)', kind: 'global', root: g });
  for (const ws of listWorkspaces()) {
    const root = path.join(ws, '.agents');
    for (const f of agentFilesIn(path.join(root, 'agents'))) out.push({ file: f, location: path.basename(ws), kind: 'workspace', workspace: ws, root });
    // agent files saved in the wrong place
    const wrong: string[] = [];
    if (fs.existsSync(root)) for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isFile() && e.name.toLowerCase().endsWith('.md')) wrong.push(path.join(root, e.name));
    for (const alt of ['agent', 'subagents', 'sub-agents']) wrong.push(...agentFilesIn(path.join(root, alt)));
    for (const alt of ['.agent', '_agents', '_agent']) wrong.push(...agentFilesIn(path.join(ws, alt, 'agents')));
    for (const f of wrong) if (looksLikeAgent(f)) out.push({ file: f, location: `${path.basename(ws)} (wrong folder)`, kind: 'misplaced', workspace: ws, root });
  }
  return out;
}

const asList = (v: FrontValue | undefined): string[] =>
  Array.isArray(v) ? v.map(String) : typeof v === 'string' && v.trim() ? v.split(',').map((x) => x.trim()).filter(Boolean) : [];

export function inspectAgent(p: AgentPlace, allNames?: Map<string, number>): AgentInfo {
  const issues: Issue[] = [];
  const text = fs.readFileSync(p.file, 'utf8');
  const fm = parseFrontmatter(text);
  const base = path.basename(p.file) === 'agent.md' ? path.basename(path.dirname(p.file)) : path.basename(p.file, path.extname(p.file));
  if (!fm.present) issues.push({ level: 'error', code: 'no-frontmatter', message: 'The file must start with a "---" frontmatter block (name, description, tools…).' });
  else if (!fm.closed) issues.push({ level: 'error', code: 'unclosed', message: 'The frontmatter has no closing "---" line.' });
  for (const e of fm.errors) issues.push({ level: 'warn', code: 'yaml', message: `Frontmatter ${e}.` });
  const d = fm.data;
  const name = typeof d.name === 'string' ? d.name : '';
  const description = typeof d.description === 'string' ? d.description : '';
  if (p.kind === 'misplaced') {
    issues.push({ level: 'error', code: 'misplaced', message: `Antigravity only finds agents in .agents/agents/. This file is never loaded.`, fix: 'move' });
  }
  if (fm.closed) {
    if (!name) issues.push({ level: 'error', code: 'no-name', message: '"name" is required.', fix: 'set-name' });
    else if (!NAME_RE.test(name)) issues.push({ level: 'error', code: 'bad-name', message: `Name "${name}" must be lowercase letters, digits and hyphens, starting with a letter.`, fix: 'set-name' });
    if (!description) issues.push({ level: 'error', code: 'no-description', message: '"description" is required; the main agent picks subagents by it.' });
    else if (description.length < 30) issues.push({ level: 'info', code: 'short-description', message: 'Short description. Say what this agent is for and when to call it.' });
  }
  const toolsRaw = d.tools;
  const tools = asList(toolsRaw);
  if (typeof toolsRaw === 'string') issues.push({ level: 'warn', code: 'tools-string', message: '"tools" should be a list.', fix: 'fix-tools' });
  const bad = tools.filter((t) => !KNOWN_TOOLS.includes(t) && !/^mcp_/.test(t));
  if (bad.length) {
    const hints = bad.map((t) => {
      const c = closest(t, KNOWN_TOOLS);
      return c ? `${t} → ${c}` : `${t} (unknown)`;
    });
    issues.push({ level: 'error', code: 'unknown-tools', message: `Unknown tool name(s): ${hints.join(', ')}. Antigravity's docs warn this can make the subagent hang.`, fix: 'fix-tools' });
  }
  // No tools list: Antigravity's default is an empty list, so the agent can
  // read and search but cannot run commands or change files.
  if (fm.closed && d.subagent !== false && tools.length === 0 && typeof toolsRaw !== 'string') {
    issues.push({
      level: 'warn',
      code: 'no-tools',
      message: 'No "tools" list: as a sub-agent it can only read and search - no commands, no file edits. Give it the same working tools as the main agent.',
      fix: 'full-tools',
    });
  }
  const dup = tools.filter((t, i) => tools.indexOf(t) !== i);
  if (dup.length) issues.push({ level: 'info', code: 'dup-tools', message: `Listed twice: ${[...new Set(dup)].join(', ')}.`, fix: 'fix-tools' });
  const model = d.model === undefined || d.model === null ? 'inherit' : String(d.model);
  if (!MODEL_TIERS.includes(model)) issues.push({ level: 'warn', code: 'model', message: `Model "${model}" is not one of ${MODEL_TIERS.join(', ')}. With ARA, "inherit" uses the model you picked in the chat.`, fix: 'model-inherit' });
  const policy = d.commandExecutionPolicy === undefined || d.commandExecutionPolicy === null ? 'sandbox' : String(d.commandExecutionPolicy);
  if (!EXEC_POLICIES.includes(policy)) issues.push({ level: 'warn', code: 'policy', message: `commandExecutionPolicy "${policy}" is not one of ${EXEC_POLICIES.join(', ')}.` });
  const mainAgent = d.mainAgent !== false;
  const subagent = d.subagent !== false;
  if (!mainAgent && !subagent) issues.push({ level: 'error', code: 'unusable', message: 'Both mainAgent and subagent are false, so the agent can never run.' });
  // A main agent with a fixed tool list but no way to start helpers cannot
  // split work between parallel sub-agents.
  if (mainAgent && tools.length > 0 && !tools.includes('invoke_subagent') && !tools.includes('swarm')) {
    issues.push({ level: 'info', code: 'no-team-tools', message: 'This agent cannot start sub-agents: add invoke_subagent (and swarm) to its tools to let it split work in parallel.', fix: 'add-team-tools' });
  }
  if (subagent && !mainAgent && (tools.includes('invoke_subagent') || tools.includes('swarm'))) {
    issues.push({ level: 'info', code: 'nested-team', message: 'This subagent can start its own sub-agents. Nested teams multiply requests and rate limits; remove invoke_subagent/swarm unless you need it.' });
  }
  const skills = asList(d.skills);
  for (const s of skills) {
    const rel = s.replace(/^\.?\/?/, '');
    const short = rel.replace(/^skills\//, '');
    const found = [path.join(p.root, rel), path.join(p.root, 'skills', short), path.join(globalRoot(), 'skills', short)].some((x) => fs.existsSync(path.join(x, 'SKILL.md')));
    if (!found) issues.push({ level: 'warn', code: 'skill-missing', message: `Skill "${s}" was not found in this project or the global skills folder.` });
  }
  const unknownKeys = Object.keys(d).concat(fm.complex).filter((k) => !KNOWN_KEYS.includes(k));
  if (unknownKeys.length) issues.push({ level: 'info', code: 'unknown-keys', message: `Unknown setting(s), ignored by Antigravity: ${unknownKeys.join(', ')}.` });
  if (fm.closed && !fm.body.trim()) issues.push({ level: 'warn', code: 'empty-body', message: 'No instructions after the frontmatter; the agent gets no system prompt.' });
  if (name && allNames && (allNames.get(`${p.workspace || ''}|${name}`) || 0) > 1) issues.push({ level: 'warn', code: 'duplicate', message: `Another agent is also named "${name}".` });
  return {
    name: name || base,
    file: p.file,
    location: p.location,
    kind: p.kind,
    workspace: p.workspace,
    description,
    model,
    tools,
    skills,
    mainAgent,
    subagent,
    policy,
    editable: fm.closed && fm.complex.length === 0,
    status: worst(issues),
    issues,
  };
}

export function listAgents(): AgentInfo[] {
  const places = agentPlaces();
  const names = new Map<string, number>();
  for (const p of places) {
    if (p.kind === 'misplaced') continue;
    try {
      const n = parseFrontmatter(fs.readFileSync(p.file, 'utf8')).data.name;
      if (typeof n === 'string') names.set(`${p.workspace || ''}|${n}`, (names.get(`${p.workspace || ''}|${n}`) || 0) + 1);
    } catch {
      /* unreadable */
    }
  }
  return places.map((p) => inspectAgent(p, names));
}

function placeOf(file: string): AgentPlace {
  const abs = path.resolve(file);
  const p = agentPlaces().find((x) => path.resolve(x.file) === abs);
  if (!p) throw new Error('Not an agent file ARA manages.');
  return p;
}

function rewrite(file: string, change: (data: Record<string, FrontValue>) => void): void {
  const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  if (!fm.closed) throw new Error('Fix the frontmatter first.');
  if (fm.complex.length) throw new Error(`This file has nested settings (${fm.complex.join(', ')}); edit it by hand.`);
  const data = { ...fm.data };
  change(data);
  writeFileSafe(file, writeFrontmatter(data, fm.body));
}

export function fixAgent(file: string, fix: string): string {
  const p = placeOf(file);
  const base = path.basename(file) === 'agent.md' ? path.basename(path.dirname(file)) : path.basename(file, path.extname(file));
  if (fix === 'move') {
    const dest = path.join(p.root, 'agents', path.basename(file) === 'agent.md' ? base : path.basename(file));
    moveInto(path.basename(file) === 'agent.md' ? path.dirname(file) : file, dest);
    return `Moved to ${dest}.`;
  }
  if (fix === 'set-name') {
    let n = '';
    rewrite(file, (d) => {
      n = slugName(String(d.name || base));
      d.name = n;
    });
    return `Name is now "${n}".`;
  }
  if (fix === 'fix-tools') {
    const changes: string[] = [];
    rewrite(file, (d) => {
      const out: string[] = [];
      for (const t of asList(d.tools)) {
        let v = t;
        if (!KNOWN_TOOLS.includes(t) && !/^mcp_/.test(t)) {
          const c = closest(t, KNOWN_TOOLS);
          if (!c) {
            changes.push(`removed ${t}`);
            continue;
          }
          changes.push(`${t} → ${c}`);
          v = c;
        }
        if (!out.includes(v)) out.push(v);
      }
      d.tools = out;
    });
    return changes.length ? `Tools fixed: ${changes.join(', ')}.` : 'Tools cleaned up.';
  }
  if (fix === 'add-team-tools') {
    const added: string[] = [];
    rewrite(file, (d) => {
      const list = asList(d.tools);
      for (const t of ['invoke_subagent', 'send_message', 'manage_subagents']) {
        if (!list.includes(t)) {
          list.push(t);
          added.push(t);
        }
      }
      d.tools = list;
    });
    return added.length ? `Added: ${added.join(', ')}.` : 'Team tools were already there.';
  }
  if (fix === 'full-tools') {
    const added: string[] = [];
    let policy = '';
    rewrite(file, (d) => {
      const list = asList(d.tools);
      const base = workTools();
      // The extras are App names; IDE builds name their tools differently.
      const want = [...base, ...(d.mainAgent !== false && base.includes('read_file') ? MAIN_EXTRAS : [])];
      for (const t of want) {
        if (!list.includes(t)) {
          list.push(t);
          added.push(t);
        }
      }
      d.tools = list;
      // The default policy is "sandbox"; background sub-agents that work on
      // servers need the normal one (risky commands still ask first).
      if (d.commandExecutionPolicy === undefined || d.commandExecutionPolicy === null || d.commandExecutionPolicy === '') {
        d.commandExecutionPolicy = 'auto';
        policy = ' Commands: auto.';
      }
    });
    return (added.length ? `Added tools: ${added.join(', ')}.` : 'It already had the working tools.') + policy;
  }
  if (fix === 'model-inherit') {
    rewrite(file, (d) => {
      d.model = 'inherit';
    });
    return 'Model set to inherit.';
  }
  throw new Error(`Unknown fix "${fix}".`);
}

export interface AgentInput {
  name: string;
  description: string;
  tools?: string[];
  model?: string;
  commandExecutionPolicy?: string;
  mainAgent?: boolean;
  subagent?: boolean;
  skills?: string[];
  prompt: string;
}

function agentData(input: AgentInput): Record<string, FrontValue> {
  const name = slugName(input.name);
  if (!name) throw new Error('Give the agent a name.');
  const description = (input.description || '').trim().replace(/\s+/g, ' ');
  if (!description) throw new Error('A description is required: what this agent does and when to call it.');
  const tools = [...new Set((input.tools || []).map((t) => t.trim()).filter(Boolean))];
  const bad = tools.filter((t) => !KNOWN_TOOLS.includes(t) && !/^mcp_/.test(t));
  if (bad.length) throw new Error(`Unknown tool name(s): ${bad.join(', ')}.`);
  const model = input.model || 'inherit';
  if (!MODEL_TIERS.includes(model)) throw new Error(`Model must be one of ${MODEL_TIERS.join(', ')}.`);
  const policy = input.commandExecutionPolicy || 'sandbox';
  if (!EXEC_POLICIES.includes(policy)) throw new Error(`Command policy must be one of ${EXEC_POLICIES.join(', ')}.`);
  if (input.mainAgent === false && input.subagent === false) throw new Error('Turn on "main agent" or "subagent" (or both).');
  return {
    name,
    description,
    tools: tools.length ? tools : null,
    model,
    commandExecutionPolicy: policy,
    mainAgent: input.mainAgent !== false,
    subagent: input.subagent !== false,
    skills: input.skills && input.skills.length ? input.skills : null,
  };
}

export function createAgent(t: Target, input: AgentInput): string {
  const data = agentData(input);
  const file = path.join(rootFor(t), 'agents', `${data.name}.md`);
  if (fs.existsSync(file) || fs.existsSync(path.join(rootFor(t), 'agents', String(data.name), 'agent.md'))) throw new Error(`An agent named "${data.name}" already exists here.`);
  writeFileSafe(file, writeFrontmatter(data, input.prompt.trim() || `# ${data.name}\n\nYou are …`), false);
  return file;
}

export function updateAgent(file: string, input: AgentInput): string {
  const p = placeOf(file);
  if (p.kind === 'misplaced') throw new Error('Move the file into .agents/agents first.');
  const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  if (fm.complex.length) throw new Error(`This file has nested settings (${fm.complex.join(', ')}); edit it by hand.`);
  const data = agentData(input);
  // keep settings the form does not show
  for (const [k, v] of Object.entries(fm.data)) if (!(k in data)) data[k] = v;
  writeFileSafe(file, writeFrontmatter(data, input.prompt.trim() || fm.body));
  return file;
}

export function readAgentPrompt(file: string): string {
  placeOf(file);
  return parseFrontmatter(fs.readFileSync(file, 'utf8')).body.trim();
}

export function deleteAgent(file: string): string {
  const p = placeOf(file);
  return moveToTrash(path.basename(p.file) === 'agent.md' ? path.dirname(p.file) : p.file);
}
