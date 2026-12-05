import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { parseFrontmatter, writeFrontmatter } from '../src/gateway/customize/frontmatter';
import { closest, slugName, addWorkspace, listWorkspaces, writeFileSafe } from '../src/gateway/customize/common';
import {
  importSnippet,
  windowsFix,
  checkServer,
  listMcp,
  applyFix,
  addServers,
  testStdio,
  presetServer,
  parseLooseJson,
  splitCommandLine,
  nameFromPackage,
  knownFile,
  type Platform,
} from '../src/gateway/customize/mcp';
import { listSkills, fixSkill, createSkill, parseGitHub, installFromGitHub } from '../src/gateway/customize/skills';
import { handleCustomizeRoute } from '../src/gateway/customize/routes';
import { listAgents, fixAgent, createAgent, updateAgent, KNOWN_TOOLS } from '../src/gateway/customize/subagents';

const win = (found: Record<string, string> = {}): Platform => ({ win: true, which: (n) => found[n.toLowerCase()] ?? null });
const nix = (found: string[] = ['npx', 'node', 'uvx']): Platform => ({ win: false, which: (n) => (found.includes(n) ? `/usr/bin/${n}` : null) });
const WIN_NODE = { npx: 'C:\\Program Files\\nodejs\\npx.cmd', node: 'C:\\Program Files\\nodejs\\node.exe', uvx: 'C:\\Users\\u\\.local\\bin\\uvx.exe' };

let tmp = '';
let home = '';
const env = { ...process.env };

