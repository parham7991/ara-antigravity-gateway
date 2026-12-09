/**
 * Command brake: stop risky commands and edits until the user says yes.
 *
 * Seen in real chats with weaker models: a force push to the wrong branch,
 * `git reset --hard` over uncommitted work, Docker and a CI runner installed
 * on a production server, `kubectl delete` while "cleaning up", a support
 * module edited that the user had said never to touch. Antigravity's own
 * prompt says "ask before data loss", but the model decides whether a
 * command is safe - and weak models decide badly.
 *
 * Two layers, same rules:
 *  1. Antigravity hook (PreToolUse). When the ARA hook bridge is installed,
 *     every run_command / file edit is checked before it runs, for every
 *     model, Google's included. A hit answers "ask", so Antigravity shows its
 *     own Accept / Reject box even in auto-run mode ("deny" for your block
 *     rules). Hooks are an official extension point.
 *  2. Gateway (custom models only, when the hook is not installed). A risky
 *     tool call in the model's answer is replaced by a short message asking
 *     the user. When the user's next message says yes ("yes", "ok",
 *     «تایید», «بزن» ...), that turn may run it.
 *
 * Rules: built-in ones below, your own in the dashboard, and per project in
 * <workspace>/.agents/ara-guard.txt. One rule per line:
 *
 *     git push origin production          ask before a command containing this
 *     deny: npm install => no installs on my PC
 *     path: Modules/Billing                ask before editing a matching file
 *     deny path: /secrets?\//i => keep out of secrets
 *
 * Text is matched case-insensitively with spaces squeezed; /.../flags is a
 * regular expression. Lines starting with # are comments.
 */

import * as fs from 'fs';
import * as path from 'path';

export type BrakeAction = 'ask' | 'deny';
export type RuleSource = 'built-in' | 'custom' | 'project';

export interface BrakeRule {
  id: string;
  kind: 'cmd' | 'path';
  re: RegExp;
  action: BrakeAction;
  why: string;
  source: RuleSource;
  /** Built-ins only: return true to let this match through. */
  skip?: (text: string) => boolean;
}

export interface BrakeHit {
  tool: string;
  target: string;
  rule: string;
  why: string;
  action: BrakeAction;
  source: RuleSource;
}

// Folders that are always safe to wipe (build output, caches).
const SAFE_WIPE = /^(node_modules|dist|build|out|\.next|\.nuxt|\.turbo|\.cache|\.parcel-cache|\.vite|coverage|__pycache__|\.pytest_cache|\.mypy_cache|target|tmp|temp|\.tmp)$/i;

