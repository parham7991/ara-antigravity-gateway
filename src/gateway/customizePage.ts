/**
 * Dashboard page: MCP servers, skills and custom agents (/dashboard/customize).
 * Same look as the main dashboard; plain ES5 client, English + Persian.
 */

import { CSS, ICON, LOGO_SVG, FAVICON } from './dashboardPage';

const EXTRA_CSS = `
.nav{display:inline-flex;gap:4px;border:1px solid var(--line2);border-radius:99px;padding:3px;height:36px;align-items:center}
.nav a{padding:5px 12px;border-radius:99px;color:var(--dim);font-size:12.5px;font-weight:650;white-space:nowrap}
.nav a.on{background:var(--teal-dim);color:var(--teal)}
.tabs{display:flex;gap:8px;margin:0 0 16px;flex-wrap:wrap}
.tabs button{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 16px;border-radius:11px;border:1px solid var(--line2);background:var(--panel);color:var(--dim);font-weight:650;cursor:pointer}
.tabs button.on{border-color:var(--teal);color:var(--ink);background:var(--teal-dim)}
.tabs .n{font-size:11px;padding:1px 7px;border-radius:99px;background:var(--panel3);color:var(--dim)}
.tabs .n.bad{background:var(--bad-dim);color:var(--bad)}.tabs .n.warn{background:var(--warn-dim);color:var(--warn)}
.ws{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.wsc{display:inline-flex;align-items:center;gap:6px;padding:4px 6px 4px 11px;border-radius:99px;border:1px solid var(--line2);background:var(--panel);font:12px var(--mono);color:var(--text);direction:ltr}
.wsc button{border:0;background:transparent;color:var(--faint);cursor:pointer;width:22px;height:22px;border-radius:50%}
.wsc button:hover{background:var(--bad-dim);color:var(--bad)}
.wsadd{display:flex;gap:8px;flex:1;min-width:260px}
.wsadd input{height:34px;font-family:var(--mono);font-size:12.5px}
.box{border:1px solid var(--line);border-radius:var(--r);background:var(--panel);padding:14px;margin-bottom:12px}
.box h3{font-size:13.5px;color:var(--ink);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.box h3 .path{font:11.5px var(--mono);color:var(--faint);font-weight:400;direction:ltr;word-break:break-all}
.item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:12px 0;border-top:1px solid var(--line)}
.item:first-of-type{border-top:0}
.item .nm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--ink);font-weight:650}
.item .sub{color:var(--faint);font:12px/1.5 var(--mono);margin-top:3px;direction:ltr;text-align:start;word-break:break-all}
.item .desc{color:var(--dim);font-size:12.5px;margin-top:3px}
.iss{margin-top:6px;display:flex;flex-direction:column;gap:4px}
.is{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;line-height:1.5}
.is .d{width:7px;height:7px;border-radius:50%;margin-top:6px;flex:none;background:var(--faint)}
.is.error .d{background:var(--bad)}.is.warn .d{background:var(--warn)}.is.info .d{background:var(--teal)}
.is .tx{flex:1;color:var(--text)}
.is .en{display:block;color:var(--faint);font-size:11.5px}
.is .btn{height:24px;padding:0 9px;font-size:11.5px}
.chip.warn{color:var(--warn);border-color:rgba(251,191,36,.25);background:var(--warn-dim)}
.chip.info{color:var(--teal);border-color:rgba(45,212,191,.25);background:var(--teal-dim)}
.presets{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;margin-top:8px}
.pre{text-align:start;padding:10px 12px;border-radius:11px;border:1px solid var(--line2);background:var(--panel);color:var(--text);cursor:pointer;font-size:12px;line-height:1.4}
.pre b{display:block;color:var(--ink);font-size:13px;margin-bottom:2px}
.pre small{color:var(--faint)}
.pre:hover,.pre.on{border-color:var(--teal);background:var(--teal-dim)}
.pv2{border:1px dashed rgba(45,212,191,.35);border-radius:var(--r);padding:12px;margin-top:12px;background:rgba(45,212,191,.03)}
.pv2 textarea{min-height:120px}
.tres{margin-top:8px;font-size:12.5px;padding:9px 11px;border-radius:9px;background:#081013;border:1px solid var(--line)}
.tres pre{white-space:pre-wrap;font:11px/1.5 var(--mono);color:var(--faint);max-height:160px;overflow:auto;margin-top:6px;direction:ltr;text-align:left}
.tools{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;direction:ltr}
.tools span{font:11px var(--mono);padding:1px 7px;border-radius:6px;background:var(--panel3);color:var(--text)}
.tgrid{display:flex;flex-direction:column;gap:10px;margin-top:6px}
.tgrid .g{direction:ltr;text-align:left}
select,option{unicode-bidi:plaintext}
.tgrid .g b{display:block;font-size:11.5px;color:var(--dim);margin-bottom:4px}
.tgrid label{display:inline-flex;align-items:center;gap:5px;margin:0 10px 4px 0;font:12px var(--mono);color:var(--text);cursor:pointer;direction:ltr}
.tgrid input{width:14px;height:14px;accent-color:var(--teal2)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.muted{color:var(--faint);font-size:12.5px}
.drawer.wide{width:min(720px,100vw)}
textarea.prompt{min-height:220px;white-space:pre-wrap}
.empty2{color:var(--faint);font-size:13px;padding:14px;text-align:center}
body[dir=rtl] .item .sub,body[dir=rtl] .is .en{text-align:right}
.item .nm{unicode-bidi:plaintext}
@media (max-width:640px){.two{grid-template-columns:1fr}.nav a{padding:5px 8px}}
`;

const icon = (n: string): string => `<svg class="i" viewBox="0 0 24 24">${ICON[n]}</svg>`;