function write(file: string, text: string): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-cust-'));
  home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  process.env.ARA_HOME_OVERRIDE = home;
  process.env.ARA_DATA_DIR = path.join(tmp, 'data');
});
afterEach(() => {
  process.env = { ...env };
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('frontmatter', () => {
  it('reads scalars, lists, blocks and nested maps', () => {
    const fm = parseFrontmatter(
      '---\nname: my-agent\ndescription: "Does: things"\ntools: [read_file, "run_command"]\nskills:\n  - a\n  - b\nsubagent: false\nnote: |\n  line 1\n  line 2\nmcpServers:\n  - name: x\n    command: y\n---\n# Body\ntext\n',
    );
    expect(fm.closed).toBe(true);
    expect(fm.data.name).toBe('my-agent');
    expect(fm.data.description).toBe('Does: things');
    expect(fm.data.tools).toEqual(['read_file', 'run_command']);
    expect(fm.data.skills).toEqual(['a', 'b']);
    expect(fm.data.subagent).toBe(false);
    expect(fm.data.note).toBe('line 1\nline 2');
    expect(fm.complex).toContain('mcpServers');
    expect(fm.body.trim()).toBe('# Body\ntext');
  });

  it('flags missing or unclosed frontmatter', () => {
    expect(parseFrontmatter('# just text').present).toBe(false);
    const u = parseFrontmatter('---\nname: x\ndescription: y\n# body');
    expect(u.present).toBe(true);
    expect(u.closed).toBe(false);
  });

  it('round-trips through writeFrontmatter', () => {
    const text = writeFrontmatter({ name: 'a-b', description: 'Use when: "quoted" #hash', tools: ['read_file'], subagent: true, skip: null }, 'Body\n');
    const fm = parseFrontmatter(text);
    expect(fm.data).toEqual({ name: 'a-b', description: 'Use when: "quoted" #hash', tools: ['read_file'], subagent: true });
    expect(fm.body.trim()).toBe('Body');
  });
});

describe('helpers', () => {
  it('suggests close names and makes valid slugs', () => {
    expect(closest('run_comand', KNOWN_TOOLS)).toBe('run_command');
    expect(closest('readFile', KNOWN_TOOLS)).toBe('read_file');
    expect(closest('totally_unrelated_tool', KNOWN_TOOLS)).toBeNull();
    expect(slugName('My Cool Skill!')).toBe('my-cool-skill');
    expect(slugName('123 go')).toMatch(/^[a-z]/);
  });

  it('parses loose JSON with comments and trailing commas', () => {
    expect(parseLooseJson('// c\n{ "a": "http://x//y", /* b */ "b": [1,2,], }')).toEqual({ a: 'http://x//y', b: [1, 2] });
  });

  it('splits command lines like a shell', () => {
    expect(splitCommandLine('npx -y "a b" \'c d\' e')).toEqual(['npx', '-y', 'a b', 'c d', 'e']);
    expect(nameFromPackage('@modelcontextprotocol/server-filesystem')).toBe('filesystem');
    expect(nameFromPackage('@playwright/mcp@latest')).toBe('mcp');
    expect(nameFromPackage('firecrawl-mcp')).toBe('firecrawl');
  });

  it('writes atomically with a backup', () => {
    const f = path.join(tmp, 'x', 'a.json');
    writeFileSafe(f, '1');
    writeFileSafe(f, '2');
    expect(fs.readFileSync(f, 'utf8')).toBe('2');
    expect(fs.readFileSync(f + '.ara-bak', 'utf8')).toBe('1');
  });
});

describe('MCP import', () => {
  it('reads Claude/Cursor JSON', () => {
    const r = importSnippet('{ "mcpServers": { "memory": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-memory"] } } }', nix());
    expect(r.servers.memory).toEqual({ command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'] });
  });

  it('converts VS Code format (servers, type, url, inputs)', () => {
    const r = importSnippet('{ "inputs": [], "servers": { "gh": { "type": "http", "url": "https://api.githubcopilot.com/mcp/" } } }', nix());
    expect(r.servers.gh).toEqual({ serverUrl: 'https://api.githubcopilot.com/mcp/' });
    expect(r.notes.join(' ')).toMatch(/inputs/);
    const r2 = importSnippet('{ "mcp": { "servers": { "x": { "url": "https://a.b/mcp" } } } }', nix());
    expect(r2.servers.x.serverUrl).toBe('https://a.b/mcp');
  });

  it('bridges old SSE servers through mcp-remote', () => {
    const r = importSnippet('{ "mcpServers": { "old": { "type": "sse", "url": "https://x.y/sse", "headers": { "Authorization": "Bearer t" } } } }', nix());
    expect(r.servers.old).toEqual({ command: 'npx', args: ['-y', 'mcp-remote', 'https://x.y/sse', '--header', 'Authorization:Bearer t'] });
  });

  it('wraps npx in cmd /c on Windows', () => {
    const r = importSnippet('npx -y @upstash/context7-mcp', win(WIN_NODE));
    const [name, s] = Object.entries(r.servers)[0];
    expect(name).toBe('context7');
    expect(s).toEqual({ command: 'cmd', args: ['/c', 'npx', '-y', '@upstash/context7-mcp'] });
  });

  it('reads a bare URL and env-prefixed commands', () => {
    expect(importSnippet('https://mcp.context7.com/mcp', nix()).servers).toEqual({ context7: { serverUrl: 'https://mcp.context7.com/mcp' } });
    const r = importSnippet('API_KEY=abc npx -y firecrawl-mcp', nix());
    expect(r.servers.firecrawl).toEqual({ command: 'npx', args: ['-y', 'firecrawl-mcp'], env: { API_KEY: 'abc' } });
  });

  it('reads "claude mcp add" lines with options', () => {
    const a = importSnippet('claude mcp add context7 -s user -e KEY=1 -- npx -y @upstash/context7-mcp --api-key sk-1', nix());
    expect(a.servers).toEqual({ context7: { command: 'npx', args: ['-y', '@upstash/context7-mcp', '--api-key', 'sk-1'], env: { KEY: '1' } } });
    const b = importSnippet('claude mcp add --transport http github https://api.githubcopilot.com/mcp/ -H "Authorization: Bearer x"', nix());
    expect(b.servers).toEqual({ github: { serverUrl: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer x' } } });
    const c = importSnippet('claude mcp add --transport sse asana https://mcp.asana.com/sse', nix());
    expect(c.servers.asana.args).toEqual(['-y', 'mcp-remote', 'https://mcp.asana.com/sse']);
    const d = importSnippet('gemini mcp add playwright npx @playwright/mcp@latest', nix());
    expect(d.servers.playwright).toEqual({ command: 'npx', args: ['@playwright/mcp@latest'] });
  });

  it('joins multi-line commands', () => {
    const r = importSnippet('npx -y \\\n  @modelcontextprotocol/server-filesystem \\\n  /data', nix());
    expect(Object.values(r.servers)[0].args).toEqual(['-y', '@modelcontextprotocol/server-filesystem', '/data']);
  });

  it('rejects text without a server', () => {
    expect(() => importSnippet('{ "foo": 1 }', nix())).toThrow();
    expect(() => importSnippet('', nix())).toThrow();
  });

  it('fills presets', () => {
    const g = presetServer('github', { Authorization: 'ghp_x' }, nix());
    expect(g.server.headers).toEqual({ Authorization: 'Bearer ghp_x' });
    const f = presetServer('filesystem', { DIR: 'C:\\My Files' }, win(WIN_NODE));
    expect(f.server.args).toEqual(['/c', 'npx', '-y', '@modelcontextprotocol/server-filesystem', 'C:\\My Files']);
    expect(() => presetServer('brave-search', {}, nix())).toThrow(/required/);
  });
});

describe('MCP checks', () => {
  it('finds Windows .cmd shims and missing programs', () => {
    expect(windowsFix({ command: 'npx', args: ['-y', 'x'] }, win(WIN_NODE))).toEqual({ command: 'cmd', args: ['/c', 'npx', '-y', 'x'] });
    expect(windowsFix({ command: 'node', args: [] }, win(WIN_NODE))).toBeNull();
    expect(windowsFix({ command: 'npx' }, nix())).toBeNull();
    const codes = (s: object, p: Platform) => checkServer('s', s as never, p, 'global').map((i) => i.code);
    expect(codes({ command: 'npx', args: ['-y', 'x'] }, win(WIN_NODE))).toContain('win-shim');
    expect(codes({ command: 'uvx', args: ['x'] }, win({}))).toContain('not-found');
    expect(codes({ serverUrl: 'https://a/sse' }, nix())).toContain('sse');
    expect(codes({ serverUrl: 'ftp://a' }, nix())).toContain('url');
    expect(codes({}, nix())).toContain('transport');
    expect(codes({ command: 'node', args: ['./server.js'] }, nix())).toContain('relative');
    expect(codes({ command: 'node', args: ['./server.js'], cwd: '/x' }, nix())).not.toContain('relative');
    expect(codes({ command: 'npx', env: { KEY: '' } }, nix())).toContain('env-empty');
    expect(codes({ serverUrl: 'https://a/mcp', headers: { A: '${input:tok}' } }, nix())).toContain('placeholder');
    expect(codes({ command: 'npx', args: ['-y', 'x'] }, nix())).toEqual([]);
  });

  it('lists config files and fixes empty, VS Code and legacy files', () => {
    const g = write(path.join(home, '.gemini', 'config', 'mcp_config.json'), '');
    write(path.join(home, '.gemini', 'antigravity', 'mcp_config.json'), '{"mcpServers":{"old":{"command":"npx","args":["-y","a"]}}}');
    const ws = path.join(tmp, 'proj');
    write(path.join(ws, '.agents', 'mcp_config.json'), '{"servers":{"s":{"command":"node","args":["srv.js"]}}}');
    addWorkspace(ws);
    let files = listMcp(nix());
    expect(files.map((f) => f.kind)).toEqual(['global', 'legacy', 'workspace']);
    expect(files[0].issues[0].code).toBe('empty');
    expect(files[1].issues[0].code).toBe('legacy');
    expect(files[2].issues[0].code).toBe('vscode');

    applyFix(g, undefined, 'init-file', nix());
    applyFix(g, undefined, 'migrate-legacy', nix());
    applyFix(files[2].file, undefined, 'convert-file', nix());
    files = listMcp(nix());
    expect(files[0].issues).toEqual([]);
    expect(files[0].servers.map((s) => s.name)).toEqual(['old']);
    expect(files[1].issues).toEqual([]);
    const s = files[2].servers[0];
    expect(s.server).toEqual({ command: 'node', args: ['srv.js'], cwd: ws });
    expect(s.issues).toEqual([]);
  });

  it('adds servers, refuses duplicates and only edits known files', () => {
    const ws = path.join(tmp, 'p2');
    fs.mkdirSync(ws);
    addWorkspace(ws);
    addServers({ scope: 'workspace', workspace: ws }, { a: { command: 'node', args: ['x.js'] } });
    const data = JSON.parse(fs.readFileSync(path.join(ws, '.agents', 'mcp_config.json'), 'utf8'));
    expect(data.mcpServers.a.cwd).toBe(ws);
    expect(() => addServers({ scope: 'workspace', workspace: ws }, { a: { command: 'y' } })).toThrow(/already exists/);
    expect(knownFile(path.join(ws, '.agents', 'mcp_config.json'))).toBe(true);
    expect(knownFile('/etc/hosts')).toBe(false);
    expect(listWorkspaces()).toEqual([path.resolve(ws)]);
  });

  it('refuses to overwrite a broken JSON file', () => {
    const g = write(path.join(home, '.gemini', 'config', 'mcp_config.json'), '{ broken');
    expect(() => addServers({ scope: 'global' }, { a: { command: 'x' } })).toThrow(/not valid JSON/);
    expect(fs.readFileSync(g, 'utf8')).toBe('{ broken');
  });

  it('tests a real stdio server (initialize + paged tools/list)', async () => {
    const srv = write(
      path.join(tmp, 'srv.js'),
      `const rl=require('readline').createInterface({input:process.stdin});
rl.on('line',l=>{const m=JSON.parse(l);const o=x=>process.stdout.write(JSON.stringify(x)+'\\n');
if(m.method==='initialize')o({jsonrpc:'2.0',id:m.id,result:{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'fake',version:'1.0'}}});
else if(m.method==='tools/list')o({jsonrpc:'2.0',id:m.id,result:m.params&&m.params.cursor?{tools:[{name:'b',description:''}]}:{tools:[{name:'a',description:'x'}],nextCursor:'2'}});});
console.error('started');`,
    );
    const ok = await testStdio({ command: process.execPath, args: [srv] }, 15_000);
    expect(ok.ok).toBe(true);
    expect(ok.serverName).toBe('fake');
    expect(ok.tools.map((t) => t.name)).toEqual(['a', 'b']);
    const bad = await testStdio({ command: process.execPath, args: ['-e', 'process.exit(3)'] }, 15_000);
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/exited/);
    const missing = await testStdio({ command: 'ara-no-such-program-xyz' }, 15_000);
    expect(missing.ok).toBe(false);
  }, 40_000);
});

describe('skills', () => {
  it('finds problems and fixes them', () => {
    const ws = path.join(tmp, 'proj');
    addWorkspace((fs.mkdirSync(ws, { recursive: true }), ws));
    const sk = path.join(ws, '.agents', 'skills');
    write(path.join(sk, 'nested', 'repo-main', 'SKILL.md'), '---\nname: nested\ndescription: A nested skill that should move up one folder.\n---\nDo it.\n');
    write(path.join(sk, 'Bad Name', 'SKILL.md'), '---\ndescription: Skill whose folder has capitals and a space in it.\n---\nDo it.\n');
    write(path.join(sk, 'nodesc', 'SKILL.md'), '---\nname: nodesc\n---\nDo it.\n');
    write(path.join(sk, 'open', 'SKILL.md'), '---\nname: open\ndescription: x\n');
    write(path.join(sk, 'lower', 'skill.md'), '---\nname: lower\ndescription: File name has the wrong case and must be renamed.\n---\nbody\n');
    write(path.join(home, '.gemini', 'antigravity', 'skills', 'legacy', 'SKILL.md'), '---\ndescription: Lives in the old global folder and should be moved.\n---\nbody\n');
    const by = (n: string) => listSkills().find((s) => s.folder === n)!;
    expect(by('nested').issues.map((i) => i.code)).toContain('nested');
    expect(by('Bad Name').issues.map((i) => i.code)).toContain('bad-folder');
    expect(by('nodesc').issues.map((i) => i.code)).toContain('no-description');
    expect(by('open').issues.map((i) => i.code)).toContain('unclosed');
    expect(by('lower').issues.map((i) => i.code)).toContain('case');
    expect(by('legacy').issues.map((i) => i.code)).toContain('legacy');

    fixSkill(by('nested').dir, 'unnest');
    fixSkill(by('Bad Name').dir, 'fix-name');
    fixSkill(by('lower').dir, 'rename-file');
    fixSkill(by('legacy').dir, 'move-current');
    expect(by('nested').status).toBe('ok');
    expect(by('bad-name').status).toBe('ok');
    expect(parseFrontmatter(fs.readFileSync(path.join(sk, 'bad-name', 'SKILL.md'), 'utf8')).data.name).toBe('bad-name');
    expect(fs.existsSync(path.join(sk, 'lower', 'SKILL.md'))).toBe(true);
    expect(by('legacy').kind).toBe('global');
    expect(() => fixSkill('/etc', 'unnest')).toThrow();
  });

  it('creates a skill from the form', () => {
    const dir = createSkill({ scope: 'global' }, { name: 'Deploy Helper', description: 'Deploys the app. Use when the user says deploy or release.', body: '' });
    expect(path.basename(dir)).toBe('deploy-helper');
    expect(listSkills()[0].status).toBe('ok');
    expect(() => createSkill({ scope: 'global' }, { name: 'deploy-helper', description: 'again', body: '' })).toThrow(/exists/);
    expect(() => createSkill({ scope: 'global' }, { name: 'x', description: '', body: '' })).toThrow(/description/);
  });

  it('parses GitHub links', () => {
    expect(parseGitHub('https://github.com/anthropics/skills/tree/main/skills/pdf')).toEqual({ owner: 'anthropics', repo: 'skills', ref: 'main', path: 'skills/pdf' });
    expect(parseGitHub('https://github.com/o/r/blob/dev/a/SKILL.md')).toEqual({ owner: 'o', repo: 'r', ref: 'dev', path: 'a' });
    expect(parseGitHub('o/r')).toEqual({ owner: 'o', repo: 'r', path: '' });
    expect(() => parseGitHub('not a link')).toThrow();
  });

  it('installs a skill folder from GitHub (mocked)', async () => {
    const files: Record<string, string> = {
      'SKILL.md': '---\nname: pdf\ndescription: Work with PDF files. Use for reading, merging and splitting PDFs.\n---\nSteps\n',
      'scripts/run.py': 'print(1)\n',
    };
    const listing: Record<string, unknown> = {
      'skills/pdf': [
        { type: 'file', name: 'SKILL.md', path: 'skills/pdf/SKILL.md', download_url: 'raw://SKILL.md', size: 80 },
        { type: 'dir', name: 'scripts', path: 'skills/pdf/scripts', download_url: null, size: 0 },
      ],
      'skills/pdf/scripts': [{ type: 'file', name: 'run.py', path: 'skills/pdf/scripts/run.py', download_url: 'raw://scripts/run.py', size: 9 }],
      skills: [{ type: 'dir', name: 'pdf', path: 'skills/pdf', download_url: null, size: 0 }],
      '': [{ type: 'dir', name: 'skills', path: 'skills', download_url: null, size: 0 }],
    };
    const fetcher = async (u: string) => {
      if (u.startsWith('raw://')) return new Response(files[u.slice(6)]);
      const p = decodeURIComponent(new URL(u).pathname.replace(/^\/repos\/o\/r\/contents\/?/, '')).replace(/\/$/, '');
      return listing[p] ? new Response(JSON.stringify(listing[p])) : new Response('{}', { status: 404 });
    };
    const pick = await installFromGitHub({ scope: 'global' }, 'https://github.com/o/r', fetcher as never);
    expect(pick.choices).toEqual(['https://github.com/o/r/tree/HEAD/skills/pdf']);
    const r = await installFromGitHub({ scope: 'global' }, 'https://github.com/o/r/tree/main/skills/pdf', fetcher as never);
    expect(r.installed).toBe('pdf');
    expect(fs.readFileSync(path.join(home, '.gemini', 'config', 'skills', 'pdf', 'scripts', 'run.py'), 'utf8')).toBe('print(1)\n');
    await expect(installFromGitHub({ scope: 'global' }, 'https://github.com/o/r/tree/main/skills/pdf', fetcher as never)).rejects.toThrow(/exists/);
  });
});

describe('agents', () => {
  it('catches wrong tool names, models and folders, and fixes them', () => {
    const ws = path.join(tmp, 'proj');
    addWorkspace((fs.mkdirSync(ws, { recursive: true }), ws));
    const f = write(path.join(ws, '.agents', 'agents', 'rev.md'), '---\nname: Rev\ndescription: Reviews code before merge; call it after edits.\ntools: [view_file, run_comand, readFile, made_up_thing, mcp_github_search]\nmodel: gpt-4\n---\nReview.\n');
    write(path.join(ws, '.agents', 'writer.md'), '---\nname: writer\ndescription: Writes docs for new features.\ntools: [read_file]\n---\nWrite.\n');
    write(path.join(ws, '.agents', 'AGENTS.md'), '# rules, not an agent\n');
    let list = listAgents();
    expect(list.map((a) => a.kind).sort()).toEqual(['misplaced', 'workspace']);
    const rev = list.find((a) => a.file === f)!;
    expect(rev.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['bad-name', 'unknown-tools', 'model']));
    expect(rev.issues.find((i) => i.code === 'unknown-tools')!.message).toMatch(/run_comand → run_command/);

    fixAgent(f, 'set-name');
    fixAgent(f, 'fix-tools');
    fixAgent(f, 'model-inherit');
    const fm = parseFrontmatter(fs.readFileSync(f, 'utf8'));
    expect(fm.data.name).toBe('rev');
    expect(fm.data.tools).toEqual(['view_file', 'run_command', 'read_file', 'mcp_github_search']);
    expect(fm.data.model).toBe('inherit');
    fixAgent(list.find((a) => a.kind === 'misplaced')!.file, 'move');
    list = listAgents();
    expect(list.every((a) => a.kind === 'workspace' && a.status === 'ok')).toBe(true);
  });

  it('flags a main agent that cannot start sub-agents and adds the team tools', () => {
    const ws = path.join(tmp, 'proj2');
    addWorkspace((fs.mkdirSync(ws, { recursive: true }), ws));
    const f = write(path.join(ws, '.agents', 'agents', 'lead.md'), '---\nname: lead\ndescription: Leads the work and splits it between helpers.\ntools: [read_file, run_command]\n---\nLead.\n');
    const w = write(path.join(ws, '.agents', 'agents', 'helper.md'), '---\nname: helper\ndescription: Does one assignment and reports back to the lead.\nmainAgent: false\ntools: [read_file, invoke_subagent]\n---\nHelp.\n');
    let list = listAgents();
    expect(list.find((a) => a.file === f)!.issues.map((i) => i.code)).toContain('no-team-tools');
    expect(list.find((a) => a.file === w)!.issues.map((i) => i.code)).toContain('nested-team');
    expect(fixAgent(f, 'add-team-tools')).toMatch(/invoke_subagent/);
    expect(parseFrontmatter(fs.readFileSync(f, 'utf8')).data.tools).toEqual(['read_file', 'run_command', 'invoke_subagent', 'send_message', 'manage_subagents']);
    list = listAgents();
    expect(list.find((a) => a.file === f)!.issues.map((i) => i.code)).not.toContain('no-team-tools');
  });

  it('creates and updates agents from the form, keeping unknown keys', () => {
    const file = createAgent({ scope: 'global' }, { name: 'Researcher', description: 'Finds sources on the web and summarises them.', tools: ['search_web', 'read_file'], model: 'flash', prompt: 'Research.' });
    expect(path.basename(file)).toBe('researcher.md');
    expect(() => createAgent({ scope: 'global' }, { name: 'x', description: 'd', tools: ['nope_tool'], prompt: '' })).toThrow(/Unknown tool/);
    expect(() => createAgent({ scope: 'global' }, { name: 'y', description: 'd', mainAgent: false, subagent: false, prompt: '' })).toThrow();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('\n---\n', '\npermissionMode: plan\n---\n'));
    updateAgent(file, { name: 'researcher', description: 'Finds sources.', tools: ['search_web'], model: 'pro', prompt: 'New prompt.' });
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    expect(fm.data.model).toBe('pro');
    expect(fm.data.tools).toEqual(['search_web']);
    expect(fm.data.permissionMode).toBe('plan');
    expect(fm.body.trim()).toBe('New prompt.');
  });
});

describe('dashboard routes', () => {
  function call(method: string, url: string, body: unknown, headers: Record<string, string> = {}): { code: number; json: Record<string, unknown> } {
    let code = 0;
    let out = '';
    const res = {
      headersSent: false,
      writeHead(c: number) {
        code = c;
        this.headersSent = true;
      },
      end(s: string) {
        out = s;
      },
    };
    const handled = handleCustomizeRoute({ method, url, headers } as never, res as never, body ? JSON.stringify(body) : '');
    expect(handled).toBe(true);
    return { code, json: JSON.parse(out) };
  }

  it('needs the control header for writes and masks secrets in the list', () => {
    expect(call('POST', '/api/customize/mcp/add', { servers: {} }).code).toBe(403);
    const add = call('POST', '/api/customize/mcp/add', { target: { scope: 'global' }, servers: { gh: { serverUrl: 'https://x/mcp', headers: { Authorization: 'Bearer ghp_1234567890' } } } }, { 'x-ara-control': '1' });
    expect(add.code).toBe(200);
    const state = call('GET', '/api/customize/state', null).json as { mcp: { servers: { server: { headers: Record<string, string> } }[] }[] };
    expect(state.mcp[0].servers[0].server.headers.Authorization).not.toContain('1234567890');
    const file = path.join(home, '.gemini', 'config', 'mcp_config.json');
    const full = call('POST', '/api/customize/mcp/get', { file, name: 'gh' }, { 'x-ara-control': '1' }).json as { server: { headers: Record<string, string> } };
    expect(full.server.headers.Authorization).toBe('Bearer ghp_1234567890');
    expect(call('POST', '/api/customize/mcp/delete', { file: '/etc/hosts', name: 'x' }, { 'x-ara-control': '1' }).code).toBe(400);
    expect(handleCustomizeRoute({ method: 'GET', url: '/api/models', headers: {} } as never, {} as never, '')).toBe(false);
  });
});
