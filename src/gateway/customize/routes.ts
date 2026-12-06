/**
 * Dashboard API for MCP servers, skills and custom agents.
 *
 *   GET  /api/customize/state            everything the page shows
 *   POST /api/customize/workspace/add    {dir}
 *   POST /api/customize/workspace/remove {dir}
 *   POST /api/customize/mcp/preview      {text, name?}  paste → servers (nothing saved)
 *   POST /api/customize/mcp/preset       {id, values}   preset → server (nothing saved)
 *   POST /api/customize/mcp/add          {target, servers, overwrite?}
 *   POST /api/customize/mcp/get          {file, name}   one server, secrets included
 *   POST /api/customize/mcp/save         {file, name, server, newName?}
 *   POST /api/customize/mcp/toggle       {file, name, disabled}
 *   POST /api/customize/mcp/delete       {file, name}
 *   POST /api/customize/mcp/fix          {file, name?, fix}
 *   POST /api/customize/mcp/test         {file, name} | {server}
 *   POST /api/customize/skills/create    {target, name, description, body}
 *   POST /api/customize/skills/install   {target, link}
 *   POST /api/customize/skills/fix       {dir, fix}
 *   POST /api/customize/skills/delete    {dir}
 *   POST /api/customize/agents/get       {file}
 *   POST /api/customize/agents/create    {target, ...agent}
 *   POST /api/customize/agents/update    {file, ...agent}
 *   POST /api/customize/agents/fix       {file, fix}
 *   POST /api/customize/agents/delete    {file}
 *   POST /api/customize/agents/fix-all   {}  sub-agents without tools get the working tools
 *
 * These routes write files that make Antigravity start programs, so every
 * POST must carry "X-ARA-Control: 1". Browsers cannot add that header to a
 * cross-site request without a CORS preflight, which the gateway never grants.
 */

import { installTeamKit, teamKitStatus } from './teamKit';
import type * as http from 'http';
import * as path from 'path';
import { parseTarget, listWorkspaces, addWorkspace, removeWorkspace, globalRoot } from './common';
import * as mcp from './mcp';
import * as skills from './skills';
import * as agents from './subagents';
import { fixAllAgents, subagentAccessState } from '../subagentAccess';

const PREFIX = '/api/customize/';

function mask(v: unknown): unknown {
  if (typeof v !== 'string' || v.length < 9) return v ? '••••' : v;
  return `${v.slice(0, 4)}…${v.slice(-2)}`;
}

function maskServer(s: mcp.McpServer): mcp.McpServer {
  const out: mcp.McpServer = { ...s };
  for (const k of ['env', 'headers'] as const) {
    const o = s[k];
    if (o && typeof o === 'object') out[k] = Object.fromEntries(Object.entries(o).map(([a, b]) => [a, mask(b)])) as Record<string, string>;
  }
  if (Array.isArray(s.args)) {
    out.args = s.args.map((a, i, all) =>
      typeof a === 'string' && (/^(sk-|ghp_|github_pat_|xox[bp]-|AIza)/.test(a) || /^--?(api-?key|token|secret)$/i.test(String(all[i - 1] || ''))) ? String(mask(a)) : a,
    );
  }
  return out;
}

export function customizeState(): unknown {
  const plat = mcp.hostPlatform();
  return {
    platform: plat.win ? 'windows' : process.platform,
    globalRoot: globalRoot(),
    workspaces: listWorkspaces(),
    mcp: mcp.listMcp(plat).map((f) => ({ ...f, servers: f.servers.map((s) => ({ ...s, server: maskServer(s.server) })) })),
    presets: mcp.MCP_PRESETS,
    skills: skills.listSkills(),
    agents: agents.listAgents(),
    toolGroups: agents.TOOL_GROUPS,
    access: subagentAccessState(),
    models: agents.MODEL_TIERS,
    policies: agents.EXEC_POLICIES,
    teamKit: {
      global: teamKitStatus({ scope: 'global' }),
      workspaces: Object.fromEntries(listWorkspaces().map((w) => [w, teamKitStatus({ scope: 'workspace', workspace: w })])),
    },
  };
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function requireMcpFile(file: string): string {
  if (!file || !mcp.knownFile(file)) throw new Error('Not an MCP config file ARA manages.');
  return path.resolve(file);
}

function agentInput(p: Record<string, unknown>): agents.AgentInput {
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : []);
  return {
    name: str(p.name),
    description: str(p.description),
    tools: list(p.tools),
    model: str(p.model) || undefined,
    commandExecutionPolicy: str(p.commandExecutionPolicy) || undefined,
    mainAgent: p.mainAgent !== false,
    subagent: p.subagent !== false,
    skills: list(p.skills),
    prompt: str(p.prompt),
  };
}

