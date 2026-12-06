import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  checkSubagentAccess,
  activeWorkspaces,
  agentTitle,
  clientKind,
  workToolsForClient,
  fixAllAgents,
  subagentAccessState,
  resetSubagentAccess,
  systemText,
} from '../src/gateway/subagentAccess';
import { listAgents, fixAgent } from '../src/gateway/customize/subagents';
import { parseFrontmatter } from '../src/gateway/customize/frontmatter';
import { listWorkspaces, removeWorkspace, discoverWorkspaces } from '../src/gateway/customize/common';
import { installTeamKit } from '../src/gateway/customize/teamKit';

let tmp = '';
let ws = '';
const env = { ...process.env };

function write(file: string, text: string): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

// Tool lists captured from real Antigravity App 2.38 requests.
const MAIN_TOOLS = [
  'ask_question', 'call_mcp_tool', 'define_subagent', 'edit_file', 'invoke_subagent', 'list_plugin_accounts', 'list_resources',
  'manage_subagents', 'manage_task', 'mcp_gemini-api_gemini-api-docs_gemini_get_doc', 'read_file', 'read_resource', 'run_command',
  'run_workflow', 'schedule', 'search_marketplace', 'search_web', 'send_message', 'swarm', 'update_focus', 'update_steps', 'write_file',
];
const LIMITED_SUB_TOOLS = [
  'send_message', 'read_file', 'search_web', 'schedule', 'generate_image', 'mcp_gemini-api_gemini-api-docs_gemini_search_docs',
  'call_mcp_tool', 'list_resources', 'read_resource', 'manage_task',
];

const body = (sys: string, tools: string[]) => ({
  systemInstruction: { parts: [{ text: sys }] },
  contents: [{ role: 'user', parts: [{ text: 'task' }] }],
  tools: [{ functionDeclarations: tools.map((name) => ({ name, description: name })) }],
});

const mainSys = (dir: string) =>
  `<identity>You are Antigravity</identity>\n<user_information>\nThe USER's OS version is windows.\nActive Workspaces:\n- ${dir}\nCommand Working Directory: ${dir}\n</user_information>`;
const subSys =
  '<System Prompt>\nتو ساب‌ایجنت تخصصی کلاستر Kubernetes و مدیریت پادهای پروداکشن MyApp هستی.\n</System Prompt>\n<subagent_reminder>\nYou are running as a subagent, invoked by a caller agent.\n</subagent_reminder>';