export function renderCustomizePage(version: string): string {
  const boot = JSON.stringify({ version, icons: ICON }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>ARA Gateway · MCP, skills, agents</title>
<link rel="icon" href="${FAVICON}">
<style>${CSS}${EXTRA_CSS}</style>
</head>
<body>
<div class="bg" aria-hidden="true"></div>
<header class="top">
  <div class="top-in top-in--secondary">
    <div class="brand"><span class="brand__mark">${LOGO_SVG}</span><div><b dir="ltr"><span class="brand__product">Antigravity </span>Gateway</b><small>by ARA TM · v${version}</small></div></div>
    <div class="grow"></div>
    <nav class="nav"><a href="/dashboard" data-i18n="navModels">Models</a><a href="/dashboard/customize" class="on" data-i18n="navCustom">MCP · Skills · Agents</a><a href="/dashboard/phone" data-i18n="navPhone">Phone · Memory · Tokens</a></nav>
    <div class="seg" role="group" aria-label="Language"><button data-lang="en">EN</button><button data-lang="fa">فا</button></div>
  </div>
</header>

<main class="wrap">
  <section class="hero"><div>
    <h1 data-i18n-html="heroTitle">Tools for <span>your agent</span></h1>
    <p data-i18n="heroSub">Add MCP servers, skills and subagents without hunting for folders or fixing JSON by hand. ARA checks everything and fixes common mistakes.</p>
  </div></section>

  <section class="panel" style="margin-bottom:18px">
    <div class="ph">${icon('cube')}<h2 data-i18n="projects">Project folders</h2></div>
    <p class="psub" data-i18n="projectsSub">Add the folders you open in Antigravity to manage their own MCP servers, skills and agents (.agents folder). Global items work in every project.</p>
    <div class="ws"><div id="wsList" class="ws"></div>
      <div class="wsadd"><input id="wsIn" dir="ltr" placeholder="E:\\Projects\\my-app" autocomplete="off"><button class="btn sm" id="wsAdd">${icon('plus')}<span data-i18n="add">Add</span></button></div>
    </div>
  </section>

  <div class="tabs" role="tablist">
    <button data-tab="mcp">${icon('link')}<span data-i18n="tabMcp">MCP servers</span><span class="n" id="nMcp">0</span></button>
    <button data-tab="skills">${icon('bolt')}<span data-i18n="tabSkills">Skills</span><span class="n" id="nSkills">0</span></button>
    <button data-tab="agents">${icon('route')}<span data-i18n="tabAgents">Agents</span><span class="n" id="nAgents">0</span></button>
  </div>

  <div id="pane-mcp" class="pane">
    <section class="panel" style="margin-bottom:18px">
      <div class="ph">${icon('plus')}<h2 data-i18n="mcpAdd">Add an MCP server</h2></div>
      <p class="psub" data-i18n="mcpAddSub">Paste anything: the JSON from a README (Claude, Cursor, VS Code, Windsurf), a command like "npx -y @playwright/mcp", a URL, or "claude mcp add …". ARA converts it to Antigravity's format and fixes Windows problems.</p>
      <textarea id="mcpPaste" rows="5" dir="ltr" spellcheck="false" placeholder='{ "mcpServers": { "playwright": { "command": "npx", "args": ["-y", "@playwright/mcp@latest"] } } }'></textarea>
      <div class="row"><button class="btn" id="mcpCheck">${icon('search')}<span data-i18n="check">Check</span></button><span class="muted" data-i18n="orPreset">or pick a ready-made server:</span></div>
      <div class="presets" id="presets"></div>
      <div id="presetForm"></div>
      <div id="mcpPreview"></div>
    </section>
    <div id="mcpFiles"></div>
    <p class="hint" data-i18n="mcpHint">After a change: in Antigravity open Customizations → Installed → MCP Servers and press Refresh, or start a new chat.</p>
  </div>

  <div id="pane-skills" class="pane">
    <section class="panel" style="margin-bottom:18px">
      <div class="ph">${icon('plus')}<h2 data-i18n="skAdd">Add a skill</h2></div>
      <div class="two">
        <div>
          <label class="l" data-i18n="skGit">Install from GitHub</label>
          <input id="skLink" dir="ltr" placeholder="https://github.com/owner/repo/tree/main/skills/name">
          <div class="row"><button class="btn" id="skInstall">${icon('arrow')}<span data-i18n="install">Install</span></button></div>
          <div id="skChoices"></div>
        </div>
        <div>
          <label class="l" data-i18n="skNew">Write a new skill</label>
          <p class="muted" data-i18n="skNewSub">A folder with a SKILL.md file. The agent reads the description to decide when to use it.</p>
          <div class="row"><button class="btn" id="skNewBtn">${icon('plus')}<span data-i18n="newSkill">New skill</span></button></div>
        </div>
      </div>
      <label class="l" data-i18n="saveTo">Save to</label>
      <select id="skTarget"></select>
    </section>
    <div id="skList"></div>
  </div>

  <div id="pane-agents" class="pane">
    <section class="panel" style="margin-bottom:18px">
      <div class="ph">${icon('route')}<h2 data-i18n="agTitle">Custom agents &amp; subagents</h2></div>
      <p class="psub" data-i18n="agSub">Each agent is a Markdown file in .agents/agents. ARA checks tool names (a wrong name can make a subagent hang), models and folders.</p>
      <div class="row" style="margin-top:0"><button class="btn primary" id="agNew">${icon('plus')}<span data-i18n="newAgent">New agent</span></button></div>
    </section>
    <section class="panel" id="teamKit" style="margin-bottom:18px">
      <div class="ph">${icon('route')}<h2 data-i18n="tkTitle">Team kit · parallel sub-agents</h2></div>
      <p class="psub" data-i18n="tkSub">Installs a team lead, a worker and a reviewer agent plus the parallel-team skill. Then one chat can split a job between sub-agents that run at the same time, and merge and check the result.</p>
      <div class="frow"><div><label class="l" data-i18n="saveTo">Save to</label><select id="tkTarget"></select></div>
        <div><label class="l">&nbsp;</label><button class="btn primary" id="tkGo">${icon('plus')}<span data-i18n="tkInstall">Install team kit</span></button></div></div>
      <div class="sub" id="tkState" style="margin-top:8px"></div>
      <p class="muted" data-i18n="tkHow" style="margin-top:8px">How to use: pick "team-lead" as the agent in a new chat (or just say "split this between parallel sub-agents") and describe the whole job.</p>
    </section>
    <div id="agAccess"></div>
    <div id="agList"></div>
  </div>
</main>

<div class="scrim" id="scrim"></div>
<aside class="drawer wide" id="drawer" aria-hidden="true">
  <div class="dh"><h2 id="dTitle"></h2><button class="ib" id="dClose" title="Close">${icon('x')}</button></div>
  <div class="db" id="dBody"></div>
  <div class="df" id="dFoot"></div>
</aside>
<div id="toast" role="status"></div>
<script>window.__ARA__=${boot};</script>
<script>${CLIENT_JS}</script>
</body>
</html>`;
}

const CLIENT_JS = String.raw`
(function () {
  var B = window.__ARA__;
  var $ = function (id) { return document.getElementById(id); };
  var S = null, tab = 'mcp', preview = null;

  var T = {
    en: {
      navModels: 'Models', navCustom: 'MCP · Skills · Agents', navPhone: 'Phone · Memory · Tokens', heroTitle: 'Tools for <span>your agent</span>',
      heroSub: 'Add MCP servers, skills and subagents without hunting for folders or fixing JSON by hand. ARA checks everything and fixes common mistakes.',
      projects: 'Project folders', projectsSub: 'Add the folders you open in Antigravity to manage their own MCP servers, skills and agents (.agents folder). Global items work in every project.',
      add: 'Add', tabMcp: 'MCP servers', tabSkills: 'Skills', tabAgents: 'Agents', mcpAdd: 'Add an MCP server',
      mcpAddSub: 'Paste anything: the JSON from a README (Claude, Cursor, VS Code, Windsurf), a command like "npx -y @playwright/mcp", a URL, or "claude mcp add …". ARA converts it to Antigravity\'s format and fixes Windows problems.',
      check: 'Check', orPreset: 'or pick a ready-made server:', mcpHint: 'After a change: in Antigravity open Customizations → Installed → MCP Servers and press Refresh, or start a new chat.',
      skAdd: 'Add a skill', skGit: 'Install from GitHub', install: 'Install', skNew: 'Write a new skill', skNewSub: 'A folder with a SKILL.md file. The agent reads the description to decide when to use it.',
      newSkill: 'New skill', saveTo: 'Save to', agTitle: 'Custom agents & subagents', agSub: 'Each agent is a Markdown file in .agents/agents. ARA checks tool names (a wrong name can make a subagent hang), models and folders.',
      newAgent: 'New agent', global: 'Global (all projects)', fix: 'Fix', test: 'Test', edit: 'Edit', del: 'Delete', on: 'On', off: 'Off',
      saveAdd: 'Add to Antigravity', name: 'Name', json: 'Settings (JSON)', testing: 'Testing… (first run may download the package)',
      testOk: 'Works · {0} tools · {1} ms', testFail: 'Failed', noServers: 'No servers in this file yet.', noFile: 'File not created yet.',
      confirmDel: 'Delete "{0}"? (skills and agents go to ARA\'s trash folder)', saved: 'Saved', done: 'Done', removed: 'Removed',
      noSkills: 'No skills found. Install one from GitHub or write your own.', noAgents: 'No custom agents yet.',
      files: '{0} files', lines: '{0} lines', scripts: 'has scripts', choose: 'This link holds several skills. Pick one:',
      description: 'Description', descPh: 'What it does and when to use it (with words people will type)', instructions: 'Instructions (Markdown)',
      create: 'Create', save: 'Save', cancel: 'Cancel', model: 'Model', policy: 'Commands', tools: 'Tools', toolsSub: 'Leave all unchecked to give the agent every tool.',
      extraTools: 'Other tools (MCP tools like mcp_server_tool), comma separated', skills: 'Skills', mainAgent: 'Can be the main agent', subagent: 'Can be called as a subagent',
      prompt: 'System prompt (Markdown)', where: 'Location', editAgent: 'Edit agent', nested: 'This file has nested settings (mcpServers…). Edit it in a text editor.',
      paste: 'Paste something first', added: 'Added: {0}', fieldReq: 'Fill in: {0}', invalidJson: 'Settings are not valid JSON', serverName: 'Server name',
      inherit: 'inherit (model picked in chat)', pol_off: 'off (no commands)', pol_auto: 'auto (ask when risky)', pol_eager: 'eager (run without asking)', pol_sandbox: 'sandbox (default)',
      moveAll: 'Copy to the current folder', open: 'Path copied', copyPath: 'Copy path', disabledChip: 'off', allOk: 'All good',
      tkTitle: 'Team kit · parallel sub-agents', tkSub: 'Installs a team lead, a worker and a reviewer agent plus the parallel-team skill. Then one chat can split a job between sub-agents that run at the same time, and merge and check the result.',
      tkInstall: 'Install team kit', tkHow: 'How to use: pick "team-lead" as the agent in a new chat (or just say "split this between parallel sub-agents") and describe the whole job.',
      accTitle: 'Sub-agents without working tools', accSub: 'These sub-agents have no "tools" list, so Antigravity lets them only read and search: no commands, no file edits. One click gives them the same working tools as the main agent (a backup of each file is kept). Start a new chat afterwards.',
      accFix: 'Give them full access', accRecent: 'Seen without command/file tools:', accDone: 'Fixed: {0}', accNone: 'Nothing to fix.', accSkipped: 'Not changed: {0}',
      tkAll: 'Installed: {0}', tkMissing: 'Missing: {0}', tkNone: 'Not installed here yet', tkDone: 'Team kit: created {0}', tkSkipped: 'already there: {0}'
    },
    fa: {
      navModels: 'مدل‌ها', navCustom: 'MCP · مهارت · ایجنت', navPhone: 'گوشی · حافظه · توکن', heroTitle: 'ابزارهای <span>ایجنت شما</span>',
      heroSub: 'سرور MCP، مهارت (Skill) و ساب‌ایجنت را بدون گشتن دنبال پوشه و ویرایش دستی JSON اضافه کنید. ARA همه‌چیز را چک می‌کند و اشتباه‌های رایج را خودش درست می‌کند.',
      projects: 'پوشه‌های پروژه', projectsSub: 'پوشه‌هایی که در Antigravity باز می‌کنید را اضافه کنید تا MCP، مهارت و ایجنت مخصوص همان پروژه (پوشه .agents) را مدیریت کنید. موارد «سراسری» در همه پروژه‌ها کار می‌کنند.',
      add: 'افزودن', tabMcp: 'سرورهای MCP', tabSkills: 'مهارت‌ها', tabAgents: 'ایجنت‌ها', mcpAdd: 'افزودن سرور MCP',
      mcpAddSub: 'هر چیزی را بچسبانید: JSON از README (برای Claude، Cursor، VS Code، Windsurf)، یک دستور مثل npx -y @playwright/mcp، یک آدرس، یا claude mcp add. ARA آن را به فرمت Antigravity تبدیل می‌کند و مشکلات ویندوز را درست می‌کند.',
      check: 'بررسی', orPreset: 'یا یک سرور آماده انتخاب کنید:', mcpHint: 'بعد از هر تغییر: در Antigravity بروید Customizations ← Installed ← MCP Servers و Refresh بزنید، یا چت جدید باز کنید.',
      skAdd: 'افزودن مهارت', skGit: 'نصب از GitHub', install: 'نصب', skNew: 'نوشتن مهارت جدید', skNewSub: 'یک پوشه با فایل SKILL.md. ایجنت از روی «توضیح» تصمیم می‌گیرد کی از آن استفاده کند.',
      newSkill: 'مهارت جدید', saveTo: 'ذخیره در', agTitle: 'ایجنت‌ها و ساب‌ایجنت‌ها', agSub: 'هر ایجنت یک فایل Markdown در .agents/agents است. ARA نام ابزارها (نام غلط باعث گیر کردن ساب‌ایجنت می‌شود)، مدل و پوشه را چک می‌کند.',
      newAgent: 'ایجنت جدید', global: 'سراسری (همه پروژه‌ها)', fix: 'درست کن', test: 'تست', edit: 'ویرایش', del: 'حذف', on: 'روشن', off: 'خاموش',
      saveAdd: 'اضافه کن به Antigravity', name: 'نام', json: 'تنظیمات (JSON)', testing: 'در حال تست… (بار اول ممکن است بسته دانلود شود)',
      testOk: 'کار می‌کند · {0} ابزار · {1} میلی‌ثانیه', testFail: 'خطا', noServers: 'هنوز سروری در این فایل نیست.', noFile: 'فایل هنوز ساخته نشده.',
      confirmDel: '«{0}» حذف شود؟ (مهارت و ایجنت به سطل زباله ARA می‌رود)', saved: 'ذخیره شد', done: 'انجام شد', removed: 'حذف شد',
      noSkills: 'مهارتی پیدا نشد. از GitHub نصب کنید یا خودتان بنویسید.', noAgents: 'هنوز ایجنتی ساخته نشده.',
      files: '{0} فایل', lines: '{0} خط', scripts: 'اسکریپت دارد', choose: 'این لینک چند مهارت دارد. یکی را انتخاب کنید:',
      description: 'توضیح', descPh: 'چه کار می‌کند و کی باید استفاده شود (با کلمه‌هایی که کاربر تایپ می‌کند)', instructions: 'دستورالعمل (Markdown)',
      create: 'ساختن', save: 'ذخیره', cancel: 'انصراف', model: 'مدل', policy: 'اجرای دستور', tools: 'ابزارها', toolsSub: 'اگر هیچ‌کدام را تیک نزنید، ایجنت همه ابزارها را دارد.',
      extraTools: 'ابزارهای دیگر (ابزار MCP مثل mcp_server_tool)، با کاما جدا کنید', skills: 'مهارت‌ها', mainAgent: 'می‌تواند ایجنت اصلی باشد', subagent: 'می‌تواند ساب‌ایجنت باشد',
      prompt: 'دستور سیستمی (Markdown)', where: 'محل ذخیره', editAgent: 'ویرایش ایجنت', nested: 'این فایل تنظیمات تو در تو دارد (mcpServers…). با ویرایشگر متن ویرایشش کنید.',
      paste: 'اول چیزی بچسبانید', added: 'اضافه شد: {0}', fieldReq: 'این را پر کنید: {0}', invalidJson: 'تنظیمات JSON درست نیست', serverName: 'نام سرور',
      inherit: 'inherit (همان مدلی که در چت انتخاب شده)', pol_off: 'off (بدون اجرای دستور)', pol_auto: 'auto (برای کار خطرناک می‌پرسد)', pol_eager: 'eager (بدون پرسیدن اجرا می‌کند)', pol_sandbox: 'sandbox (پیش‌فرض)',
      moveAll: 'کپی به پوشه جدید', open: 'مسیر کپی شد', copyPath: 'کپی مسیر', disabledChip: 'خاموش', allOk: 'همه‌چیز درست است',
      tkTitle: 'کیت تیم · ساب‌ایجنت‌های همزمان', tkSub: 'یک ایجنت سرگروه، یک ایجنت کارگر، یک ایجنت بازبین و مهارت parallel-team را نصب می‌کند. بعد یک چت می‌تواند کار را بین چند ساب‌ایجنت همزمان تقسیم کند و نتیجه را جمع و بررسی کند.',
      accTitle: 'ساب‌ایجنت‌های بدون ابزار کار', accSub: 'این ساب‌ایجنت‌ها فهرست tools ندارند، پس Antigravity فقط اجازه خواندن و جستجو به آن‌ها می‌دهد: نه دستور، نه ویرایش فایل. با یک کلیک همان ابزارهای ایجنت اصلی را می‌گیرند (از هر فایل بکاپ گرفته می‌شود). بعدش یک چت جدید باز کنید.',
      accFix: 'دسترسی کامل بده', accRecent: 'بدون ابزار دستور/فایل دیده شد:', accDone: 'درست شد: {0}', accNone: 'چیزی برای درست کردن نیست.', accSkipped: 'تغییر نکرد: {0}',
      'i:ag:no-tools': 'فهرست tools ندارد: به‌عنوان ساب‌ایجنت فقط می‌تواند بخواند و جستجو کند - نه دستور، نه ویرایش فایل. همان ابزارهای ایجنت اصلی را به آن بدهید.',
      tkInstall: 'نصب کیت تیم', tkHow: 'روش استفاده: در چت جدید ایجنت «team-lead» را انتخاب کنید (یا فقط بنویسید «این کار را بین ساب‌ایجنت‌ها تقسیم کن و همزمان اجرا کن») و کل کار را توضیح دهید.',
      tkAll: 'نصب شده: {0}', tkMissing: 'نصب نشده: {0}', tkNone: 'هنوز اینجا نصب نشده', tkDone: 'کیت تیم: ساخته شد {0}', tkSkipped: 'از قبل بود: {0}',
      'i:ag:no-team-tools': 'این ایجنت نمی‌تواند ساب‌ایجنت بسازد: invoke_subagent را به ابزارهایش اضافه کنید تا بتواند کار را همزمان تقسیم کند.',
      'i:ag:nested-team': 'این ساب‌ایجنت خودش هم می‌تواند ساب‌ایجنت بسازد. تیم تو در تو درخواست‌ها و محدودیت سرعت را چند برابر می‌کند؛ اگر لازم نیست invoke_subagent/swarm را حذف کنید.',
      // issue texts by code
      'i:mcp:empty': 'فایل خالی است و Antigravity نمی‌تواند آن را بخواند.',
      'i:mcp:json': 'فایل JSON معتبر نیست.',
      'i:mcp:vscode': 'فایل با فرمت VS Code (کلید servers) است؛ Antigravity کلید mcpServers را می‌خواند.',
      'i:mcp:no-servers': 'بخش mcpServers ندارد.',
      'i:mcp:legacy': 'این سرورها در پوشه قدیمی هستند و Antigravity 2 آن‌ها را نمی‌خواند.',
      'i:mcp:transport': 'نه command دارد نه آدرس (serverUrl).',
      'i:mcp:both': 'هم command دارد هم آدرس؛ فقط یکی استفاده می‌شود.',
      'i:mcp:sse': 'سرور از نوع قدیمی SSE است و Antigravity پشتیبانی نمی‌کند. ARA می‌تواند با پل mcp-remote وصلش کند.',
      'i:mcp:url': 'آدرس باید با http:// یا https:// شروع شود.',
      'i:mcp:args': 'args باید فهرستی از متن باشد.',
      'i:mcp:win-shim': 'این دستور یک فایل .cmd است و Antigravity در ویندوز مستقیم اجرایش نمی‌کند. ARA آن را با cmd /c اجرا می‌کند.',
      'i:mcp:not-found': 'این برنامه روی کامپیوتر پیدا نشد (باید نصب شود).',
      'i:mcp:relative': 'مسیر نسبی از پوشه برنامه Antigravity حساب می‌شود؛ مسیر کامل بدهید یا cwd تنظیم کنید.',
      'i:mcp:placeholder': 'یک \${…} از VS Code/Cursor دارد که Antigravity پرش نمی‌کند؛ مقدار واقعی بگذارید.',
      'i:mcp:env-empty': 'یکی از مقدارهای env خالی یا نمونه است (کلید واقعی بگذارید).',
      'i:mcp:type': 'فیلد type مال VS Code است و نادیده گرفته می‌شود.',
      'i:mcp:name': 'در نام سرور فقط حرف انگلیسی، عدد، - _ . بگذارید.',
      'i:sk:case': 'نام فایل باید دقیقاً SKILL.md باشد.',
      'i:sk:nested': 'SKILL.md یک پوشه زیادی داخل رفته و پیدا نمی‌شود.',
      'i:sk:pack': 'این پوشه چند مهارت را با هم دارد؛ هر مهارت باید مستقیم در پوشه skills باشد.',
      'i:sk:missing': 'فایل SKILL.md در این پوشه نیست.',
      'i:sk:no-frontmatter': 'SKILL.md باید با بلوک --- (name و description) شروع شود.',
      'i:sk:unclosed': 'بلوک بالای فایل خط بسته --- ندارد.',
      'i:sk:yaml': 'یک خط از بلوک بالای فایل درست نیست.',
      'i:sk:no-description': 'توضیح (description) ندارد؛ بدون آن ایجنت هیچ‌وقت از این مهارت استفاده نمی‌کند.',
      'i:sk:long-description': 'توضیح خیلی بلند است (حداکثر ۱۰۲۴ حرف).',
      'i:sk:short-description': 'توضیح کوتاه است؛ بنویسید چه کار می‌کند و کی استفاده شود.',
      'i:sk:bad-name': 'نام باید با حروف کوچک انگلیسی، عدد و خط تیره باشد.',
      'i:sk:name-folder': 'نام با نام پوشه یکی نیست.',
      'i:sk:bad-folder': 'نام پوشه حروف بزرگ یا فاصله دارد.',
      'i:sk:long': 'متن بیشتر از ۵۰۰ خط است؛ جزئیات را به پوشه references ببرید.',
      'i:sk:empty-body': 'بعد از بلوک بالا هیچ دستورالعملی نیست.',
      'i:sk:legacy': 'در پوشه قدیمی است؛ به پوشه جدید منتقلش کنید تا همه نسخه‌ها پیدایش کنند.',
      'i:sk:scripts': 'اسکریپت دارد که ایجنت ممکن است اجرا کند؛ قبل از اعتماد نگاهش کنید.',
      'i:sk:duplicate': 'یک مهارت دیگر با همین نام هست؛ فقط یکی استفاده می‌شود.',
      'i:ag:no-frontmatter': 'فایل باید با بلوک --- (name، description، tools) شروع شود.',
      'i:ag:unclosed': 'بلوک بالای فایل خط بسته --- ندارد.',
      'i:ag:yaml': 'یک خط از بلوک بالای فایل درست نیست.',
      'i:ag:misplaced': 'در پوشه اشتباه است؛ Antigravity فقط .agents/agents را می‌خواند و این فایل هیچ‌وقت لود نمی‌شود.',
      'i:ag:no-name': 'نام (name) ندارد.',
      'i:ag:bad-name': 'نام باید با حروف کوچک انگلیسی، عدد و خط تیره باشد.',
      'i:ag:no-description': 'توضیح ندارد؛ ایجنت اصلی از روی توضیح ساب‌ایجنت را انتخاب می‌کند.',
      'i:ag:short-description': 'توضیح کوتاه است؛ بنویسید برای چه کاری است و کی صدا زده شود.',
      'i:ag:tools-string': 'tools باید فهرست باشد.',
      'i:ag:unknown-tools': 'نام ابزار غلط است؛ طبق مستندات Antigravity این باعث گیر کردن ساب‌ایجنت می‌شود.',
      'i:ag:dup-tools': 'یک ابزار دو بار آمده.',
      'i:ag:model': 'این مدل وجود ندارد (inherit، flash، flash_lite یا pro).',
      'i:ag:policy': 'مقدار اجرای دستور درست نیست (off، auto، eager یا sandbox).',
      'i:ag:unusable': 'هم mainAgent و هم subagent خاموش است؛ ایجنت هیچ‌وقت اجرا نمی‌شود.',
      'i:ag:skill-missing': 'این مهارت پیدا نشد.',
      'i:ag:unknown-keys': 'تنظیم ناشناخته دارد که نادیده گرفته می‌شود.',
      'i:ag:empty-body': 'دستور سیستمی ندارد (متن بعد از بلوک بالا خالی است).',
      'i:ag:duplicate': 'ایجنت دیگری با همین نام هست.'
    }
  };
  var lang = 'en';
  try { lang = localStorage.getItem('ara.lang') || ((navigator.language || '').indexOf('fa') === 0 ? 'fa' : 'en'); } catch (e) {}
  function t(k) {
    var s = (T[lang] && T[lang][k]) || T.en[k] || k;
    for (var i = 1; i < arguments.length; i++) s = s.split('{' + (i - 1) + '}').join(String(arguments[i]));
    return s;
  }
  function applyLang() {
    document.documentElement.lang = lang;
    document.body.dir = lang === 'fa' ? 'rtl' : 'ltr';
    [].forEach.call(document.querySelectorAll('[data-i18n]'), function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    [].forEach.call(document.querySelectorAll('[data-i18n-html]'), function (el) { el.innerHTML = t(el.getAttribute('data-i18n-html')); });
    [].forEach.call(document.querySelectorAll('[data-lang]'), function (b) { b.className = b.getAttribute('data-lang') === lang ? 'on' : ''; });
  }
  [].forEach.call(document.querySelectorAll('[data-lang]'), function (b) {
    b.addEventListener('click', function () {
      lang = b.getAttribute('data-lang');
      try { localStorage.setItem('ara.lang', lang); } catch (e) {}
      applyLang(); renderAll();
    });
  });

  function ic(n) { return '<svg class="i" viewBox="0 0 24 24">' + B.icons[n] + '</svg>'; }
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function attr(s) { return esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  var toastEl = $('toast'), toastTimer = null;
  function toast(msg, cls) {
    toastEl.textContent = msg; toastEl.className = 'show ' + (cls || '');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.className = ''; }, 3600);
  }
  function api(route, body) {
    return fetch('/api/customize/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-ARA-Control': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || ('HTTP ' + r.status)); if (j.state) { S = j.state; renderAll(); } return j; }); });
  }
  function err(e) { toast(e.message || String(e), 'bad'); }
  function load() {
    fetch('/api/customize/state').then(function (r) { return r.json(); }).then(function (j) { S = j; renderAll(); }).catch(err);
  }

  // ── issues ──
  function issuesHtml(list, dom, data) {
    if (!list || !list.length) return '';
    return '<div class="iss">' + list.map(function (i) {
      var key = 'i:' + dom + ':' + i.code, fa = lang === 'fa' && T.fa[key];
      var main = fa ? esc(fa) + '<span class="en" dir="auto">' + esc(i.message) + '</span>' : esc(i.message);
      var fx = i.fix ? '<button class="btn sm" data-fix="' + attr(i.fix) + '" ' + data + '>' + ic('check') + t('fix') + '</button>' : '';
      return '<div class="is ' + i.level + '"><span class="d"></span><span class="tx">' + main + '</span>' + fx + '</div>';
    }).join('') + '</div>';
  }
  function statusChip(s) {
    if (s === 'error') return '<span class="chip fail">' + (lang === 'fa' ? 'خطا' : 'error') + '</span>';
    if (s === 'warn') return '<span class="chip warn">' + (lang === 'fa' ? 'هشدار' : 'warning') + '</span>';
    if (s === 'off') return '<span class="chip off">' + t('disabledChip') + '</span>';
    return '<span class="chip pass">OK</span>';
  }
  function countBadge(id, list, getStatus) {
    var el = $(id), bad = 0, warn = 0;
    list.forEach(function (x) { var s = getStatus(x); if (s === 'error') bad++; else if (s === 'warn') warn++; });
    el.textContent = list.length + (bad ? ' · ' + bad + ' !' : '');
    el.className = 'n' + (bad ? ' bad' : warn ? ' warn' : '');
  }
  function targets() {
    var o = [{ v: '', l: t('global') }];
    (S ? S.workspaces : []).forEach(function (w) { o.push({ v: w, l: w }); });
    return o;
  }
  function targetOptions(sel) {
    return targets().map(function (x) { return '<option value="' + attr(x.v) + '"' + (x.v === (sel || '') ? ' selected' : '') + '>' + esc(x.l) + '</option>'; }).join('');
  }
  function targetOf(v) { return v ? { scope: 'workspace', workspace: v } : { scope: 'global' }; }

  // ── tabs ──
  function setTab(n) {
    tab = n;
    [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.className = b.getAttribute('data-tab') === n ? 'on' : ''; });
    [].forEach.call(document.querySelectorAll('.pane'), function (p) { p.style.display = p.id === 'pane-' + n ? '' : 'none'; });
    try { history.replaceState(null, '', '#' + n); } catch (e) {}
  }
  [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); }); });

  function renderAll() {
    if (!S) return;
    renderWs(); renderPresets(); renderMcp(); renderPreview(); renderSkills(); renderAgents();
    renderTeamKit();
    var all = []; S.mcp.forEach(function (f) { f.servers.forEach(function (s) { all.push(s); }); });
    countBadge('nMcp', all, function (s) { return s.status; });
    countBadge('nSkills', S.skills, function (s) { return s.status; });
    countBadge('nAgents', S.agents, function (s) { return s.status; });
  }

  // ── workspaces ──
  function renderWs() {
    $('wsList').innerHTML = S.workspaces.map(function (w) {
      return '<span class="wsc">' + esc(w) + '<button data-wsdel="' + attr(w) + '" title="' + attr(t('del')) + '">×</button></span>';
    }).join('');
    $('skTarget').innerHTML = targetOptions($('skTarget').value);
  }
  $('wsAdd').addEventListener('click', function () {
    var v = $('wsIn').value.trim(); if (!v) return;
    api('workspace/add', { dir: v }).then(function () { $('wsIn').value = ''; toast(t('done'), 'ok'); }).catch(err);
  });
  $('wsIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('wsAdd').click(); });

  // ── MCP: add ──
  var presetSel = null;
  function renderPresets() {
    $('presets').innerHTML = S.presets.map(function (p) {
      return '<button class="pre' + (presetSel === p.id ? ' on' : '') + '" data-preset="' + attr(p.id) + '"><b>' + esc(p.label) + '</b>' + esc(p.description) + (p.needs ? '<br><small>' + esc(p.needs) + '</small>' : '') + '</button>';
    }).join('');
  }
  function showPreset(id) {
    presetSel = id; renderPresets();
    var p = S.presets.filter(function (x) { return x.id === id; })[0];
    if (!p.fields || !p.fields.length) { $('presetForm').innerHTML = ''; runPreview(api('mcp/preset', { id: id, values: {} })); return; }
    $('presetForm').innerHTML = '<div class="pv2">' + p.fields.map(function (f) {
      return '<label class="l">' + esc(f.label) + ' <b>*</b></label><input data-pf="' + attr(f.key) + '" dir="ltr" ' + (f.secret ? 'type="password" ' : '') + 'placeholder="' + attr(f.placeholder || '') + '">';
    }).join('') + '<div class="row"><button class="btn" id="pfGo">' + ic('check') + t('check') + '</button></div></div>';
    $('pfGo').addEventListener('click', function () {
      var vals = {}; [].forEach.call(document.querySelectorAll('[data-pf]'), function (i) { vals[i.getAttribute('data-pf')] = i.value; });
      runPreview(api('mcp/preset', { id: id, values: vals }));
    });
  }
  function runPreview(p) {
    p.then(function (r) { preview = r; $('presetForm').innerHTML = presetSel && preview ? $('presetForm').innerHTML : ''; renderPreview(); }).catch(err);
  }
  $('mcpCheck').addEventListener('click', function () {
    var v = $('mcpPaste').value.trim(); if (!v) { toast(t('paste'), 'bad'); return; }
    presetSel = null; renderPresets(); $('presetForm').innerHTML = '';
    runPreview(api('mcp/preview', { text: v }));
  });
  function renderPreview() {
    var box = $('mcpPreview');
    if (!preview) { box.innerHTML = ''; return; }
    var names = Object.keys(preview.servers);
    box.innerHTML = '<div class="pv2">' + (preview.notes || []).map(function (n) { return '<div class="is info"><span class="d"></span><span class="tx" dir="ltr">' + esc(n) + '</span></div>'; }).join('') +
      names.map(function (n, i) {
        return '<div class="item" style="grid-template-columns:1fr"><div><div class="frow"><div><label class="l">' + t('serverName') + '</label><input data-pvn="' + i + '" value="' + attr(n) + '" dir="ltr"></div>' +
          '<div><label class="l">' + t('saveTo') + '</label><select data-pvt="' + i + '">' + targetOptions('') + '</select></div></div>' +
          '<label class="l">' + t('json') + '</label><textarea data-pvj="' + i + '" rows="7" dir="ltr" spellcheck="false">' + esc(JSON.stringify(preview.servers[n], null, 2)) + '</textarea>' +
          issuesHtml((preview.checks || {})[n] || [], 'mcp', 'disabled title="(after adding)"') +
          '<div class="row"><button class="btn" data-pvtest="' + i + '">' + ic('bolt') + t('test') + '</button><div class="grow"></div><button class="btn primary" data-pvadd="' + i + '">' + ic('plus') + t('saveAdd') + '</button></div><div data-pvres="' + i + '"></div></div></div>';
      }).join('') + '</div>';
  }
  function pvServer(i) {
    var raw = document.querySelector('[data-pvj="' + i + '"]').value;
    try { return JSON.parse(raw); } catch (e) { toast(t('invalidJson'), 'bad'); return null; }
  }
  function testResult(r) {
    if (r.ok) return '<div class="tres"><b class="ok">' + esc(t('testOk', r.tools.length, r.ms)) + '</b>' + (r.serverName ? ' <span class="muted" dir="ltr">' + esc(r.serverName + ' ' + (r.serverVersion || '')) + '</span>' : '') +
      '<div class="tools">' + r.tools.map(function (x) { return '<span title="' + attr(x.description) + '">' + esc(x.name) + '</span>'; }).join('') + '</div></div>';
    return '<div class="tres"><b class="bad">' + t('testFail') + ':</b> <span dir="ltr">' + esc(r.error || '') + '</span>' + (r.log ? '<pre>' + esc(r.log) + '</pre>' : '') + '</div>';
  }
  function runTest(body, out) {
    out.innerHTML = '<div class="tres"><span class="spin"></span> ' + esc(t('testing')) + '</div>';
    fetch('/api/customize/mcp/test', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-ARA-Control': '1' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(function (r) { out.innerHTML = r.error && !('ok' in r) ? testResult({ ok: false, error: r.error }) : testResult(r); })
      .catch(function (e) { out.innerHTML = testResult({ ok: false, error: e.message }); });
  }

  // ── MCP: list ──
  function summary(s) {
    if (s.command) return [s.command].concat(s.args || []).join(' ');
    return s.serverUrl || s.url || '';
  }
  function renderMcp() {
    $('mcpFiles').innerHTML = S.mcp.map(function (f, fi) {
      var label = f.kind === 'global' ? t('global') : f.label;
      var body = !f.exists ? '<div class="empty2">' + t('noFile') + '</div>' : !f.servers.length ? '<div class="empty2">' + t('noServers') + '</div>' :
        f.servers.map(function (s, si) {
          var d = 'data-f="' + fi + '" data-s="' + si + '"';
          return '<div class="item"><div><div class="nm">' + esc(s.name) + ' <span class="chip">' + esc(s.transport) + '</span> ' + statusChip(s.status) + '</div>' +
            '<div class="sub">' + esc(summary(s.server)) + '</div>' + issuesHtml(s.issues, 'mcp', d) + '<div data-res="' + fi + '-' + si + '"></div></div>' +
            '<div class="acts"><button class="btn sm" data-mtest ' + d + '>' + ic('bolt') + t('test') + '</button>' +
            '<button class="tg' + (s.server.disabled ? '' : ' on') + '" data-mtog ' + d + ' title="' + attr(s.server.disabled ? t('off') : t('on')) + '"></button>' +
            '<button class="ib" data-medit ' + d + ' title="' + attr(t('edit')) + '">' + ic('sliders') + '</button>' +
            '<button class="ib del" data-mdel ' + d + ' title="' + attr(t('del')) + '">' + ic('trash') + '</button></div></div>';
        }).join('');
      return '<div class="box"><h3>' + ic('link') + esc(label) + ' <span class="path">' + esc(f.file) + '</span></h3>' + issuesHtml(f.issues, 'mcp', 'data-f="' + fi + '"') + body + '</div>';
    }).join('');
  }
  function mcpAt(el) {
    var f = S.mcp[+el.getAttribute('data-f')], si = el.getAttribute('data-s');
    return { file: f, server: si == null ? null : f.servers[+si] };
  }
  function openMcpEdit(file, entry) {
    api('mcp/get', { file: file.file, name: entry.name }).then(function (r) {
      openDrawer(t('edit') + ' · ' + entry.name,
        '<label class="l">' + t('serverName') + '</label><input id="meName" dir="ltr" value="' + attr(entry.name) + '">' +
        '<label class="l">' + t('json') + '</label><textarea id="meJson" rows="16" dir="ltr" spellcheck="false">' + esc(JSON.stringify(r.server, null, 2)) + '</textarea><div id="meRes"></div>',
        '<button class="btn" id="meTest">' + ic('bolt') + t('test') + '</button><div class="grow"></div><button class="btn primary" id="meSave">' + t('save') + '</button>');
      $('meTest').addEventListener('click', function () { var s; try { s = JSON.parse($('meJson').value); } catch (e) { toast(t('invalidJson'), 'bad'); return; } runTest({ server: s }, $('meRes')); });
      $('meSave').addEventListener('click', function () {
        var s; try { s = JSON.parse($('meJson').value); } catch (e) { toast(t('invalidJson'), 'bad'); return; }
        api('mcp/save', { file: file.file, name: entry.name, newName: $('meName').value.trim(), server: s }).then(function () { closeDrawer(); toast(t('saved'), 'ok'); }).catch(err);
      });
    }).catch(err);
  }

  // ── skills ──
  function renderSkills() {
    var list = S.skills;
    if (!list.length) { $('skList').innerHTML = '<div class="box empty2">' + t('noSkills') + '</div>'; return; }
    var groups = {};
    list.forEach(function (s, i) { var k = s.kind === 'global' ? t('global') : s.location; (groups[k] = groups[k] || []).push(i); });
    $('skList').innerHTML = Object.keys(groups).map(function (g) {
      return '<div class="box"><h3>' + ic('bolt') + esc(g) + '</h3>' + groups[g].map(function (i) {
        var s = list[i], d = 'data-k="' + i + '"';
        return '<div class="item"><div><div class="nm">' + esc(s.name) + ' ' + statusChip(s.status) + (s.hasScripts ? ' <span class="chip info">' + t('scripts') + '</span>' : '') + '</div>' +
          (s.description ? '<div class="desc">' + esc(s.description) + '</div>' : '') +
          '<div class="sub">' + esc(s.dir) + ' · ' + t('files', s.files) + (s.lines ? ' · ' + t('lines', s.lines) : '') + '</div>' + issuesHtml(s.issues, 'sk', d) + '</div>' +
          '<div class="acts"><button class="ib" data-kcopy ' + d + ' title="' + attr(t('copyPath')) + '">' + ic('copy') + '</button><button class="ib del" data-kdel ' + d + ' title="' + attr(t('del')) + '">' + ic('trash') + '</button></div></div>';
      }).join('') + '</div>';
    }).join('');
  }
  $('skInstall').addEventListener('click', function () { install($('skLink').value.trim()); });
  function install(link) {
    if (!link) { toast(t('paste'), 'bad'); return; }
    $('skChoices').innerHTML = '<div class="tres"><span class="spin"></span></div>';
    api('skills/install', { target: targetOf($('skTarget').value), link: link }).then(function (r) {
      if (r.choices) {
        $('skChoices').innerHTML = '<p class="muted" style="margin-top:10px">' + t('choose') + '</p><div class="tools">' + r.choices.map(function (c) {
          return '<button class="btn sm" data-choice="' + attr(c) + '">' + esc(c.split('/').pop()) + '</button>';
        }).join(' ') + '</div>';
      } else { $('skChoices').innerHTML = ''; $('skLink').value = ''; toast(t('added', r.installed), 'ok'); }
    }).catch(function (e) { $('skChoices').innerHTML = ''; err(e); });
  }
  $('skNewBtn').addEventListener('click', function () {
    openDrawer(t('newSkill'),
      '<label class="l">' + t('where') + '</label><select id="snT">' + targetOptions($('skTarget').value) + '</select>' +
      '<label class="l">' + t('name') + ' <b>*</b></label><input id="snN" dir="ltr" placeholder="my-skill">' +
      '<label class="l">' + t('description') + ' <b>*</b></label><textarea id="snD" rows="3" style="white-space:pre-wrap" placeholder="' + attr(t('descPh')) + '"></textarea>' +
      '<label class="l">' + t('instructions') + '</label><textarea id="snB" class="prompt" dir="auto" spellcheck="false"></textarea>',
      '<div class="grow"></div><button class="btn primary" id="snGo">' + t('create') + '</button>');
    $('snGo').addEventListener('click', function () {
      api('skills/create', { target: targetOf($('snT').value), name: $('snN').value, description: $('snD').value, body: $('snB').value })
        .then(function () { closeDrawer(); toast(t('saved'), 'ok'); setTab('skills'); }).catch(err);
    });
  });

  // ── agents ──
  function renderAccess() {
    var box = $('agAccess'); if (!box) return;
    var need = S.agents.filter(function (a) { return a.issues.some(function (i) { return i.code === 'no-tools'; }) && !a.mainAgent; });
    var recent = (S.access && S.access.limited) || [];
    if (!need.length && !recent.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<section class="panel" style="margin-bottom:18px;border-color:#d97706"><div class="ph">' + ic('route') + '<h2>' + esc(t('accTitle')) + '</h2></div>' +
      '<p class="psub">' + esc(t('accSub')) + '</p>' +
      (need.length ? '<div class="sub">' + need.map(function (a) { return esc(a.name); }).join(' · ') + '</div>' : '') +
      (recent.length ? '<div class="sub" style="margin-top:6px">' + esc(t('accRecent')) + ' ' + recent.slice(0, 5).map(function (r) { return esc(r.title) + ' (' + esc(r.missing.join(', ')) + ')'; }).join(' · ') + '</div>' : '') +
      (need.length ? '<div class="row"><button class="btn primary" id="accFix">' + ic('check') + esc(t('accFix')) + '</button></div>' : '') + '</section>';
    var b = $('accFix');
    if (b) b.onclick = function () {
      api('agents/fix-all', {}).then(function (r) {
        toast(r.fixed && r.fixed.length ? t('accDone', r.fixed.join(', ')) : (r.skipped && r.skipped.length ? t('accSkipped', r.skipped.join('; ')) : t('accNone')), 'ok'); load();
      }).catch(err);
    };
  }
  function renderAgents() {
    renderAccess();
    var list = S.agents;
    if (!list.length) { $('agList').innerHTML = '<div class="box empty2">' + t('noAgents') + '</div>'; return; }
    var groups = {};
    list.forEach(function (a, i) { var k = a.kind === 'global' ? t('global') : a.location; (groups[k] = groups[k] || []).push(i); });
    $('agList').innerHTML = Object.keys(groups).map(function (g) {
      return '<div class="box"><h3>' + ic('route') + esc(g) + '</h3>' + groups[g].map(function (i) {
        var a = list[i], d = 'data-a="' + i + '"';
        var roles = (a.mainAgent ? 'main ' : '') + (a.subagent ? 'subagent' : '');
        return '<div class="item"><div><div class="nm">' + esc(a.name) + ' <span class="chip">' + esc(a.model) + '</span> <span class="chip">' + esc(roles) + '</span> ' + statusChip(a.status) + '</div>' +
          (a.description ? '<div class="desc">' + esc(a.description) + '</div>' : '') +
          '<div class="sub">' + esc(a.file) + (a.tools.length ? ' · tools: ' + esc(a.tools.join(', ')) : '') + '</div>' + issuesHtml(a.issues, 'ag', d) + '</div>' +
          '<div class="acts">' + (a.editable && a.kind !== 'misplaced' ? '<button class="ib" data-aedit ' + d + ' title="' + attr(t('edit')) + '">' + ic('sliders') + '</button>' : '') +
          '<button class="ib" data-acopy ' + d + ' title="' + attr(t('copyPath')) + '">' + ic('copy') + '</button><button class="ib del" data-adel ' + d + ' title="' + attr(t('del')) + '">' + ic('trash') + '</button></div></div>';
      }).join('') + '</div>';
    }).join('');
  }
  function agentForm(a, prompt) {
    var tools = a ? a.tools : [], known = {};
    var groups = S.toolGroups.map(function (g) {
      return '<div class="g"><b>' + esc(g.label) + '</b>' + g.tools.map(function (x) { known[x] = 1; return '<label><input type="checkbox" data-tool="' + attr(x) + '"' + (tools.indexOf(x) >= 0 ? ' checked' : '') + '>' + esc(x) + '</label>'; }).join('') + '</div>';
    }).join('');
    var extra = tools.filter(function (x) { return !known[x]; }).join(', ');
    var skillNames = []; S.skills.forEach(function (s) { if (skillNames.indexOf(s.name) < 0) skillNames.push(s.name); });
    var sk = a ? a.skills : [];
    var skillHtml = skillNames.length ? '<div class="tgrid"><div class="g">' + skillNames.map(function (n) { return '<label><input type="checkbox" data-skill="' + attr(n) + '"' + (sk.indexOf(n) >= 0 ? ' checked' : '') + '>' + esc(n) + '</label>'; }).join('') + '</div></div>' : '<p class="muted">—</p>';
    var pol = function (p) { return '<option value="' + p + '"' + ((a ? a.policy : 'sandbox') === p ? ' selected' : '') + '>' + esc(t('pol_' + p)) + '</option>'; };
    var mod = function (m) { return '<option value="' + m + '"' + ((a ? a.model : 'inherit') === m ? ' selected' : '') + '>' + esc(m === 'inherit' ? t('inherit') : m) + '</option>'; };
    return (a ? '' : '<label class="l">' + t('where') + '</label><select id="afT">' + targetOptions(S.workspaces[0] || '') + '</select>') +
      '<div class="frow"><div><label class="l">' + t('name') + ' <b>*</b></label><input id="afN" dir="ltr" placeholder="code-reviewer" value="' + attr(a ? a.name : '') + '"></div>' +
      '<div><label class="l">' + t('model') + '</label><select id="afM">' + S.models.map(mod).join('') + '</select></div></div>' +
      '<label class="l">' + t('description') + ' <b>*</b></label><textarea id="afD" rows="2" style="white-space:pre-wrap" dir="auto">' + esc(a ? a.description : '') + '</textarea>' +
      '<div class="frow"><div><label class="l">' + t('policy') + '</label><select id="afP">' + S.policies.map(pol).join('') + '</select></div>' +
      '<div><label class="l">&nbsp;</label><label class="check"><input type="checkbox" id="afMain"' + (!a || a.mainAgent ? ' checked' : '') + '>' + t('mainAgent') + '</label><label class="check"><input type="checkbox" id="afSub"' + (!a || a.subagent ? ' checked' : '') + '>' + t('subagent') + '</label></div></div>' +
      '<label class="l">' + t('tools') + '</label><p class="muted">' + t('toolsSub') + '</p><div class="tgrid">' + groups + '</div>' +
      '<label class="l">' + t('extraTools') + '</label><input id="afX" dir="ltr" value="' + attr(extra) + '">' +
      '<label class="l">' + t('skills') + '</label>' + skillHtml +
      '<label class="l">' + t('prompt') + '</label><textarea id="afB" class="prompt" dir="auto" spellcheck="false">' + esc(prompt || '') + '</textarea>';
  }
  function agentPayload() {
    var tools = []; [].forEach.call(document.querySelectorAll('[data-tool]'), function (c) { if (c.checked) tools.push(c.getAttribute('data-tool')); });
    $('afX').value.split(',').forEach(function (x) { x = x.trim(); if (x && tools.indexOf(x) < 0) tools.push(x); });
    var skills = []; [].forEach.call(document.querySelectorAll('[data-skill]'), function (c) { if (c.checked) skills.push(c.getAttribute('data-skill')); });
    return { name: $('afN').value, description: $('afD').value, model: $('afM').value, commandExecutionPolicy: $('afP').value,
      mainAgent: $('afMain').checked, subagent: $('afSub').checked, tools: tools, skills: skills, prompt: $('afB').value };
  }
  $('agNew').addEventListener('click', function () {
    openDrawer(t('newAgent'), agentForm(null, ''), '<div class="grow"></div><button class="btn primary" id="afGo">' + t('create') + '</button>');
    $('afGo').addEventListener('click', function () {
      var p = agentPayload(); p.target = targetOf($('afT').value);
      api('agents/create', p).then(function () { closeDrawer(); toast(t('saved'), 'ok'); }).catch(err);
    });
  });
  // ── team kit ──
  function renderTeamKit() {
    var sel = $('tkTarget'), cur = sel.value || (S.workspaces[0] || '');
    sel.innerHTML = targetOptions(cur);
    var st = S.teamKit ? (sel.value ? S.teamKit.workspaces[sel.value] : S.teamKit.global) : null;
    if (!st) { $('tkState').textContent = ''; return; }
    $('tkState').innerHTML = !st.installed.length ? esc(t('tkNone')) :
      esc(t('tkAll', st.installed.join(', '))) + (st.missing.length ? ' · ' + esc(t('tkMissing', st.missing.join(', '))) : ' ✓');
  }
  $('tkTarget').addEventListener('change', renderTeamKit);
  $('tkGo').addEventListener('click', function () {
    api('team/install', { target: targetOf($('tkTarget').value) }).then(function (r) {
      var res = r.result || { created: [], skipped: [] };
      toast(t('tkDone', res.created.join(', ') || '—') + (res.skipped.length ? ' · ' + t('tkSkipped', res.skipped.join(', ')) : ''), 'ok');
    }).catch(err);
  });
  function openAgentEdit(a) {
    api('agents/get', { file: a.file }).then(function (r) {
      openDrawer(t('editAgent') + ' · ' + a.name, agentForm(r.agent, r.prompt), '<div class="grow"></div><button class="btn primary" id="afGo">' + t('save') + '</button>');
      $('afGo').addEventListener('click', function () {
        var p = agentPayload(); p.file = a.file;
        api('agents/update', p).then(function () { closeDrawer(); toast(t('saved'), 'ok'); }).catch(err);
      });
    }).catch(err);
  }

  // ── drawer ──
  function openDrawer(title, body, foot) {
    $('dTitle').textContent = title; $('dBody').innerHTML = body; $('dFoot').innerHTML = foot;
    document.body.classList.add('dr'); $('drawer').setAttribute('aria-hidden', 'false');
  }
  function closeDrawer() { document.body.classList.remove('dr'); $('drawer').setAttribute('aria-hidden', 'true'); }
  $('dClose').addEventListener('click', closeDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });
  function copy(text) {
    try { navigator.clipboard.writeText(text).then(function () { toast(t('open'), 'ok'); }); } catch (e) { window.prompt('', text); }
  }

  // ── one click handler for everything in the lists ──
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('button') : null;
    if (!el) return;
    var x;
    if (el.hasAttribute('data-preset')) return showPreset(el.getAttribute('data-preset'));
    if (el.hasAttribute('data-wsdel')) return api('workspace/remove', { dir: el.getAttribute('data-wsdel') }).catch(err);
    if (el.hasAttribute('data-choice')) return install(el.getAttribute('data-choice'));
    if (el.hasAttribute('data-pvtest')) { x = pvServer(el.getAttribute('data-pvtest')); if (x) runTest({ server: x }, document.querySelector('[data-pvres="' + el.getAttribute('data-pvtest') + '"]')); return; }
    if (el.hasAttribute('data-pvadd')) {
      var i = el.getAttribute('data-pvadd'); x = pvServer(i); if (!x) return;
      var name = document.querySelector('[data-pvn="' + i + '"]').value.trim(), servers = {}; servers[name] = x;
      return api('mcp/add', { target: targetOf(document.querySelector('[data-pvt="' + i + '"]').value), servers: servers }).then(function () {
        delete preview.servers[Object.keys(preview.servers)[+i]];
        if (!Object.keys(preview.servers).length) { preview = null; $('mcpPaste').value = ''; presetSel = null; $('presetForm').innerHTML = ''; renderPresets(); }
        renderPreview(); toast(t('added', name), 'ok');
      }).catch(err);
    }
    if (el.hasAttribute('data-f')) {
      x = mcpAt(el);
      if (el.hasAttribute('data-fix')) return api('mcp/fix', { file: x.file.file, name: x.server ? x.server.name : undefined, fix: el.getAttribute('data-fix') }).then(function (r) { toast(r.message || t('done'), 'ok'); }).catch(err);
      if (el.hasAttribute('data-mtest')) return runTest({ file: x.file.file, name: x.server.name }, document.querySelector('[data-res="' + el.getAttribute('data-f') + '-' + el.getAttribute('data-s') + '"]'));
      if (el.hasAttribute('data-mtog')) return api('mcp/toggle', { file: x.file.file, name: x.server.name, disabled: !x.server.server.disabled }).catch(err);
      if (el.hasAttribute('data-medit')) return openMcpEdit(x.file, x.server);
      if (el.hasAttribute('data-mdel')) { if (confirm(t('confirmDel', x.server.name))) api('mcp/delete', { file: x.file.file, name: x.server.name }).then(function () { toast(t('removed'), 'ok'); }).catch(err); return; }
    }
    if (el.hasAttribute('data-k')) {
      x = S.skills[+el.getAttribute('data-k')];
      if (el.hasAttribute('data-fix')) return api('skills/fix', { dir: x.dir, fix: el.getAttribute('data-fix') }).then(function (r) { toast(r.message || t('done'), 'ok'); }).catch(err);
      if (el.hasAttribute('data-kcopy')) return copy(x.dir);
      if (el.hasAttribute('data-kdel')) { if (confirm(t('confirmDel', x.name))) api('skills/delete', { dir: x.dir }).then(function () { toast(t('removed'), 'ok'); }).catch(err); return; }
    }
    if (el.hasAttribute('data-a')) {
      x = S.agents[+el.getAttribute('data-a')];
      if (el.hasAttribute('data-fix')) return api('agents/fix', { file: x.file, fix: el.getAttribute('data-fix') }).then(function (r) { toast(r.message || t('done'), 'ok'); }).catch(err);
      if (el.hasAttribute('data-aedit')) return openAgentEdit(x);
      if (el.hasAttribute('data-acopy')) return copy(x.file);
      if (el.hasAttribute('data-adel')) { if (confirm(t('confirmDel', x.name))) api('agents/delete', { file: x.file }).then(function () { toast(t('removed'), 'ok'); }).catch(err); return; }
    }
  });

  applyLang();
  setTab(/^#(mcp|skills|agents)$/.test(location.hash) ? location.hash.slice(1) : 'mcp');
  load();
})();
`;
