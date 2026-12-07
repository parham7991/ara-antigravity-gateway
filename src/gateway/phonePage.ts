/**
 * Dashboard page: phone control (Telegram), chat memory and token usage
 * (/dashboard/phone). Same look as the main dashboard; plain ES5 client,
 * English + Persian.
 */

import { CSS, ICON, LOGO_SVG, FAVICON } from './dashboardPage';

const EXTRA_CSS = `
.nav{display:inline-flex;gap:4px;border:1px solid var(--line2);border-radius:99px;padding:3px;height:36px;align-items:center}
.nav a{padding:5px 12px;border-radius:99px;color:var(--dim);font-size:12.5px;font-weight:650;white-space:nowrap}
.nav a.on{background:var(--teal-dim);color:var(--teal)}
.grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;align-items:start}
.frow{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.st{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 2px}
.st .pill.ok{color:var(--teal);border-color:rgba(45,212,191,.3)}
.st .pill.bad{color:var(--bad);border-color:rgba(248,113,113,.3)}
.st .pill.warn{color:var(--warn);border-color:rgba(251,191,36,.3)}
.steps{margin:6px 0 0;padding-inline-start:20px;color:var(--dim);font-size:12.5px;line-height:1.9}
.steps code,.mono{font-family:var(--mono);font-size:12px;direction:ltr;unicode-bidi:embed}
.tbl{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:8px}
.tbl th{color:var(--faint);font-weight:600;text-align:start;padding:6px 8px;border-bottom:1px solid var(--line2);white-space:nowrap}
.tbl td{padding:7px 8px;border-bottom:1px solid var(--line);color:var(--text);vertical-align:top}
.tbl td.n{font-family:var(--mono);text-align:end;white-space:nowrap;direction:ltr}
.tbl td.t{max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext}
.tbl a{color:var(--teal)}
.big{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:10px}
.big div{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--panel)}
.big b{display:block;font:700 18px var(--mono);color:var(--ink);direction:ltr;text-align:start}
.big small{color:var(--faint);font-size:11.5px}
.away{display:flex;align-items:center;gap:14px;border:1px solid var(--line2);border-radius:14px;padding:12px 14px;margin-top:12px;background:var(--panel)}
.away.on{border-color:var(--teal);background:var(--teal-dim)}
.away .tx{flex:1}
.away b{color:var(--ink)}
.muted{color:var(--faint);font-size:12.5px}
@media (max-width:900px){.grid2{grid-template-columns:1fr}.big{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.frow{grid-template-columns:1fr}.nav a{padding:5px 8px}}
`;

const icon = (n: string): string => `<svg class="i" viewBox="0 0 24 24">${ICON[n]}</svg>`;

