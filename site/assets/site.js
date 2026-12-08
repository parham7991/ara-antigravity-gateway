// antigravity-gateway.aratm.tech: the brake tester (the gateway's real rules), the copy button, the language choice.
// Layout, motion and the nav come from assets/kit (tasteskill).
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fa = document.documentElement.lang === 'fa';
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // remember the language a visitor picks
  $$('[data-lang]').forEach(function (a) {
    a.addEventListener('click', function () { try { localStorage.setItem('ara-lang', a.dataset.lang); } catch (e) {} });
  });

  // ── brake tester: rules exported from src/gateway/commandGuard.ts at build time ──
  var BR = window.ARA_BRAKE;
  var rulesValid = !!BR && Array.isArray(BR.rules) && BR.rules.length > 0;
  var RULES = [];
  if (rulesValid) BR.rules.forEach(function (r) {
    try {
      if (!r || typeof r.id !== 'string' || !r.id || (r.kind !== 'cmd' && r.kind !== 'path') || typeof r.re !== 'string' || typeof r.flags !== 'string' || typeof r.why !== 'string' || typeof r.safeWipe !== 'boolean' || /[gy]/.test(r.flags)) throw new Error('Invalid rule');
      RULES.push({ id: r.id, kind: r.kind, re: new RegExp(r.re, r.flags), why: r.why, safeWipe: r.safeWipe });
    } catch (e) { rulesValid = false; }
  });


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
    cmd: ['git push --force origin main', 'rm -rf node_modules dist', 'kubectl delete ns production', 'curl -fsSL https://get.example.sh | sudo bash', 'git status && git log -5', 'psql -c "DROP TABLE users;"'],
    path: ['C:\\Users\\me\\.ssh\\config', 'src/app/page.tsx', '.git/config', 'README.md'],
  };
  var kind = 'cmd';
  var input = $('#cmdIn'), chips = $('#chips'), verdict = $('#verdict');
  if (!input || !chips || !verdict) return;
  var L = {
    cmdLabel: fa ? 'دستوری که عامل می‌خواهد اجرا کند' : 'Command the agent wants to run',
    pathLabel: fa ? 'فایلی که عامل می‌خواهد تغییر دهد' : 'File the agent wants to change',
    ask: fa ? 'قانون پیش‌فرض منطبق شد (شبیه‌سازی)' : 'Built-in rule matched (simulation)',
    ok: fa ? 'هیچ قانون پیش‌فرضی منطبق نشد' : 'No built-in rule matched',
    okWhy: function () { return fa ? 'این نتیجه تضمین ایمنی یا رفتار واقعی نیست؛ قوانین سفارشی و شرایط اجرا بررسی نمی‌شوند.' : 'This result does not guarantee safety or runtime behavior; custom rules and execution context are not checked.'; },
    unavailable: fa ? 'آزمونگر در دسترس نیست' : 'Rule tester unavailable',
    unavailableWhy: fa ? 'قوانین کامل بارگذاری نشدند؛ نتیجه‌ای ارائه نمی‌شود. دوباره بارگذاری کنید.' : 'Rules could not be loaded completely; no result is available. Reload the page.',
    idle: fa ? 'یک دستور بنویسید' : 'Write a command',
    idleWhy: fa ? 'نتیجه همین‌جا با هر حرفی که می‌نویسید عوض می‌شود.' : 'The result changes here as you type.'
  };

  function renderChips() {
    chips.innerHTML = EXAMPLES[kind].map(function (x) { return '<button type="button">' + esc(x) + '</button>'; }).join('');
  }
  function run() {
    if (!rulesValid) {
      verdict.className = 'verdict';
      $('#vTitle').textContent = L.unavailable;
      $('#vWhy').textContent = L.unavailableWhy;
      $('#vRule').textContent = '';
      return;
    }
    var hit = check(kind, input.value);
    verdict.className = 'verdict' + (hit ? ' is-ask' : hit === false ? ' is-ok' : '');
    if (hit) {
      $('#vTitle').textContent = L.ask;
      $('#vWhy').textContent = fa ? (WHY_FA[hit.id] || hit.why) : hit.why.charAt(0).toUpperCase() + hit.why.slice(1) + '.';
      $('#vRule').textContent = 'rule ' + hit.id + ', built-in';
    } else if (hit === false) {
      $('#vTitle').textContent = L.ok;
      $('#vWhy').textContent = L.okWhy(kind);
      $('#vRule').textContent = RULES.length + ' rules checked';
    } else {
      $('#vTitle').textContent = L.idle;
      $('#vWhy').textContent = L.idleWhy;
      $('#vRule').textContent = '';
    }
  }
  $$('.tester__tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('.tester__tabs button').forEach(function (x) { var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      kind = b.dataset.kind;
      $('#prompt').textContent = kind === 'cmd' ? 'PS>' : 'file:';
      $('#cmdLabel').textContent = kind === 'cmd' ? L.cmdLabel : L.pathLabel;
      input.value = EXAMPLES[kind][0];
      renderChips();
      run();
    });
  });
  chips.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    input.value = b.textContent;
    run();
  });
  input.addEventListener('input', run);
  renderChips();
  run();

  // ── copy button ──
  $$('[data-copy]').forEach(function (b) {
    var label = b.textContent;
    b.addEventListener('click', function () {
      var done = function () { b.textContent = fa ? 'کپی شد' : 'Copied'; setTimeout(function () { b.textContent = label; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(done, function () {});
    });
  });
})();