const K8S_AGENT =
  '---\nname: backend-k8s\ndescription: ساب‌ایجنت تخصصی کلاستر کوبرنتیز، پادهای پروداکشن، APISIX و استقرار روی سرور\nmainAgent: false\nsubagent: true\nmodel: inherit\n---\n\nتو ساب‌ایجنت تخصصی کلاستر Kubernetes هستی.\n';

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-acc-'));
  const home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  process.env.ARA_HOME_OVERRIDE = home;
  process.env.ARA_DATA_DIR = path.join(tmp, 'data');
  fs.mkdirSync(process.env.ARA_DATA_DIR, { recursive: true });
  ws = path.join(tmp, 'MyApp');
  fs.mkdirSync(ws, { recursive: true });
  resetSubagentAccess();
});
afterEach(() => {
  process.env = { ...env };
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('reading requests', () => {
  it('finds the open project folders and the agent title', () => {
    expect(activeWorkspaces(mainSys('e:\\AI\\ANTI\\MyApp'))).toEqual(['e:\\AI\\ANTI\\MyApp']);
    expect(activeWorkspaces('Active Workspaces:\n- /a\n- /b c\nCommand Working Directory: /a')).toEqual(['/a', '/b c']);
    expect(activeWorkspaces('no list here')).toEqual([]);
    expect(agentTitle(subSys)).toMatch(/^تو ساب‌ایجنت تخصصی کلاستر/);
  });
  it('tells the App from the IDE by tool names', () => {
    expect(clientKind(MAIN_TOOLS)).toBe('app');
    expect(clientKind(['view_file', 'write_to_file', 'replace_file_content', 'run_command', 'grep_search'])).toBe('ide');
  });
});

describe('main agent requests', () => {
  it('learn the tool names and the project folder, and leave the body alone', () => {
    const b = body(mainSys(ws), MAIN_TOOLS);
    const r = checkSubagentAccess(b);
    expect(r.body).toBe(b);
    expect(r.missing).toEqual([]);
    expect(listWorkspaces()).toEqual([path.resolve(ws)]);
    expect(subagentAccessState().client).toBe('app');
    // only names the main agent really has
    expect(workToolsForClient()).toEqual([
      'read_file', 'write_file', 'edit_file', 'run_command', 'search_web', 'manage_task',
      'send_message', 'schedule', 'call_mcp_tool', 'list_resources', 'read_resource',
    ]);
  });
  it('never re-adds a project folder the user removed', () => {
    checkSubagentAccess(body(mainSys(ws), MAIN_TOOLS));
    removeWorkspace(ws);
    expect(listWorkspaces()).toEqual([]);
    expect(discoverWorkspaces([ws])).toEqual([]);
    checkSubagentAccess(body(mainSys(ws), MAIN_TOOLS));
    expect(listWorkspaces()).toEqual([]);
  });
  it('ignores folders that do not exist', () => {
    expect(discoverWorkspaces([path.join(tmp, 'nope')])).toEqual([]);
  });
});

describe('sub-agent without working tools (real case: backend-k8s)', () => {
  it('is flagged on the customize page with a fix', () => {
    write(path.join(ws, '.agents', 'agents', 'backend-k8s.md'), K8S_AGENT);
    checkSubagentAccess(body(mainSys(ws), MAIN_TOOLS));
    const a = listAgents().find((x) => x.name === 'backend-k8s')!;
    expect(a.issues.map((i) => i.code)).toContain('no-tools');
    expect(a.issues.find((i) => i.code === 'no-tools')!.fix).toBe('full-tools');
  });

  it('gets its agent file fixed and a briefing note, once per minute', () => {
    const f = write(path.join(ws, '.agents', 'agents', 'backend-k8s.md'), K8S_AGENT);
    checkSubagentAccess(body(mainSys(ws), MAIN_TOOLS));
    const sb = body(subSys, LIMITED_SUB_TOOLS);
    const r = checkSubagentAccess(sb);
    expect(r.missing).toEqual(['run_command', 'write_file', 'edit_file']);
    // the running sub-agent is told what to do instead of looping
    expect(systemText(r.body)).toContain('<ara_subagent_access>');
    expect(systemText(r.body)).toContain('send_message');
    expect(systemText(sb)).not.toContain('<ara_subagent_access>'); // original untouched
    // the file now lists the working tools, body and other settings kept
    const fm = parseFrontmatter(fs.readFileSync(f, 'utf8'));
    expect(fm.data.tools).toEqual(workToolsForClient());
    expect(fm.data.commandExecutionPolicy).toBe('auto');
    expect(fm.data.mainAgent).toBe(false);
    expect(fm.data.model).toBe('inherit');
    expect(fm.body).toContain('تو ساب‌ایجنت تخصصی کلاستر Kubernetes هستی.');
    expect(fs.existsSync(f + '.ara-bak')).toBe(true);
    expect(listAgents().find((x) => x.name === 'backend-k8s')!.issues.map((i) => i.code)).not.toContain('no-tools');
    const st = subagentAccessState();
    expect(st.lastFix!.fixed).toEqual(['backend-k8s']);
    expect(st.limited[0].missing).toEqual(['run_command', 'write_file', 'edit_file']);
  });

  it('never changes a tools list the user wrote, or an agent that is also a main agent', () => {
    const own = write(path.join(ws, '.agents', 'agents', 'reader.md'), '---\nname: reader\ndescription: Reads code and reports findings to the lead.\nmainAgent: false\ntools: [read_file, search_web]\n---\nRead.\n');
    const both = write(path.join(ws, '.agents', 'agents', 'both.md'), '---\nname: both\ndescription: Works as the main agent or as a helper.\n---\nWork.\n');
    checkSubagentAccess(body(mainSys(ws), MAIN_TOOLS));
    const before = [fs.readFileSync(own, 'utf8'), fs.readFileSync(both, 'utf8')];
    const r = fixAllAgents(false);
    expect(r.fixed).toEqual([]);
    expect(r.skipped).toEqual(['both (also a main agent)']);
    expect([fs.readFileSync(own, 'utf8'), fs.readFileSync(both, 'utf8')]).toEqual(before);
    // the manual per-agent fix also adds the main-agent extras
    fixAgent(both, 'full-tools');
    const tools = parseFrontmatter(fs.readFileSync(both, 'utf8')).data.tools as string[];
    expect(tools).toContain('run_command');
    expect(tools).toContain('invoke_subagent');
  });

  it('only observes when the setting is off', () => {
    const f = write(path.join(ws, '.agents', 'agents', 'backend-k8s.md'), K8S_AGENT);
    checkSubagentAccess(body(mainSys(ws), MAIN_TOOLS));
    const sb = body(subSys, LIMITED_SUB_TOOLS);
    const r = checkSubagentAccess(sb, false);
    expect(r.body).toBe(sb);
    expect(r.missing.length).toBe(3);
    expect(parseFrontmatter(fs.readFileSync(f, 'utf8')).data.tools).toBeUndefined();
  });

  it('leaves complete sub-agents alone', () => {
    const sb = body(subSys, [...LIMITED_SUB_TOOLS, 'run_command', 'write_file', 'edit_file']);
    const r = checkSubagentAccess(sb);
    expect(r.body).toBe(sb);
    expect(r.missing).toEqual([]);
  });

  it('uses IDE names on the IDE', () => {
    const ideMain = ['view_file', 'list_dir', 'grep_search', 'find_by_name', 'write_to_file', 'replace_file_content', 'run_command', 'command_status', 'search_web', 'invoke_subagent'];
    checkSubagentAccess(body(mainSys(ws), ideMain));
    expect(workToolsForClient()).toEqual(['view_file', 'list_dir', 'grep_search', 'find_by_name', 'write_to_file', 'replace_file_content', 'run_command', 'command_status', 'search_web']);
    const r = checkSubagentAccess(body(subSys, ['view_file', 'search_web', 'send_message']));
    expect(r.missing).toEqual(['run_command', 'write_to_file', 'replace_file_content']);
  });
});

describe('team kit', () => {
  it('gives the worker and the reviewer explicit tool lists', () => {
    checkSubagentAccess(body(mainSys(ws), MAIN_TOOLS));
    installTeamKit({ scope: 'workspace', workspace: ws });
    const read = (n: string) => parseFrontmatter(fs.readFileSync(path.join(ws, '.agents', 'agents', `${n}.md`), 'utf8')).data;
    expect(read('worker').tools).toEqual(workToolsForClient());
    const rev = read('reviewer').tools as string[];
    expect(rev).toContain('run_command');
    expect(rev).not.toContain('write_file');
    expect(rev).not.toContain('edit_file');
    expect(read('team-lead').tools).toBeUndefined();
    expect(listAgents().filter((a) => a.issues.some((i) => i.code === 'no-tools' || i.code === 'unknown-tools'))).toEqual([]);
  });
});