export function renderPhonePage(version: string): string {
  const boot = JSON.stringify({ version, icons: ICON }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>ARA Gateway · Phone, memory, tokens</title>
<link rel="icon" href="${FAVICON}">
<style>${CSS}${EXTRA_CSS}</style>
</head>
<body>
<div class="bg" aria-hidden="true"></div>
<header class="top">
  <div class="top-in top-in--secondary">
    <div class="brand"><span class="brand__mark">${LOGO_SVG}</span><div><b dir="ltr"><span class="brand__product">Antigravity </span>Gateway</b><small>by ARA TM · v${version}</small></div></div>
    <div class="grow"></div>
    <nav class="nav"><a href="/dashboard" data-i18n="navModels">Models</a><a href="/dashboard/customize" data-i18n="navCustom">MCP · Skills · Agents</a><a href="/dashboard/phone" class="on" data-i18n="navPhone">Phone · Memory · Tokens</a></nav>
    <div class="seg" role="group" aria-label="Language"><button data-lang="en">EN</button><button data-lang="fa">فا</button></div>
  </div>
</header>

<main class="wrap">
  <section class="hero"><div>
    <h1 data-i18n-html="heroTitle">Your agent, <span>from your phone</span></h1>
    <p data-i18n="heroSub">Get a Telegram message when a chat finishes, answer it to give the next task, keep a copy of every chat, and see where your tokens go.</p>
  </div></section>

  <div class="grid2">
    <section class="panel" id="tgPanel">
      <div class="ph">${icon('bolt')}<h2 data-i18n="tgTitle">Telegram</h2></div>
      <ol class="steps">
        <li data-i18n="s1">In Telegram open @BotFather, send /newbot and copy the token. Use a new bot just for ARA.</li>
        <li data-i18n="s2">Paste the token below and press Save.</li>
        <li data-i18n="s3">Press "Connect my Telegram", then send /start to your bot.</li>
        <li data-i18n="s4">Press "Install in Antigravity" and start a new chat there.</li>
      </ol>
      <label class="l" data-i18n="token">Bot token</label>
      <input id="tok" dir="ltr" autocomplete="off" placeholder="123456789:AA...">
      <div class="frow">
        <div><label class="l" data-i18n="chatId">Your chat id</label><input id="cid" dir="ltr" placeholder="123456789"></div>
        <div><label class="l" data-i18n="wait">Wait for my answer (minutes)</label><input id="wait" type="number" min="1" max="240" dir="ltr"></div>
      </div>
      <div class="frow">
        <div><label class="l" data-i18n="proxy">Proxy (if Telegram is blocked)</label><input id="proxy" dir="ltr" placeholder="socks5://127.0.0.1:10808"></div>
        <div><label class="l" data-i18n="apiBase">Bot API address</label><input id="api" dir="ltr" placeholder="https://api.telegram.org"></div>
      </div>
      <div class="row">
        <button class="btn primary" id="save">${icon('check')}<span data-i18n="save">Save</span></button>
        <button class="btn" id="pair">${icon('link')}<span data-i18n="pair">Connect my Telegram</span></button>
        <button class="btn ghost" id="test">${icon('pulse')}<span data-i18n="test">Send a test</span></button>
      </div>
      <div class="st" id="tgState"></div>
      <div class="away" id="awayBox">
        <div class="tx"><b data-i18n="away">Away mode</b><p class="muted" data-i18n="awaySub">ON: a finished chat waits for your reply in Telegram, and your reply becomes its next task. OFF: you only get a message. In Telegram: /away and /back.</p></div>
        <label class="switch"><input type="checkbox" id="awayT"><span class="track"></span><span class="knob"></span></label>
      </div>
      <div class="opt"><div class="ot"><label class="check"><input type="checkbox" id="notifyT"><span data-i18n="notify">Message me when a chat finishes or stops with an error</span></label></div></div>
      <div class="opt"><div class="ot"><label class="check"><input type="checkbox" id="approveT"><span data-i18n="approve">In away mode, terminal commands need my OK (Allow / Deny buttons)</span></label>
        <p data-i18n="approveSub">Without an answer in time the command is not run.</p></div></div>
    </section>

    <section class="panel" id="hookPanel">
      <div class="ph">${icon('link')}<h2 data-i18n="hkTitle">Antigravity connection</h2></div>
      <p class="psub" data-i18n="hkSub">Adds one small entry, "ara-tm", to Antigravity's hooks file. Your other hooks stay as they are. If the gateway is off, the agent is never blocked.</p>
      <div class="st" id="hkState"></div>
      <div class="row">
        <button class="btn primary" id="inst">${icon('plus')}<span data-i18n="install">Install in Antigravity</span></button>
        <button class="btn ghost" id="uninst">${icon('trash')}<span data-i18n="remove">Remove</span></button>
      </div>
      <p class="muted mono" id="hkFile"></p>

      <div class="ph" style="margin-top:22px">${icon('cube')}<h2 data-i18n="memTitle">Chat memory</h2></div>
      <div class="opt"><div class="ot"><label class="check"><input type="checkbox" id="backupT"><span data-i18n="backup">Keep a copy of every chat with a short summary</span></label>
        <p data-i18n="backupSub">Saved when a chat finishes: the full log, a readable chat file and a summary.</p></div></div>
      <div class="opt"><div class="ot"><label class="check"><input type="checkbox" id="startT"><span data-i18n="start">Tell new chats what the last chats in the same project did</span></label>
        <p data-i18n="startSub">A short note (asks, changed files, last answer) from the two latest chats of that folder, so a new chat does not start from zero.</p></div></div>
      <p class="muted mono" id="chDir"></p>
      <div id="chats"></div>
    </section>
  </div>

  <section class="panel" id="usagePanel" style="margin-top:18px">
    <div class="ph">${icon('pulse')}<h2 data-i18n="useTitle">Token usage</h2><span class="tag" data-i18n="live">live</span>
      <div class="grow"></div><button class="btn sm ghost" id="reset">${icon('refresh')}<span data-i18n="reset">Reset</span></button></div>
    <p class="psub" data-i18n="useSub">Counted by the gateway for every answer. Rows marked ~ are estimates (the provider sent no numbers). "Saved" is what slim history cut from long chats.</p>
    <div class="big" id="useBig"></div>
    <div class="grid2" style="margin-top:6px">
      <div><h3 class="muted" data-i18n="byModel" style="margin-top:12px">By model</h3><div id="useModels"></div></div>
      <div><h3 class="muted" data-i18n="byDay" style="margin-top:12px">By day</h3><div id="useDays"></div></div>
    </div>
    <h3 class="muted" data-i18n="byChat" style="margin-top:16px">By chat</h3>
    <div id="useChats"></div>
  </section>
</main>
<div id="toast" role="status"></div>
<script>window.__ARA__=${boot};</script>
<script>${CLIENT_JS}</script>
</body>
</html>`;
}

const CLIENT_JS = String.raw`
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var S = null;
  var T = {
    en: {
      navModels: 'Models', navCustom: 'MCP · Skills · Agents', navPhone: 'Phone · Memory · Tokens',
      heroTitle: 'Your agent, <span>from your phone</span>',
      heroSub: 'Get a Telegram message when a chat finishes, answer it to give the next task, keep a copy of every chat, and see where your tokens go.',
      tgTitle: 'Telegram',
      s1: 'In Telegram open @BotFather, send /newbot and copy the token. Use a new bot just for ARA.',
      s2: 'Paste the token below and press Save.',
      s3: 'Press "Connect my Telegram", then send /start to your bot.',
      s4: 'Press "Install in Antigravity" and start a new chat there.',
      token: 'Bot token', chatId: 'Your chat id', wait: 'Wait for my answer (minutes)',
      proxy: 'Proxy (if Telegram is blocked)', apiBase: 'Bot API address',
      save: 'Save', pair: 'Connect my Telegram', test: 'Send a test',
      away: 'Away mode', awaySub: 'ON: a finished chat waits for your reply in Telegram, and your reply becomes its next task. OFF: you only get a message. In Telegram: /away and /back.',
      notify: 'Message me when a chat finishes or stops with an error',
      approve: 'In away mode, terminal commands need my OK (Allow / Deny buttons)',
      approveSub: 'Without an answer in time the command is not run.',
      hkTitle: 'Antigravity connection',
      hkSub: 'Adds one small entry, "ara-tm", to Antigravity\'s hooks file. Your other hooks stay as they are. If the gateway is off, the agent is never blocked.',
      install: 'Install in Antigravity', remove: 'Remove',
      memTitle: 'Chat memory', backup: 'Keep a copy of every chat with a short summary',
      backupSub: 'Saved when a chat finishes: the full log, a readable chat file and a summary.',
      start: 'Tell new chats what the last chats in the same project did',
      startSub: 'A short note (asks, changed files, last answer) from the two latest chats of that folder, so a new chat does not start from zero.',
      useTitle: 'Token usage', live: 'live', reset: 'Reset',
      useSub: 'Counted by the gateway for every answer. Rows marked ~ are estimates (the provider sent no numbers). "Saved" is what slim history cut from long chats.',
      byModel: 'By model', byDay: 'By day', byChat: 'By chat',
      today: 'Today', total: 'All time', saved: 'Saved', reqs: 'Requests',
      model: 'Model', inT: 'In', outT: 'Out', chat: 'Chat', day: 'Day', when: 'Last',
      noChats: 'No saved chats yet. They appear after a chat finishes (install in Antigravity first).',
      noUse: 'Nothing counted yet.',
      stPolling: 'Listening', stOff: 'Not listening', stPaired: 'Chat connected', stNoChat: 'Chat not connected', stPairing: 'Waiting for /start…',
      hkOn: 'Installed', hkOff: 'Not installed', hkOld: 'Needs update', hkNew: 'Start a new chat in Antigravity to use it.',
      saved_ok: 'Saved', sent: 'Test message sent', sentNo: 'Bot works. Now press "Connect my Telegram" and send /start.',
      pairing: 'Now send /start to your bot in Telegram (within 5 minutes).',
      installed: 'Installed. Start a new chat in Antigravity.', removed: 'Removed', resetOk: 'Usage reset',
      confirmReset: 'Clear all token counts?', waiting: 'waiting', files: 'Files',
      awayOn: 'Away mode ON', awayOff: 'Away mode OFF'
    },
    fa: {
      navModels: 'مدل‌ها', navCustom: 'MCP · مهارت · ایجنت', navPhone: 'گوشی · حافظه · توکن',
      heroTitle: 'ایجنت تو، <span>از روی گوشی</span>',
      heroSub: 'وقتی چت تمام شد در تلگرام پیام بگیر، با جواب دادن کار بعدی را بده، از همه چت‌ها نسخه داشته باش و ببین توکن‌ها کجا خرج می‌شوند.',
      tgTitle: 'تلگرام',
      s1: 'در تلگرام @BotFather را باز کن، /newbot بفرست و توکن را کپی کن. یک ربات جدید فقط برای ARA بساز.',
      s2: 'توکن را پایین بچسبان و ذخیره را بزن.',
      s3: '«وصل کردن تلگرام من» را بزن، بعد به ربات خودت /start بفرست.',
      s4: '«نصب در Antigravity» را بزن و آنجا یک چت جدید باز کن.',
      token: 'توکن ربات', chatId: 'شناسه چت تو', wait: 'چند دقیقه منتظر جوابم بماند',
      proxy: 'پروکسی (اگر تلگرام فیلتر است)', apiBase: 'آدرس Bot API',
      save: 'ذخیره', pair: 'وصل کردن تلگرام من', test: 'پیام آزمایشی',
      away: 'حالت دور از سیستم', awaySub: 'روشن: چتِ تمام‌شده در تلگرام منتظر جواب تو می‌ماند و جوابت کار بعدی‌اش می‌شود. خاموش: فقط پیام می‌گیری. در تلگرام: /away و /back',
      notify: 'وقتی چت تمام شد یا با خطا ایستاد پیام بده',
      approve: 'در حالت دور، دستورهای ترمینال تأیید من را بخواهند (دکمه اجازه / رد)',
      approveSub: 'اگر به‌موقع جواب ندهی، دستور اجرا نمی‌شود.',
      hkTitle: 'اتصال به Antigravity',
      hkSub: 'فقط یک بخش کوچک به اسم ara-tm به فایل hooks آنتی‌گرویتی اضافه می‌شود. بقیه hookهای تو دست نمی‌خورند. اگر گیت‌وی خاموش باشد، ایجنت هیچ‌وقت گیر نمی‌کند.',
      install: 'نصب در Antigravity', remove: 'حذف',
      memTitle: 'حافظه چت‌ها', backup: 'از هر چت یک نسخه با خلاصه کوتاه نگه دار',
      backupSub: 'وقتی چت تمام شد ذخیره می‌شود: لاگ کامل، فایل خوانا و خلاصه.',
      start: 'به چت‌های جدید بگو چت‌های قبلی همین پروژه چه کردند',
      startSub: 'یک یادداشت کوتاه (درخواست‌ها، فایل‌های عوض‌شده، آخرین جواب) از دو چت آخر همان پوشه، تا چت جدید از صفر شروع نکند.',
      useTitle: 'مصرف توکن', live: 'زنده', reset: 'صفر کردن',
      useSub: 'گیت‌وی برای هر جواب می‌شمارد. ردیف‌های ~ تخمینی‌اند (سرویس عدد نفرستاده). «صرفه‌جویی» مقداری است که کوتاه‌سازی تاریخچه از چت‌های طولانی کم کرده.',
      byModel: 'بر اساس مدل', byDay: 'بر اساس روز', byChat: 'بر اساس چت',
      today: 'امروز', total: 'کل', saved: 'صرفه‌جویی', reqs: 'درخواست',
      model: 'مدل', inT: 'ورودی', outT: 'خروجی', chat: 'چت', day: 'روز', when: 'آخرین',
      noChats: 'هنوز چتی ذخیره نشده. بعد از تمام شدن یک چت اینجا می‌آید (اول نصب در Antigravity).',
      noUse: 'هنوز چیزی شمرده نشده.',
      stPolling: 'در حال گوش دادن', stOff: 'گوش نمی‌دهد', stPaired: 'چت وصل است', stNoChat: 'چت وصل نیست', stPairing: 'منتظر /start…',
      hkOn: 'نصب است', hkOff: 'نصب نیست', hkOld: 'نیاز به به‌روزرسانی', hkNew: 'برای استفاده یک چت جدید در Antigravity باز کن.',
      saved_ok: 'ذخیره شد', sent: 'پیام آزمایشی رفت', sentNo: 'ربات کار می‌کند. حالا «وصل کردن تلگرام من» را بزن و /start بفرست.',
      pairing: 'حالا در تلگرام به ربات خودت /start بفرست (تا ۵ دقیقه).',
      installed: 'نصب شد. در Antigravity یک چت جدید باز کن.', removed: 'حذف شد', resetOk: 'مصرف صفر شد',
      confirmReset: 'همه شمارش توکن‌ها پاک شود؟', waiting: 'منتظر', files: 'فایل‌ها',
      awayOn: 'حالت دور روشن شد', awayOff: 'حالت دور خاموش شد'
    }
  };
  var lang = 'en';
  try { lang = localStorage.getItem('ara.lang') || ((navigator.language || '').indexOf('fa') === 0 ? 'fa' : 'en'); } catch (e) {}
  function t(k) { return (T[lang] && T[lang][k]) || T.en[k] || k; }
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
      applyLang(); render(); loadUsage();
    });
  });
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  var toastEl = $('toast'), toastTimer = null;
  function toast(msg, cls) {
    toastEl.textContent = msg; toastEl.className = 'show ' + (cls || '');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.className = ''; }, 3800);
  }
  function err(e) { toast(e.message || String(e), 'bad'); }
  function post(route, body) {
    return fetch('/api/phone/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-ARA-Control': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function fmt(n) { n = n || 0; return n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n); }
  function when(ts) { if (!ts) return ''; var d = new Date(ts); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  function pill(cls, text) { return '<span class="pill ' + cls + '">' + esc(text) + '</span>'; }

  var filled = false;
  function render() {
    if (!S) return;
    var s = S.settings, st = S.status, hk = S.hooks;
    if (!filled) {
      $('tok').value = s.token || ''; $('cid').value = s.chatId || ''; $('wait').value = s.waitMinutes;
      $('proxy').value = s.proxy || ''; $('api').value = s.apiBase || '';
      filled = true;
    }
    $('awayT').checked = !!s.away; $('awayBox').className = 'away' + (s.away ? ' on' : '');
    $('notifyT').checked = !!s.notifyDone; $('approveT').checked = !!s.approveCommands;
    $('backupT').checked = !!s.backup; $('startT').checked = !!s.startSummary;
    var tg = [];
    if (s.hasToken) tg.push(st.polling ? pill('ok', t('stPolling') + (st.botName ? ' · ' + st.botName : '')) : pill('warn', t('stOff')));
    if (st.pairing) tg.push(pill('warn', t('stPairing')));
    else tg.push(s.chatId ? pill('ok', t('stPaired')) : pill('warn', t('stNoChat')));
    if (st.waiting && st.waiting.length) tg.push(pill('warn', st.waiting.length + ' ' + t('waiting')));
    if (st.lastError) tg.push(pill('bad', st.lastError));
    $('tgState').innerHTML = tg.join('');
    var h = [];
    h.push(hk.installed ? (hk.upToDate ? pill('ok', t('hkOn')) : pill('warn', t('hkOld'))) : pill('', t('hkOff')));
    if (hk.error) h.push(pill('bad', hk.error));
    $('hkState').innerHTML = h.join('');
    $('hkFile').textContent = S.hooksFile;
    $('chDir').textContent = S.chatsDir;
    var c = S.chats || [];
    $('chats').innerHTML = !c.length ? '<p class="muted">' + esc(t('noChats')) + '</p>' :
      '<table class="tbl"><tr><th>' + esc(t('chat')) + '</th><th>' + esc(t('when')) + '</th><th>' + esc(t('files')) + '</th></tr>' +
      c.slice(0, 15).map(function (m) {
        var base = '/api/phone/chats/' + encodeURIComponent(m.id) + '/';
        return '<tr><td class="t" title="' + esc(m.title) + '">' + esc(m.title) + '</td><td class="n">' + esc(when(m.updated)) + '</td>' +
          '<td class="n"><a href="' + base + 'summary.md">summary</a> · <a href="' + base + 'chat.md">chat</a> · <a href="' + base + 'transcript.jsonl">log</a></td></tr>';
      }).join('') + '</table>';
  }
  function load() { fetch('/api/phone/state').then(function (r) { return r.json(); }).then(function (j) { S = j; render(); }).catch(function () {}); }
  function setState(j) { S = j.state || j; render(); }
  function saveSome(body, msg) { return post('settings', body).then(function (j) { setState(j); if (msg) toast(msg, 'ok'); }).catch(err); }

  $('save').addEventListener('click', function () {
    filled = false;
    saveSome({ token: $('tok').value, chatId: $('cid').value, waitMinutes: Number($('wait').value), proxy: $('proxy').value, apiBase: $('api').value }, t('saved_ok'));
  });
  $('pair').addEventListener('click', function () { post('pair').then(function (j) { setState(j); toast(t('pairing'), 'ok'); }).catch(err); });
  $('test').addEventListener('click', function () { post('test').then(function (j) { setState(j); toast(j.sent ? t('sent') : t('sentNo'), 'ok'); }).catch(err); });
  $('awayT').addEventListener('change', function () { saveSome({ away: $('awayT').checked }, $('awayT').checked ? t('awayOn') : t('awayOff')); });
  $('notifyT').addEventListener('change', function () { saveSome({ notifyDone: $('notifyT').checked }); });
  $('approveT').addEventListener('change', function () { saveSome({ approveCommands: $('approveT').checked }); });
  $('backupT').addEventListener('change', function () { saveSome({ backup: $('backupT').checked }); });
  $('startT').addEventListener('change', function () { saveSome({ startSummary: $('startT').checked }); });
  $('inst').addEventListener('click', function () { post('install').then(function (j) { setState(j); toast(t('installed'), 'ok'); }).catch(err); });
  $('uninst').addEventListener('click', function () { post('uninstall').then(function (j) { setState(j); toast(t('removed'), 'ok'); }).catch(err); });

  function table(head, rows) { return '<table class="tbl"><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr>' + rows.join('') + '</table>'; }
  function renderUsage(u) {
    var est = function (r) { return r.estimated ? '~' : ''; };
    $('useBig').innerHTML =
      '<div><small>' + esc(t('today')) + '</small><b>' + fmt(u.today.input + u.today.output) + '</b><small>' + fmt(u.today.input) + ' / ' + fmt(u.today.output) + '</small></div>' +
      '<div><small>' + esc(t('total')) + '</small><b>' + fmt(u.total.input + u.total.output) + '</b><small>' + fmt(u.total.input) + ' / ' + fmt(u.total.output) + '</small></div>' +
      '<div><small>' + esc(t('saved')) + '</small><b>' + fmt(u.total.saved) + '</b><small>' + esc(t('today')) + ': ' + fmt(u.today.saved) + '</small></div>' +
      '<div><small>' + esc(t('reqs')) + '</small><b>' + fmt(u.total.requests) + '</b><small>' + esc(t('today')) + ': ' + fmt(u.today.requests) + '</small></div>';
    $('useModels').innerHTML = !u.models.length ? '<p class="muted">' + esc(t('noUse')) + '</p>' : table([t('model'), t('inT'), t('outT'), t('saved'), t('reqs')], u.models.map(function (r) {
      return '<tr><td class="t">' + esc(r.model) + '</td><td class="n">' + est(r) + fmt(r.input) + '</td><td class="n">' + est(r) + fmt(r.output) + '</td><td class="n">' + fmt(r.saved) + '</td><td class="n">' + r.requests + '</td></tr>';
    }));
    $('useDays').innerHTML = !u.days.length ? '<p class="muted">' + esc(t('noUse')) + '</p>' : table([t('day'), t('inT'), t('outT'), t('saved')], u.days.map(function (r) {
      return '<tr><td class="n">' + esc(r.day) + '</td><td class="n">' + fmt(r.input) + '</td><td class="n">' + fmt(r.output) + '</td><td class="n">' + fmt(r.saved) + '</td></tr>';
    }));
    $('useChats').innerHTML = !u.chats.length ? '<p class="muted">' + esc(t('noUse')) + '</p>' : table([t('chat'), t('model'), t('inT'), t('outT'), t('saved'), t('reqs'), t('when')], u.chats.map(function (r) {
      return '<tr><td class="t" title="' + esc(r.title) + '">' + esc(r.title || r.id) + '</td><td class="t">' + esc(r.model) + '</td><td class="n">' + est(r) + fmt(r.input) + '</td><td class="n">' + est(r) + fmt(r.output) + '</td><td class="n">' + fmt(r.saved) + '</td><td class="n">' + r.requests + '</td><td class="n">' + esc(when(r.last)) + '</td></tr>';
    }));
  }
  function loadUsage() { fetch('/api/usage').then(function (r) { return r.json(); }).then(renderUsage).catch(function () {}); }
  $('reset').addEventListener('click', function () {
    if (!confirm(t('confirmReset'))) return;
    fetch('/api/usage/reset', { method: 'POST', headers: { 'X-ARA-Control': '1' } }).then(function () { toast(t('resetOk'), 'ok'); loadUsage(); });
  });

  applyLang();
  load(); loadUsage();
  setInterval(load, 5000);
  setInterval(loadUsage, 5000);
})();
`;