/** Returns true when the request was one of these routes (fully handled). */
export function handleCustomizeRoute(req: http.IncomingMessage, res: http.ServerResponse, body: string): boolean {
  const url = (req.url || '').split('?')[0];
  if (!url.startsWith(PREFIX)) return false;
  const route = url.slice(PREFIX.length);

  const json = (code: number, payload: unknown): void => {
    if (res.headersSent) return;
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(payload));
  };
  const fail = (e: unknown) => json(400, { error: (e as Error).message || String(e) });

  try {
    if (req.method === 'GET' && route === 'state') {
      json(200, customizeState());
      return true;
    }
    if (req.method !== 'POST') {
      json(405, { error: 'Method not allowed' });
      return true;
    }
    if (req.headers['x-ara-control'] !== '1') {
      json(403, { error: 'Missing X-ARA-Control header.' });
      return true;
    }
    const p = (body ? JSON.parse(body) : {}) as Record<string, unknown>;
    const ok = (extra: Record<string, unknown> = {}) => json(200, { ok: true, ...extra, state: customizeState() });

    switch (route) {
      case 'workspace/add':
        return ok({ dir: addWorkspace(str(p.dir)) }), true;
      case 'workspace/remove':
        removeWorkspace(str(p.dir));
        return ok(), true;

      case 'mcp/preview': {
        const r = mcp.importSnippet(str(p.text), undefined, str(p.name) || undefined);
        if (!Object.keys(r.servers).length) throw new Error('Nothing to add was found in the pasted text.');
        const plat = mcp.hostPlatform();
        const checks = Object.fromEntries(Object.entries(r.servers).map(([n, s]) => [n, mcp.checkServer(n, s, plat, 'global')]));
        json(200, { ...r, checks });
        return true;
      }
      case 'mcp/preset': {
        const values = (p.values && typeof p.values === 'object' ? p.values : {}) as Record<string, string>;
        const r = mcp.presetServer(str(p.id), values);
        json(200, { servers: { [r.name]: r.server }, notes: [], checks: { [r.name]: mcp.checkServer(r.name, r.server, mcp.hostPlatform(), 'global') } });
        return true;
      }
      case 'mcp/add': {
        const servers = p.servers as Record<string, mcp.McpServer>;
        if (!servers || typeof servers !== 'object' || !Object.keys(servers).length) throw new Error('No servers to add.');
        for (const [n, s] of Object.entries(servers)) {
          if (!/^[A-Za-z0-9_.-]{1,64}$/.test(n)) throw new Error(`Server name "${n}": use letters, digits, "-", "_" or "." only.`);
          if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error(`Server "${n}" is not an object.`);
        }
        const added = mcp.addServers(parseTarget(p.target), servers, p.overwrite === true);
        return ok({ added }), true;
      }
      case 'mcp/get': {
        const file = requireMcpFile(str(p.file));
        const entry = mcp.listMcp().find((f) => path.resolve(f.file) === file)?.servers.find((s) => s.name === str(p.name));
        if (!entry) throw new Error('Server not found.');
        json(200, { server: entry.server });
        return true;
      }
      case 'mcp/save': {
        const file = requireMcpFile(str(p.file));
        const server = typeof p.server === 'string' ? (mcp.parseLooseJson(p.server) as mcp.McpServer) : (p.server as mcp.McpServer);
        if (!server || typeof server !== 'object' || Array.isArray(server)) throw new Error('The server must be a JSON object.');
        const name = str(p.name);
        const newName = str(p.newName).trim() || name;
        if (!/^[A-Za-z0-9_.-]{1,64}$/.test(newName)) throw new Error('Use letters, digits, "-", "_" or "." in the name.');
        if (newName !== name) {
          const f = mcp.listMcp().find((x) => path.resolve(x.file) === file);
          if (f?.servers.some((s) => s.name === newName)) throw new Error(`A server named "${newName}" already exists.`);
          mcp.updateServer(file, name, () => null);
          mcp.putServer(file, newName, server);
        } else mcp.updateServer(file, name, () => server);
        return ok(), true;
      }
      case 'mcp/toggle': {
        const file = requireMcpFile(str(p.file));
        mcp.updateServer(file, str(p.name), (s) => {
          if (p.disabled === true) s.disabled = true;
          else delete s.disabled;
          return s;
        });
        return ok(), true;
      }
      case 'mcp/delete': {
        const file = requireMcpFile(str(p.file));
        mcp.updateServer(file, str(p.name), () => null);
        return ok(), true;
      }
      case 'mcp/fix': {
        const fix = str(p.fix);
        const file = fix === 'migrate-legacy' ? str(p.file) || path.join(globalRoot(), 'mcp_config.json') : requireMcpFile(str(p.file));
        const message = mcp.applyFix(file, str(p.name) || undefined, fix);
        return ok({ message }), true;
      }
      case 'mcp/test': {
        let server: mcp.McpServer | undefined;
        if (p.server && typeof p.server === 'object') server = p.server as mcp.McpServer;
        else {
          const file = requireMcpFile(str(p.file));
          server = mcp.listMcp().find((f) => path.resolve(f.file) === file)?.servers.find((s) => s.name === str(p.name))?.server;
        }
        if (!server) throw new Error('Server not found.');
        mcp
          .testServer(server, 90_000)
          .then((r) => json(200, r))
          .catch((e) => json(200, { ok: false, ms: 0, tools: [], error: (e as Error).message }));
        return true;
      }

      case 'skills/create': {
        const dir = skills.createSkill(parseTarget(p.target), { name: str(p.name), description: str(p.description), body: str(p.body) });
        return ok({ dir }), true;
      }
      case 'skills/install': {
        skills
          .installFromGitHub(parseTarget(p.target), str(p.link))
          .then((r) => (r.choices ? json(200, { ok: true, choices: r.choices }) : ok({ installed: r.installed, dir: r.dir })))
          .catch(fail);
        return true;
      }
      case 'skills/fix':
        return ok({ message: skills.fixSkill(str(p.dir), str(p.fix)) }), true;
      case 'skills/delete':
        return ok({ trash: skills.deleteSkill(str(p.dir)) }), true;

      case 'agents/get': {
        const info = agents.listAgents().find((a) => path.resolve(a.file) === path.resolve(str(p.file)));
        if (!info) throw new Error('Agent not found.');
        json(200, { agent: info, prompt: agents.readAgentPrompt(info.file) });
        return true;
      }
      case 'agents/create':
        return ok({ file: agents.createAgent(parseTarget(p.target), agentInput(p)) }), true;
      case 'agents/update':
        return ok({ file: agents.updateAgent(str(p.file), agentInput(p)) }), true;
      case 'agents/fix':
        return ok({ message: agents.fixAgent(str(p.file), str(p.fix)) }), true;
      case 'agents/fix-all': {
        const r = fixAllAgents(false);
        return ok({ fixed: r.fixed, skipped: r.skipped }), true;
      }
      case 'agents/delete':
        return ok({ trash: agents.deleteAgent(str(p.file)) }), true;
      case 'team/install':
        return ok({ result: installTeamKit(parseTarget(p.target)) }), true;
    }
    json(404, { error: 'Unknown route' });
    return true;
  } catch (e) {
    fail(e);
    return true;
  }
}