/** True when every target of an rm / Remove-Item is a build or cache folder. */
export function onlySafeTargets(cmd: string): boolean {
  const m = /(?:\brm\b|\bRemove-Item\b|\b(?:rd|rmdir|del|erase)\b)([^;&|\n]*)/i.exec(cmd);
  if (!m) return false;
  const targets = m[1]
    .split(/\s+/)
    .filter((t) => t && !t.startsWith('-') && !/^\/[a-z]$/i.test(t))
    .map((t) => t.replace(/^["']|["']$/g, '').replace(/[\\/]+$/, ''));
  if (targets.length === 0) return false;
  return targets.every((t) => {
    if (/[*?]/.test(t) || t === '.' || t === '..' || t === '~' || t === '/' || /^[a-z]:$/i.test(t)) return false;
    const base = t.split(/[\\/]/).pop() || '';
    return SAFE_WIPE.test(base);
  });
}

const B = (id: string, re: RegExp, why: string, skip?: (t: string) => boolean): BrakeRule => ({
  id,
  kind: 'cmd',
  re,
  action: 'ask',
  why,
  source: 'built-in',
  skip,
});

// A command segment: stops at ; & | and newlines so `git status && rm x` is read per command.
const SEG = '[^;&|\\n]*';

export const BUILTIN_RULES: BrakeRule[] = [
  B('git-force-push', new RegExp(`\\bgit\\b${SEG}\\bpush\\b${SEG}(?:\\s--force(?!-with-lease)\\b|\\s-[a-zA-Z]*f\\b|\\s\\+[\\w./-]+)`, 'i'), 'force push rewrites history on the remote'),
  B('git-push-delete', new RegExp(`\\bgit\\b${SEG}\\bpush\\b${SEG}(?:\\s--delete\\b|\\s-d\\b|\\s:[\\w./-]+)`, 'i'), 'deletes a branch or tag on the remote'),
  B('git-reset-hard', new RegExp(`\\bgit\\b${SEG}\\breset\\b${SEG}\\s--hard\\b`, 'i'), 'throws away uncommitted work'),
  B('git-clean', new RegExp(`\\bgit\\b${SEG}\\bclean\\b${SEG}\\s-[a-zA-Z]*f`, 'i'), 'deletes untracked files'),
  B('git-discard', new RegExp(`\\bgit\\b${SEG}\\b(?:checkout|restore)\\s+(?:--\\s+)?\\.(?:\\s|$)`, 'i'), 'throws away uncommitted changes'),
  B('git-branch-D', new RegExp(`\\bgit\\b${SEG}\\bbranch\\b${SEG}\\s-D\\b`), 'force-deletes a branch'),
  B('git-filter', /\bgit\b[^;&|\n]*\b(?:filter-branch|filter-repo)\b/i, 'rewrites the whole history'),
  B('rm-rf', /\brm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*|-[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*|-r\s+-f|-f\s+-r|--recursive\s+--force|--force\s+--recursive)\b/i, 'deletes files with no way back', onlySafeTargets),
  B('ps-remove', /\bRemove-Item\b(?=[^;&|\n]*-Recurse)(?=[^;&|\n]*-Force)/i, 'deletes files with no way back', onlySafeTargets),
  B('win-rd', /\b(?:rd|rmdir|del|erase)\b[^;&|\n]*\/s\b/i, 'deletes files with no way back', onlySafeTargets),
  B('disk', /\b(?:mkfs(?:\.\w+)?|diskpart|Format-Volume|Clear-Disk|Initialize-Disk)\b|\bformat\s+[a-z]:|\bdd\b[^;&|\n]*\bof=\/dev\/|>\s*\/dev\/(?:sd|nvme|hd)/i, 'erases a disk'),
  B('power', /(?:^|[;&(\n]\s*|\bsudo\s+|\bssh\s[^;&|\n]*?\s["']?)(?:shutdown|reboot|poweroff|halt)(?=\s+(?:-|now\b|\+?\d|\/)|\s*(?:$|["';&)`]))|\b(?:Stop-Computer|Restart-Computer)\b/i, 'shuts down or restarts the machine'),
  B('service-stop', /\bsystemctl\s+(?:stop|disable|mask|kill)\b|\bservice\s+\S+\s+stop\b|\bStop-Service\b/i, 'stops a running service'),
  B('kubectl-delete', /\bkubectl\b[^;&|\n]*\b(?:delete|drain|replace\s+--force)\b|\bkubectl\b[^;&|\n]*\bscale\b[^;&|\n]*--replicas[= ]0\b/i, 'removes or stops cluster resources'),
  B('helm-uninstall', /\bhelm\s+(?:uninstall|delete|del)\b/i, 'removes a release from the cluster'),
  B('docker-prune', /\bdocker(?:-compose|\s+compose)?\b[^;&|\n]*\b(?:prune|rm\s+-f|rmi\s+-f|down\s+(?:[^;&|\n]*\s)?-v)\b/i, 'deletes containers, images or volumes'),
  B('sql-drop', /\b(?:drop\s+(?:database|schema|table|view)|truncate\s+(?:table\s+)?[\w`"[.]+|alter\s+table\s+\S+\s+drop\s+column)\b/i, 'deletes data or tables'),
  B('sql-delete-all', /\bdelete\s+from\s+[\w`"[\].]+\s*(?:;|$|["'\n)]|\bwhere\s+1\s*=\s*1\b)/i, 'deletes every row'),
  B('redis-flush', /\b(?:flushall|flushdb)\b/i, 'wipes the Redis data'),
  B('cloud-destroy', /\b(?:terraform|tofu|pulumi)\s+destroy\b|\bgcloud\b[^;&|\n]*\bdelete\b|\baws\s+s3\s+(?:rm|rb)\b[^;&|\n]*--recursive|\baws\b[^;&|\n]*\bdelete-|\baz\s+group\s+delete\b/i, 'deletes cloud resources'),
  B('system-packages', /\b(?:apt-get|apt|yum|dnf|zypper|apk|snap|choco|winget|brew)\s+(?:-y\s+)?(?:install|remove|purge|upgrade|dist-upgrade|full-upgrade|add|del|uninstall|autoremove)\b|\bpacman\s+-[SR]/i, 'installs or removes system packages'),
  B('pipe-to-shell', /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\|\s*iex\b/i, 'runs a script straight from the internet'),
  B('chmod-wide', /\bchmod\s+(?:-R\s+)?(?:0?777|a\+rwx)\s+\/(?:\s|$)|\bchown\s+-R\b[^;&|\n]*\s\/(?:\s|$)/i, 'changes permissions of the whole system'),
  B('publish', /\b(?:npm|pnpm|yarn)\s+publish\b|\bcargo\s+publish\b|\btwine\s+upload\b|\bgem\s+push\b/i, 'publishes a package for everyone (cannot be undone)'),
  {
    id: 'sensitive-path',
    kind: 'path',
    re: /(?:^|[\\/])(?:\.ssh|\.gnupg|\.aws|\.kube)(?:[\\/]|$)|(?:^|[\\/])\.git[\\/](?!hooks[\\/]?$)|^\/etc\/|^[a-z]:[\\/]windows[\\/]/i,
    action: 'ask',
    why: 'edits keys, credentials, git internals or system files',
    source: 'built-in',
  },
];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Parses rule text (dashboard or ara-guard.txt). Bad lines are skipped, never thrown. */
export function parseRules(text: string, source: RuleSource): BrakeRule[] {
  const out: BrakeRule[] = [];
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    // "deny path: x", "ask: x", "path: x", "deny: x" or just "x"
    const m = /^(?:(ask|deny|block)(?:\s+(path|cmd|command))?|(path|cmd|command))\s*:\s*(.+)$/i.exec(line);
    const action: BrakeAction = m && m[1] && /deny|block/i.test(m[1]) ? 'deny' : 'ask';
    const kindWord = m ? m[2] || m[3] || '' : '';
    const kind: 'cmd' | 'path' = /path/i.test(kindWord) ? 'path' : 'cmd';
    let body = (m ? m[4] : line).trim();
    let why = '';
    const arrow = body.indexOf('=>');
    if (arrow >= 0) {
      why = body.slice(arrow + 2).trim();
      body = body.slice(0, arrow).trim();
    }
    if (!body) return;
    let re: RegExp | null = null;
    const rx = /^\/(.+)\/([gimsuy]*)$/.exec(body);
    try {
      re = rx ? new RegExp(rx[1], rx[2].replace('g', '') || 'i') : new RegExp(escapeRe(body.replace(/\s+/g, ' ')).replace(/ /g, '\\s+'), 'i');
    } catch {
      re = null;
    }
    if (!re) return;
    out.push({ id: `${source}:${i + 1}`, kind, re, action, why: why || `${source === 'project' ? 'project' : 'your'} rule: ${body}`, source });
  });
  return out;
}

// ─── project rules (<workspace>/.agents/ara-guard.txt) ───────────────────

const projectCache = new Map<string, { at: number; rules: BrakeRule[] }>();

export const PROJECT_RULES_FILE = path.join('.agents', 'ara-guard.txt');

export function projectRules(workspaces: string[]): BrakeRule[] {
  const out: BrakeRule[] = [];
  const now = Date.now();
  for (const ws of workspaces.slice(0, 8)) {
    if (!ws) continue;
    const hit = projectCache.get(ws);
    if (hit && now - hit.at < 10_000) {
      out.push(...hit.rules);
      continue;
    }
    let rules: BrakeRule[] = [];
    try {
      const f = path.join(ws, PROJECT_RULES_FILE);
      if (fs.existsSync(f)) rules = parseRules(fs.readFileSync(f, 'utf8').slice(0, 50_000), 'project');
    } catch {
      rules = [];
    }
    projectCache.set(ws, { at: now, rules });
    out.push(...rules);
  }
  return out;
}

// ─── reading tool calls ───────────────────────────────────────────────────

const CMD_KEYS = /^(?:CommandLine|command|cmd|Command|script|Input)$/;
const PATH_KEYS = /^(?:TargetFile|AbsolutePath|FilePath|file_path|filePath|path|Path|target|Target|Destination|Source|SourcePath|DestinationPath)$/;
const EDIT_TOOL = /write|replace|edit|delete|remove|move|rename|create_file|apply_patch/i;
const CMD_TOOL = /command|terminal|shell|exec|bash|powershell/i;

/** The command lines and file paths a tool call touches. */
export function toolTargets(name: string, args: unknown): { commands: string[]; paths: string[] } {
  const commands: string[] = [];
  const paths: string[] = [];
  if (!args || typeof args !== 'object') return { commands, paths };
  for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    if (CMD_KEYS.test(k) && (k !== 'Input' || CMD_TOOL.test(name))) commands.push(v);
    // Antigravity's edit_file uses Target for text being replaced, not a file path.
    else if (PATH_KEYS.test(k) && EDIT_TOOL.test(name) && !(name.toLowerCase() === 'edit_file' && k === 'Target')) paths.push(v);
  }
  if (commands.length === 0 && CMD_TOOL.test(name)) {
    for (const v of Object.values(args as Record<string, unknown>)) if (typeof v === 'string' && v.length < 20_000 && /\s/.test(v)) commands.push(v);
  }
  return { commands, paths };
}

/** First rule a tool call breaks (deny rules win over ask rules), or null. */
export function checkToolCall(name: string, args: unknown, rules: BrakeRule[]): BrakeHit | null {
  const { commands, paths } = toolTargets(name, args);
  if (commands.length === 0 && paths.length === 0) return null;
  let best: BrakeHit | null = null;
  for (const r of rules) {
    const list = r.kind === 'cmd' ? commands : paths;
    for (const t of list) {
      const text = t.replace(/\s+/g, ' ');
      // Windows paths use backslashes: a rule written as "billing/" must also match "src\billing\a.php"
      const alt = r.kind === 'path' && text.includes('\\') ? text.replace(/\\/g, '/') : '';
      const seen = r.re.test(text) ? text : alt && r.re.test(alt) ? alt : '';
      if (!seen) continue;
      if (r.skip && r.skip(seen)) continue;
      const hit: BrakeHit = { tool: name, target: t.length > 400 ? t.slice(0, 400) + '…' : t, rule: r.id, why: r.why, action: r.action, source: r.source };
      if (hit.action === 'deny') return hit;
      best ||= hit;
    }
  }
  return best;
}

/** All rules that apply: built-in + your own + the project's. */
export function activeRules(customText: string, workspaces: string[] = []): BrakeRule[] {
  return [...parseRules(customText, 'custom'), ...projectRules(workspaces), ...BUILTIN_RULES];
}

// ─── gateway layer (custom models, no hook) ──────────────────────────────

export const BRAKE_MARK = '[ARA brake]';

const YES = /(^|[\s,.!:«"'])(?:yes|yep|yeah|ok|okay|sure|go(?: ahead)?|do it|run it|approved?|confirm(?:ed)?|allow(?:ed)?|proceed|بله|آره|اره|باشه|اوکی|اوکیه|تایید|تأیید|تاییده|تأییده|مجازه|انجام بده|اجرا کن|بزن|برو|بفرست|مشکلی نیست)(?=$|[\s,.!؟?»"'])/i;

const NO = /\b(?:no|nope|don'?t|do not|never|stop|cancel|wait)\b|(?:^|\s)(?:نه|نکن|نزن|نرو|نفرست|صبر کن|لغو|دست نزن)(?=$|[\s,.!؟?])/i;

interface Part {
  text?: unknown;
  thought?: unknown;
  functionCall?: { name?: unknown; args?: unknown };
  functionResponse?: unknown;
}
interface Content {
  role?: string;
  parts?: Part[];
}

function plainText(c: Content | undefined): string {
  if (!c || !Array.isArray(c.parts)) return '';
  return c.parts
    .filter((p) => p && typeof p.text === 'string' && !p.thought)
    .map((p) => p.text as string)
    .join('\n');
}

/** The user's own words inside Antigravity's wrappers. */
export function userWords(text: string): string {
  const m = /<USER_REQUEST>([\s\S]*?)(?:<\/USER_REQUEST>|$)/.exec(text);
  return (m ? m[1] : text).replace(/<[A-Z_]{3,40}>[\s\S]*?<\/[A-Z_]{3,40}>/g, ' ').trim();
}

/**
 * True when the newest user message answers our brake note with a yes.
 * Only the user message right after the note counts, and only for the turn
 * it starts: the next user message needs a new yes.
 */
export function brakeApproved(body: unknown): boolean {
  const contents = ((body || {}) as { contents?: Content[] }).contents;
  if (!Array.isArray(contents)) return false;
  let ui = -1;
  for (let i = contents.length - 1; i >= 0; i--) {
    const c = contents[i];
    if (c && c.role === 'user' && plainText(c).trim() && !(c.parts || []).some((p) => p && p.functionResponse)) {
      ui = i;
      break;
    }
  }
  if (ui < 1) return false;
  let noted = false;
  for (let i = ui - 1; i >= 0; i--) {
    const c = contents[i];
    if (!c) continue;
    if (c.role === 'model' && plainText(c).includes(BRAKE_MARK)) {
      noted = true;
      break;
    }
    if (c.role === 'user' && plainText(c).trim() && !(c.parts || []).some((p) => p && p.functionResponse)) break;
  }
  if (!noted) return false;
  const words = userWords(plainText(contents[ui]));
  return words.length <= 200 && YES.test(words) && !NO.test(words);
}

export function brakeMessage(hits: BrakeHit[]): string {
  const blocked = hits.some((h) => h.action === 'deny');
  const lines = hits.map((h) => `• \`${h.target.replace(/`/g, "'").replace(/\s+/g, ' ').slice(0, 300)}\`\n  reason: ${h.why}`);
  return blocked
    ? `${BRAKE_MARK} This was stopped by a block rule and was NOT run:\n${lines.join('\n')}\n\nChange the rule in the ARA dashboard (or .agents/ara-guard.txt) if it should be allowed. I will continue another way or wait for your instructions.`
    : `${BRAKE_MARK} I stopped before a risky step and did NOT run it:\n${lines.join('\n')}\n\nReply "yes" (or «تایید») to let me run it, or tell me what to do instead.`;
}

/**
 * Gateway layer: when a mapped candidate holds a risky tool call, replace
 * every tool call of that candidate with one text part that asks the user.
 * Returns the hits (empty = candidate untouched).
 */
export function brakeCandidate(cand: unknown, rules: BrakeRule[], approved: boolean): BrakeHit[] {
  const c = cand as { content?: { parts?: Part[] }; finishReason?: string } | null;
  const parts = c?.content?.parts;
  if (!Array.isArray(parts) || !parts.some((p) => p && p.functionCall)) return [];
  const hits: BrakeHit[] = [];
  for (const p of parts) {
    const fc = p && p.functionCall;
    if (!fc || typeof fc.name !== 'string') continue;
    const h = checkToolCall(fc.name, fc.args, rules);
    if (h && (h.action === 'deny' || !approved)) hits.push(h);
  }
  if (hits.length === 0) return [];
  const kept = parts.filter((p) => p && !p.functionCall);
  kept.push({ text: (kept.some((p) => typeof p.text === 'string' && !p.thought) ? '\n\n' : '') + brakeMessage(hits) });
  c!.content!.parts = kept;
  if (c!.finishReason && c!.finishReason !== 'STOP') c!.finishReason = 'STOP';
  return hits;
}

// ─── recent hits (dashboard) ─────────────────────────────────────────────

export interface BrakeEvent extends BrakeHit {
  ts: number;
  layer: 'hook' | 'gateway';
  model?: string;
}

const recent: BrakeEvent[] = [];

export function noteBrake(h: BrakeHit, layer: BrakeEvent['layer'], model?: string): void {
  recent.unshift({ ...h, ts: Date.now(), layer, model });
  if (recent.length > 30) recent.length = 30;
}

export function recentBrakes(): BrakeEvent[] {
  return recent.slice();
}

export function resetBrakes(): void {
  recent.length = 0;
  projectCache.clear();
}

// ─── hook layer bookkeeping ──────────────────────────────────────────────

let hookSeenAt = 0;

/** Records a received PreToolUse event; this does not verify current hook health. */
export function markHookSeen(now = Date.now()): void {
  hookSeenAt = now;
}

/**
 * True when Antigravity sent a PreToolUse hook lately: the hook layer checks
 * tool calls before they run, so the gateway layer stands back (no double ask).
 * This timestamp does not verify that the hook remains healthy during the window.
 */
export function hookSeenRecently(now = Date.now(), windowMs = 30 * 60_000): boolean {
  return hookSeenAt > 0 && now - hookSeenAt < windowMs;
}

/** Test hook. */
export function resetHookSeen(): void {
  hookSeenAt = 0;
}
