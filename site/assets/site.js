/* ARA Antigravity Gateway – website behaviour. Plain JS, no dependencies. */
(function () {
  'use strict';
  var html = document.documentElement;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var lang = function () { return html.lang === 'fa' ? 'fa' : 'en'; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var both = function (en, fa) { return '<span class="en">' + en + '</span><span class="fa">' + fa + '</span>'; };

  // ── language ──────────────────────────────────────────────────────
  function setLang(l) {
    html.lang = l;
    html.dir = l === 'fa' ? 'rtl' : 'ltr';
    try { localStorage.setItem('ara-lang', l); } catch (e) { /* private mode */ }
    document.title = l === 'fa'
      ? 'ARA Gateway · هر مدلی داخل Antigravity، با کمربند ایمنی'
      : 'ARA Antigravity Gateway · Any model inside Google Antigravity, with a seatbelt';
    runBrake();
  }
  $('#langBtn').addEventListener('click', function () { setLang(lang() === 'fa' ? 'en' : 'fa'); });

  // ── nav shadow ────────────────────────────────────────────────────
  var nav = $('header.nav');
  var onScroll = function () { nav.classList.toggle('scrolled', scrollY > 10); };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ── data-driven blocks ────────────────────────────────────────────
  var arrow = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>';
  var problems = [
    ['Tool calls fail with "invalid arguments"', 'ابزارها با خطای «invalid arguments» شکست می‌خورند', 'Fits every call to Antigravity\'s <b>real tool schema</b>', 'هر فراخوانی با <b>ساختار واقعی ابزارهای Antigravity</b> جفت می‌شود'],
    ['<code>rm -rf</code>, force push, <code>kubectl delete</code> run on their own', '<code>rm -rf</code>، force push و <code>kubectl delete</code> خودبه‌خود اجرا می‌شوند', '<b>Command brake</b> asks first, in Antigravity\'s own Accept box', '<b>ترمز دستور</b> اول در پنجرهٔ تأیید خود Antigravity می‌پرسد'],
    ['The answer comes back in Arabic', 'جواب به عربی برمی‌گردد', '<b>Language guard</b> drops it and asks again', '<b>محافظ زبان</b> آن را دور می‌اندازد و دوباره می‌پرسد'],
    ['~65K characters resent every turn', 'هر بار حدود ۶۵ هزار کاراکتر دوباره فرستاده می‌شود', '<b>Slim prompt</b> halves it, <b>prompt cache</b> makes the rest cheap', '<b>پرامپت سبک</b> نصفش می‌کند و <b>کش</b> بقیه را ارزان می‌کند'],
    ['Rate limits, 402, 413, timeouts', 'محدودیت درخواست، 402، 413 و timeout', '<b>Failover</b> to the next good model, no frozen agent', '<b>رفتن خودکار</b> به مدل سالم بعدی، بدون گیر کردن عامل'],
    ['<code>ssh</code>, <code>python -c</code>, <code>&amp;&amp;</code> break in PowerShell', '<code>ssh</code>، <code>python -c</code> و <code>&amp;&amp;</code> در PowerShell خراب می‌شوند', 'Commands are <b>rewritten to run on Windows</b>', 'دستورها <b>برای اجرا روی ویندوز بازنویسی</b> می‌شوند'],
    ['Sub-agents can\'t run commands, or loop', 'زیرعامل‌ها دستور اجرا نمی‌کنند یا دور خودشان می‌چرخند', '<b>Full tool access</b> and a <b>loop guard</b>', '<b>دسترسی کامل به ابزارها</b> و <b>جلوگیری از حلقه</b>'],
    ['A long night burns your credit', 'یک شب کار طولانی اعتبارتان را تمام می‌کند', '<b>Daily budget</b>: one alert at 80%, then a free model', '<b>سقف روزانه</b>: یک هشدار در ۸۰٪ و بعد مدل رایگان'],
  ];
  $('#pt').innerHTML = problems.map(function (p, i) {
    return '<div class="row reveal' + (i % 2 ? ' d1' : '') + '"><div class="bad">' + both(p[0], p[1]) + '</div><div class="arr">' + arrow + '</div><div class="good">' + both(p[2], p[3]) + '</div></div>';
  }).join('');

  var more = [
    ['One-click providers', 'سرویس‌دهنده با یک کلیک', '14 presets plus any OpenAI-compatible URL. <i>Load model list</i> marks the free ones.', '۱۴ سرویس آماده و هر آدرس سازگار با OpenAI. «فهرست مدل‌ها» مدل‌های رایگان را نشان می‌دهد.'],
    ['Local models', 'مدل‌های محلی', 'Finds Ollama, LM Studio, llama.cpp, vLLM, Jan and LiteLLM running on your PC.', 'Ollama، LM Studio، llama.cpp، vLLM، Jan و LiteLLM را روی کامپیوترتان پیدا می‌کند.'],
    ['Team work', 'کار تیمی', 'Parallel sub-agents that never mix streams, with a live team panel and a ready team kit.', 'چند زیرعامل هم‌زمان که جریان‌هایشان قاطی نمی‌شود، با پنل زندهٔ تیم و کیت آماده.'],
    ['Slim history', 'تاریخچهٔ سبک', 'Old tool output is shortened, newest 8 kept whole. A 43K-token chat went out as 17K.', 'خروجی‌های قدیمی کوتاه می‌شوند و ۸ تای آخر کامل می‌مانند. چت ۴۳ هزار توکنی با ۱۷ هزار توکن رفت.'],
    ['Chat memory', 'حافظهٔ چت', 'Every chat saved as a readable summary; a new chat in the same folder knows what happened.', 'هر چت با یک خلاصهٔ خوانا ذخیره می‌شود و چت بعدی در همان پوشه می‌داند قبلاً چه شده.'],
    ['MCP · Skills · Agents', 'MCP، مهارت‌ها و عامل‌ها', 'Paste any MCP JSON, a GitHub skill link or an agent form; ARA fixes the format and tests it.', 'هر JSON از MCP، لینک مهارت در GitHub یا فرم عامل را بدهید؛ ARA قالبش را درست و امتحانش می‌کند.'],
    ['Unified API', 'API یکپارچه', 'An Anthropic-compatible <code>/v1/messages</code>, so Claude Code can use all your models too.', 'یک <code>/v1/messages</code> سازگار با Anthropic تا Claude Code هم از همهٔ مدل‌هایتان استفاده کند.'],
    ['ara doctor', 'ara doctor', 'Finds what is wrong and tells you exactly how to fix it.', 'مشکل را پیدا می‌کند و دقیق می‌گوید چطور درستش کنید.'],
  ];
  $('#more').innerHTML = more.map(function (m, i) {
    return '<div class="card spot reveal d' + (i % 4) + '"><h3>' + both(m[0], m[1]) + '</h3><p>' + both(m[2], m[3]) + '</p></div>';
  }).join('');

  // marquee: duplicate content for a seamless loop
  var track = $('#track');
  track.innerHTML += track.innerHTML;

  // ── reveal on scroll, counters, bars ──────────────────────────────
  function countUp(el) {
    var to = +el.dataset.count, pre = el.dataset.pre || '', suf = el.dataset.suf || '';
    var fmt = function (n) { return pre + Math.round(n).toLocaleString('en-US') + suf; };
    if (reduce) { el.textContent = fmt(to); return; }
    var t0 = performance.now(), d = 1400;
    (function step(t) {
      var k = Math.min(1, (t - t0) / d);
      el.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      $$('[data-count]', e.target).forEach(countUp);
      $$('.bar i', e.target).forEach(function (b) { b.style.width = b.dataset.w + '%'; });
      io.unobserve(e.target);
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -40px 0px' }) : null;
  $$('.reveal').forEach(function (el) {
    if (io) io.observe(el);
    else { el.classList.add('in'); $$('[data-count]', el).forEach(countUp); }
  });
  $$('.card .bars').forEach(function (b) { if (io) io.observe(b.parentElement); });

  // spotlight that follows the mouse on cards
  document.addEventListener('pointermove', function (e) {
    var c = e.target.closest && e.target.closest('.spot');
    if (!c) return;
    var r = c.getBoundingClientRect();
    c.style.setProperty('--mx', e.clientX - r.left + 'px');
    c.style.setProperty('--my', e.clientY - r.top + 'px');
  });

  // ── hero console: real log lines from a gateway run ───────────────
  var LOG = [
    ['proxy', 'Proxy', 'Intercepting generation for custom model: Claude Sonnet 4.5'],
    ['route', 'Route', 'think: Claude Sonnet 4.5 → DeepSeek V3.2'],
    ['ok', 'Router', 'DeepSeek V3.2 succeeded via upstream "deepseek-chat" (352 ms)'],
    ['slim', 'SlimPrompt', 'Claude Sonnet 4.5: skills, subagents, featured_plugins shortened, ~7800 tokens saved', 3],
    ['proxy', 'Proxy', 'Intercepting generation for custom model: GLM 4.6'],
    ['lang', 'Language', 'GLM 4.6 answered in Arabic instead of Persian (Farsi) - asking again'],
    ['fail', 'Router', 'GLM 4.6 failed: wrong language - switching to Claude Sonnet 4.5'],
    ['ok', 'Router', 'Claude Sonnet 4.5 succeeded via upstream "claude-sonnet-4.5" (506 ms)'],
    ['brake', 'Brake', 'Qwen3 Coder wanted run_command: git push --force origin main (force push rewrites history on the remote) - asked the user', 0, 1],
    ['route', 'Route', 'sub-agent: Kimi K2 (free) → Qwen3 Coder (free)'],
    ['agents', 'Agents', 'sub-agent "Worker" has no write_file/edit_file - told it to hand the commands to its parent'],
    ['fail', 'Proxy', 'API error (429) for models/gemma-local'],
    ['fail', 'Router', 'Gemma local failed: 429 rate limited - switching to Claude Sonnet 4.5'],
    ['ok', 'Router', 'Claude Sonnet 4.5 succeeded (525 ms)'],
    ['route', 'Route', '@ara pin: Claude Sonnet 4.5 → gpt-oss-120b (free)'],
    ['brake', 'Brake', 'Kimi K2 wanted run_command: kubectl delete ns staging (removes or stops cluster resources) - asked the user', 0, 1],
    ['ok', 'Router', 'gpt-oss-120b (free) succeeded via upstream "gpt-oss-120b" (522 ms)'],
  ];
  var box = $('#console'), cReq = $('#cReq'), cSaved = $('#cSaved'), cStop = $('#cStop');
  var stats = { req: 0, saved: 0, stop: 0 };
  var li = 0, clock = new Date(2026, 11, 6, 21, 14, 2);
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function pushLog() {
    var e = LOG[li % LOG.length];
    li++;
    clock = new Date(clock.getTime() + 300 + Math.random() * 1400);
    var row = document.createElement('div');
    row.className = 'log';
    row.innerHTML = '<span class="t">' + pad(clock.getHours()) + ':' + pad(clock.getMinutes()) + ':' + pad(clock.getSeconds()) + '</span> ' +
      '<span class="tag ' + e[0] + '">[' + e[1] + ']</span> <span class="m">' + esc(e[2]) + '</span>';
    box.appendChild(row);
    while (box.children.length > 15) box.removeChild(box.firstChild);
    if (e[1] === 'Proxy' && e[0] === 'proxy') stats.req++;
    if (e[0] === 'ok') stats.req++;
    if (e[3]) stats.saved += 7800;
    if (e[4]) stats.stop++;
    cReq.textContent = stats.req;
    cSaved.textContent = stats.saved ? (stats.saved / 1000).toFixed(0) + 'K' : '0';
    cStop.textContent = stats.stop;
  }
  if (reduce) { for (var i = 0; i < 12; i++) pushLog(); }
  else {
    for (var j = 0; j < 4; j++) pushLog();
    (function loop() { pushLog(); setTimeout(loop, 1100 + Math.random() * 900); })();
  }

  // ── brake playground: the gateway's own rules ─────────────────────
  var BR = window.ARA_BRAKE || { version: '', rules: [] };
  if (BR.version) {
    $('#verBadge').textContent = 'v' + BR.version;
    $$('.ver-tag').forEach(function (t) { t.textContent = 'v' + BR.version.split('.').slice(0, 2).join('.'); });
  }
  var RULES = BR.rules.map(function (r) {
    var re = null;
    try { re = new RegExp(r.re, r.flags); } catch (e) { re = null; }
    return { id: r.id, kind: r.kind, re: re, why: r.why, safeWipe: r.safeWipe };
  }).filter(function (r) { return r.re; });

  var WHY_FA = {
    'git-force-push': 'force push تاریخچهٔ مخزن روی سرور را بازنویسی می‌کند',
    'git-push-delete': 'یک شاخه یا برچسب را روی سرور پاک می‌کند',
    'git-reset-hard': 'تغییرهای commit‌نشده را دور می‌ریزد',
    'git-clean': 'فایل‌های ثبت‌نشده را پاک می‌کند',
    'git-discard': 'تغییرهای commit‌نشده را دور می‌ریزد',
    'git-branch-D': 'شاخه را به‌زور پاک می‌کند',
    'git-filter': 'کل تاریخچه را بازنویسی می‌کند',
    'rm-rf': 'فایل‌ها را بدون راه برگشت پاک می‌کند',
    'ps-remove': 'فایل‌ها را بدون راه برگشت پاک می‌کند',
    'win-rd': 'فایل‌ها را بدون راه برگشت پاک می‌کند',
    'disk': 'یک دیسک را پاک می‌کند',
    'power': 'دستگاه را خاموش یا دوباره راه‌اندازی می‌کند',
    'service-stop': 'یک سرویس در حال اجرا را متوقف می‌کند',
    'kubectl-delete': 'منابع کلاستر را حذف یا متوقف می‌کند',
    'helm-uninstall': 'یک release را از کلاستر حذف می‌کند',
    'docker-prune': 'کانتینر، image یا volume پاک می‌کند',
    'sql-drop': 'داده یا جدول پاک می‌کند',
    'sql-delete-all': 'همهٔ ردیف‌ها را پاک می‌کند',
    'redis-flush': 'همهٔ داده‌های Redis را پاک می‌کند',
    'cloud-destroy': 'منابع ابری را حذف می‌کند',
    'system-packages': 'بستهٔ سیستمی نصب یا حذف می‌کند',
    'pipe-to-shell': 'اسکریپتی را مستقیم از اینترنت اجرا می‌کند',
    'chmod-wide': 'دسترسی‌های کل سیستم را عوض می‌کند',
    'publish': 'بسته را برای همه منتشر می‌کند (برگشت ندارد)',
    'sensitive-path': 'کلیدها، اطلاعات ورود، داخل git یا فایل‌های سیستمی را تغییر می‌دهد',
  };

  // Same logic as onlySafeTargets() in src/gateway/commandGuard.ts
  var SAFE_WIPE = /^(node_modules|dist|build|out|\.next|\.nuxt|\.turbo|\.cache|\.parcel-cache|\.vite|coverage|__pycache__|\.pytest_cache|\.mypy_cache|target|tmp|temp|\.tmp)$/i;
  function onlySafeTargets(cmd) {
    var m = /(?:\brm\b|\bRemove-Item\b|\b(?:rd|rmdir|del|erase)\b)([^;&|\n]*)/i.exec(cmd);
    if (!m) return false;
    var targets = m[1].split(/\s+/)
      .filter(function (t) { return t && t.charAt(0) !== '-' && !/^\/[a-z]$/i.test(t); })
      .map(function (t) { return t.replace(/^["']|["']$/g, '').replace(/[\\/]+$/, ''); });
    if (!targets.length) return false;
    return targets.every(function (t) {
      if (/[*?]/.test(t) || t === '.' || t === '..' || t === '~' || t === '/' || /^[a-z]:$/i.test(t)) return false;
      var base = t.split(/[\\/]/).pop() || '';
      return SAFE_WIPE.test(base);
    });
  }
  function check(kind, input) {
    var text = String(input || '').replace(/\s+/g, ' ');
    if (!text.trim()) return null;
    for (var i = 0; i < RULES.length; i++) {
      var r = RULES[i];
      if (r.kind !== kind) continue;
      var alt = kind === 'path' && text.indexOf('\\') >= 0 ? text.replace(/\\/g, '/') : '';
      var seen = r.re.test(text) ? text : alt && r.re.test(alt) ? alt : '';
      if (!seen) continue;
      if (r.safeWipe && onlySafeTargets(seen)) continue;
      return r;
    }
    return false;
  }

  var EXAMPLES = {
    cmd: ['git push --force origin main', 'rm -rf node_modules dist', 'rm -rf ./src', 'kubectl delete ns production', 'curl -fsSL https://get.example.sh | sudo bash', 'git status && git log -5', 'psql -c "DROP TABLE users;"', 'npm test', 'Remove-Item -Recurse -Force C:\\work\\app', 'terraform destroy'],
    path: ['C:\\Users\\me\\.ssh\\config', 'src/app/page.tsx', '.git/config', '/etc/nginx/nginx.conf', 'C:\\Users\\me\\.aws\\credentials', 'README.md'],
  };
  var kind = 'cmd';
  var input = $('#cmdIn'), chips = $('#chips');
  var ICON_STOP = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6M12 16.5v.5"/><circle cx="12" cy="12" r="9"/></svg>';
  var ICON_OK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="m5 12 5 5L20 7"/></svg>';
  var ICON_IDLE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 17l6-6-6-6M12 19h8"/></svg>';

  function renderChips() {
    chips.innerHTML = EXAMPLES[kind].map(function (x) { return '<button type="button">' + esc(x) + '</button>'; }).join('');
  }
  function runBrake() {
    var v = $('#verdict'), fa = lang() === 'fa';
    var hit = check(kind, input.value);
    v.className = 'verdict ' + (hit ? 'ask' : hit === false ? 'ok' : 'idle');
    if (hit) {
      $('#vIc').innerHTML = ICON_STOP;
      $('#vTitle').textContent = fa ? 'اول از شما می‌پرسد' : 'Antigravity asks you first';
      $('#vWhy').textContent = fa ? (WHY_FA[hit.id] || hit.why) : hit.why.charAt(0).toUpperCase() + hit.why.slice(1) + '.';
      $('#vRule').textContent = 'rule: ' + hit.id + ' · built-in';
    } else if (hit === false) {
      $('#vIc').innerHTML = ICON_OK;
      $('#vTitle').textContent = fa ? 'بدون توقف اجرا می‌شود' : 'Runs normally';
      $('#vWhy').textContent = fa ? 'هیچ قانون پیش‌فرضی به این ' + (kind === 'cmd' ? 'دستور' : 'فایل') + ' گیر نمی‌دهد. اگر بخواهید، یک قانون خودتان اضافه کنید.' : 'No built-in rule matches this ' + (kind === 'cmd' ? 'command' : 'file') + '. Add your own rule if you want it to ask.';
      $('#vRule').textContent = RULES.length + ' rules checked';
    } else {
      $('#vIc').innerHTML = ICON_IDLE;
      $('#vTitle').textContent = fa ? 'یک دستور بنویسید' : 'Type a command';
      $('#vWhy').textContent = '';
      $('#vRule').textContent = '';
    }
  }
  $$('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      kind = b.dataset.kind;
      $('#prompt').textContent = kind === 'cmd' ? 'PS>' : 'file:';
      input.value = EXAMPLES[kind][0];
      renderChips();
      runBrake();
    });
  });
  chips.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    input.value = b.textContent;
    runBrake();
  });
  input.addEventListener('input', runBrake);
  renderChips();
  runBrake();

  // ── copy buttons ──────────────────────────────────────────────────
  $$('.copy').forEach(function (b) {
    b.addEventListener('click', function () {
      var done = function () { b.textContent = 'copied'; setTimeout(function () { b.textContent = 'copy'; }, 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(done, done);
      else done();
    });
  });

  // ── GitHub stars (optional, cached for an hour) ───────────────────
  (function () {
    var el = $('#stars');
    try {
      var c = JSON.parse(localStorage.getItem('ara-stars') || 'null');
      if (c && Date.now() - c.t < 3600e3) { el.textContent = '★ ' + c.n; return; }
    } catch (e) { /* ignore */ }
    if (!window.fetch) return;
    fetch('https://api.github.com/repos/parham7991/ara-antigravity-gateway').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || typeof d.stargazers_count !== 'number') return;
      el.textContent = '★ ' + d.stargazers_count;
      try { localStorage.setItem('ara-stars', JSON.stringify({ t: Date.now(), n: d.stargazers_count })); } catch (e) { /* ignore */ }
    }).catch(function () { /* offline is fine */ });
  })();

  // ── background: slow particles drifting up (antigravity) ─────────
  (function () {
    var cv = $('#sky'), ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return;
    var W, H, dpr = Math.min(2, window.devicePixelRatio || 1), P = [];
    function size() {
      W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr;
      cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px';
      var n = Math.round(Math.min(90, innerWidth / 16));
      P = [];
      for (var i = 0; i < n; i++) P.push(spawn(true));
    }
    function spawn(any) {
      return { x: Math.random() * W, y: any ? Math.random() * H : H + 10, r: (Math.random() * 1.4 + .3) * dpr, v: (Math.random() * .25 + .06) * dpr, a: Math.random() * .5 + .15, w: Math.random() * 6.28 };
    }
    function draw() {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < P.length; i++) {
        var p = P[i];
        p.y -= p.v; p.w += .01; p.x += Math.sin(p.w) * .12 * dpr;
        if (p.y < -10) P[i] = p = spawn(false);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283);
        ctx.fillStyle = 'rgba(94,234,212,' + p.a + ')'; ctx.fill();
      }
      if (!reduce && !document.hidden) requestAnimationFrame(draw);
    }
    size(); addEventListener('resize', size);
    draw();
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !reduce) requestAnimationFrame(draw); });
  })();
})();
