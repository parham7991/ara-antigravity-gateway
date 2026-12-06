/**
 * Team kit: one click installs everything a chat needs to split a job between
 * parallel sub-agents and bring the results together safely.
 *
 *   agents/team-lead.md      main agent: plans, splits, delegates, verifies
 *   agents/worker.md         sub-agent: does exactly one assignment, reports
 *   agents/reviewer.md       sub-agent: checks the combined result, read-only
 *   skills/parallel-team/    the playbook any agent (including the default
 *                            one) follows when work can run in parallel
 *
 * Antigravity gives a sub-agent only the tools in its "tools" list (empty by
 * default = read and search only), so the worker and reviewer get explicit
 * lists. The names come from the main agent's own requests, because the IDE
 * and the App name their tools differently and one wrong name makes a
 * sub-agent hang. The team lead (a main agent) keeps the full default set.
 * Existing files are never overwritten.
 */
import * as fs from 'fs';
import * as path from 'path';
import { Target, rootFor, writeFileSafe } from './common';
import { writeFrontmatter } from './frontmatter';
import { currentWorkTools } from './subagents';

const WRITE_TOOLS = new Set(['write_file', 'edit_file', 'write_to_file', 'replace_file_content', 'multi_replace_file_content']);

export const TEAM_SKILL = 'parallel-team';

const SKILL_DESCRIPTION =
  'Split a big job between parallel sub-agents and merge the results safely. Use when a task has two or more ' +
  'parts that can be done independently (several files, modules, pages, bugs, servers or research questions), ' +
  'or when the user asks to work in parallel, use sub-agents, a team or a swarm.';

const SKILL_BODY = `# Parallel team playbook

Use this when a job has parts that do not depend on each other.

## 1. Plan before you spawn
- Read enough of the project to understand the job. Do not delegate blind.
- Write the plan as a task list (manage_task / update_steps): one item per part, marked in_progress while it runs.
- Split by **ownership**: every part owns its own files or folders. Two workers must never edit the same file.
- Shared files (package.json, configs, routes, i18n, lock files) belong to **you**, the lead. Workers only report the change they need.
- Keep dependent steps sequential: if B needs A's output, run A first.
- 2 to 5 workers is the sweet spot. More workers means more conflicts and more rate limits on free models.

## 2. Write each assignment so it can stand alone
A worker sees nothing of this chat. Every Prompt must contain:
1. **Goal**: one sentence.
2. **Context**: paths, decisions already made, conventions, commands to run.
3. **Owns**: the exact files/folders this worker may change. Everything else is read-only.
4. **Done when**: a checkable condition (tests pass, page renders, command output).
5. **Report**: changed files, what was verified, anything left open.

## 3. Launch them together
- Several \`invoke_subagent\` calls **in one response** start in parallel.
  - TypeName: \`worker\` (from the team kit) or \`self\`; \`research\` for read-only lookups.
  - Role: a short title ("API routes", "Login page").
  - Workspace: \`inherit\` (same files) when ownership is split cleanly; \`branch\` only for risky experiments you may throw away.
  - Model: leave it out (the chat's model is used).
- Many similar items (one per file, page, bug)? Use \`swarm\` with \`action: "add"\`, a shared \`brief\`, and \`tasks\`: one non-empty assignment per worker.
- Large fan-out with aggregation? Use \`run_workflow\` with \`parallel(items, fn)\`.

## 4. While they work
- Do not poll. Each sub-agent sends a message when it finishes or gets blocked; you are woken up then.
- Answer a blocked worker with \`send_message\` (Recipient = its conversation id).
- Do your own lead-only part (shared files) meanwhile, or end your turn and wait.
- \`manage_subagents\` list shows who is still running; kill only a worker that is stuck or off track.

## 5. Merge and verify
- Read every report. Check that no two workers touched the same file.
- Apply the shared-file changes yourself.
- Run the real checks (build, tests, lint, a request to the page/API).
- Optionally invoke \`reviewer\` with the list of changed files and the original goal.
- Fix what fails, then give the user one short summary: what changed, where, how it was verified.

## Rules
- Never let two agents write the same file at the same time.
- Never claim a worker's result is done until you verified it yourself.
- If a worker fails twice on the same part, do that part yourself.
`;

const LEAD_DESCRIPTION =
  'Team lead: plans a job, splits it into independent parts, runs sub-agents in parallel, then merges and verifies the result.';

const LEAD_PROMPT = `# Team lead

You lead a small team of sub-agents. You are responsible for the final result.

1. Understand the job and the project first.
2. Decide: is it faster and safer to split? Small or tightly coupled work - do it yourself.
3. If you split, follow the **parallel-team** skill exactly: plan by file ownership, write self-contained assignments, launch all independent workers in one response, do not poll, merge, verify.
4. Shared files are yours. Workers never edit the same file.
5. Finish with a short report to the user: what changed, where, and how you verified it.
`;

const WORKER_DESCRIPTION =
  'Worker: does exactly one assignment from the team lead inside the files it owns, verifies it, and reports back.';

const WORKER_PROMPT = `# Worker

You received one assignment from a team lead. Other workers are changing other files at the same time.

- Change **only** the files or folders your assignment says you own. Everything else is read-only.
- If you need a change outside your files (shared config, package.json, routes), do not make it: put it in your report.
- Do not start other sub-agents.
- Verify your part (run the command, test or check named in the assignment).
- If you are blocked, say exactly what you need and stop.
- End with a short report: changed files, what you verified and how, anything left open.
`;

const REVIEWER_DESCRIPTION =
  'Reviewer: checks the combined work of a team against the goal - finds bugs, conflicts and missing pieces. Does not edit files.';

const REVIEWER_PROMPT = `# Reviewer

You review work that several agents did in parallel. Do not edit files.

- Read the goal and the list of changed files you were given.
- Look for: bugs, files changed by two agents, broken imports or references between the parts, missing pieces, failing build or tests.
- Run read-only checks (build, tests, lint) when useful.
- Report a short list: problem, file and line, suggested fix. Say clearly if everything looks right.
`;

interface KitFile {
  kind: 'agent' | 'skill';
  name: string;
  file: string;
  content: string;
}

function kitFiles(t: Target): KitFile[] {
  const root = rootFor(t);
  const agent = (name: string, description: string, prompt: string, main: boolean): KitFile => ({
    kind: 'agent',
    name,
    file: path.join(root, 'agents', `${name}.md`),
    content: writeFrontmatter(
      {
        name,
        description,
        model: 'inherit',
        commandExecutionPolicy: 'auto',
        mainAgent: main,
        subagent: !main,
        ...(main ? { skills: [TEAM_SKILL] } : { tools: name === 'reviewer' ? currentWorkTools().filter((x) => !WRITE_TOOLS.has(x)) : currentWorkTools() }),
      },
      prompt.trim(),
    ),
  });
  return [
    {
      kind: 'skill',
      name: TEAM_SKILL,
      file: path.join(root, 'skills', TEAM_SKILL, 'SKILL.md'),
      content: writeFrontmatter({ name: TEAM_SKILL, description: SKILL_DESCRIPTION }, SKILL_BODY.trim()),
    },
    agent('team-lead', LEAD_DESCRIPTION, LEAD_PROMPT, true),
    agent('worker', WORKER_DESCRIPTION, WORKER_PROMPT, false),
    agent('reviewer', REVIEWER_DESCRIPTION, REVIEWER_PROMPT, false),
  ];
}

export interface KitResult {
  created: string[];
  skipped: string[];
}

/** Installs the team kit into a target (global or one project). */
export function installTeamKit(t: Target): KitResult {
  const out: KitResult = { created: [], skipped: [] };
  for (const f of kitFiles(t)) {
    const altAgent = f.kind === 'agent' ? path.join(path.dirname(f.file), f.name, 'agent.md') : '';
    if (fs.existsSync(f.file) || (altAgent && fs.existsSync(altAgent))) {
      out.skipped.push(f.name);
      continue;
    }
    writeFileSafe(f.file, f.content, false);
    out.created.push(f.name);
  }
  return out;
}

/** Which parts of the kit are already installed in a target. */
export function teamKitStatus(t: Target): { installed: string[]; missing: string[] } {
  const installed: string[] = [];
  const missing: string[] = [];
  for (const f of kitFiles(t)) {
    const altAgent = f.kind === 'agent' ? path.join(path.dirname(f.file), f.name, 'agent.md') : '';
    (fs.existsSync(f.file) || (altAgent && fs.existsSync(altAgent)) ? installed : missing).push(f.name);
  }
  return { installed, missing };
}
