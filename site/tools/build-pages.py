#!/usr/bin/env python3
"""Builds site/index.html (English) and site/fa/index.html (Persian, RTL) from one template.

Run from the repo root:  python3 site/tools/build-pages.py
The layout system comes from tasteskill (site/assets/kit); page CSS is site/assets/site.css.
Trust pages are generated from docs/TRUST*.md; preserve their evidence and limitations.
"""
import html
import json
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = "https://github.com/parham7991/ara-antigravity-gateway"
DL = REPO + "/releases/latest"
# Source version (package.json) vs latest PUBLISHED release (site/release.json).
# Version-specific warnings and badges follow RELEASED, so publishing v3.8
# means editing one file; obsolete v3.7 warnings then disappear automatically.
with open(os.path.join(ROOT, "..", "package.json"), encoding="utf-8") as _f:
    VERSION = json.load(_f)["version"]
with open(os.path.join(ROOT, "release.json"), encoding="utf-8") as _f:
    RELEASED = json.load(_f)["version"]
RELEASED_MINOR = ".".join(RELEASED.split(".")[:2])
LEGACY_37 = RELEASED == "3.7.0"  # node.exe kill + Base64 fallback live in this ZIP
PORTABLE = REPO + "/blob/main/docs/PORTABLE-CLI.md"
FA_DIGITS = str.maketrans("0123456789.,", "۰۱۲۳۴۵۶۷۸۹٫٬")


def fa_num(v):
    return v.translate(FA_DIGITS)

ARROW = ('<svg class="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path class="m-arrow__stem" d="M1 6h8"/>'
         '<path class="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg>')


def build(lang):
    fa = lang == "fa"
    P = "../" if fa else ""

    def T(en, f):
        return f if fa else en

    def code(s):
        return '<code dir="ltr">' + html.escape(s) + "</code>"

    main_action = T("Download for Windows", "دانلود برای ویندوز")
    title = T("ARA Gateway: your own AI models inside Google Antigravity",
              "ARA Gateway: مدل‌های هوش مصنوعی خودتان داخل Google Antigravity")
    desc = T("An open-source local gateway for Windows. Configure model providers for Antigravity; compatibility and provider costs vary. Optional token limits are not a billing cap.",
             "گیت‌وی محلی متن‌باز برای ویندوز و تنظیم سرویس‌دهنده‌های مدل در Antigravity؛ سازگاری و هزینه به سرویس‌دهنده بستگی دارند و سقف توکن تضمین صورتحساب نیست.")
    url = "https://antigravity-gateway.aratm.tech/" + ("fa/" if fa else "")

    guards = [
        ("brake", T("Command brake", "ترمز دستور"),
         T("With the optional hook, matching risky commands can prompt for approval. It is not a sandbox.",
           "با هوک اختیاری، بعضی دستورهای منطبق ممکن است نیاز به تأیید داشته باشند. این قابلیت sandbox نیست.")),
        ("lang", T("Language guard", "محافظ زبان"),
         T("The language guard can retry some answers in an unexpected script.",
           "محافظ زبان می‌تواند برای بعضی پاسخ‌ها با خط نامنتظر دوباره تلاش کند.")),
        ("slim", T("Slim prompt", "پرامپت سبک"),
         T("Can shorten selected instruction blocks; the reduction varies by request.",
           "می‌تواند برخی بلوک‌های دستورالعمل را کوتاه کند؛ میزان کاهش به درخواست بستگی دارد.")),
        ("cache", T("Prompt cache", "کش پرامپت"),
         T("Can add cache hints where supported; savings and pricing depend on the provider.",
           "در صورت پشتیبانی نشانهٔ کش می‌گذارد؛ قیمت و صرفه‌جویی به سرویس‌دهنده وابسته است.")),
        ("routes", T("Task routes", "مسیر کارها"),
         T("One model for hard thinking, one for long chats, one for sub-agents.",
           "یک مدل برای فکر سنگین، یکی برای چت‌های طولانی، یکی برای زیرعامل‌ها.")),
        ("budget", T("Daily budget", "سقف روزانه"),
         T("Optional token limits are off by default; fallback and Telegram alerts require configuration. Not a billing guarantee.",
           "سقف اختیاری توکن پیش‌فرض خاموش است؛ جایگزین و اعلان تلگرام به تنظیمات نیاز دارند. تضمین هزینه نیست.")),
    ]
    guard_rows = "\n".join(
        f'            <li><span class="rows__name">{n}</span><p>{html.escape(d)}</p></li>' for _, n, d in guards)

    faq = [
        (T("Is it free?", "رایگان است؟"),
         T("ARA is open source under Apache-2.0. Providers set their own prices and limits; verify current charges with them.",
           "ARA متن‌باز و با مجوز Apache-2.0 است. قیمت و محدودیت هر سرویس‌دهنده را جداگانه بررسی کنید.")),
        (T("Does it change how Gemini works?", "روی کار Gemini اثری دارد؟"),
         T("Google traffic is forwarded to Google, but some responses can be modified. Gateway guards mainly target added models; the optional tool hook can affect any model.",
           "ترافیک گوگل به گوگل فرستاده می‌شود، اما برخی پاسخ‌ها ممکن است تغییر کنند. محافظ‌های گیت‌وی عمدتاً برای مدل‌های افزوده‌شده‌اند؛ هوک اختیاری می‌تواند بر هر مدلی اثر بگذارد.")),
        (T("Is it allowed by Antigravity's terms?", "با قوانین Antigravity مشکلی ندارد؟"),
         T("Google's terms prohibit modifying or bypassing the Antigravity runtime. ARA currently modifies its files. Violations may suspend Antigravity access, with an appeal path. Read the official terms before installing.",
           "قوانین گوگل تغییر یا دور زدن runtime آنتی‌گرویتی را ممنوع می‌دانند و ARA فعلاً فایل‌های آن را تغییر می‌دهد. نقض قوانین ممکن است به تعلیق دسترسی Antigravity منجر شود؛ امکان اعتراض وجود دارد. پیش از نصب متن رسمی را بخوانید.")),
        (T("Where are my API keys stored?", "کلیدهای API کجا ذخیره می‌شوند؟"),
         T("Keys are stored in ~/.ara and normally encrypted with AES-256-GCM. ", "کلیدها در ‎~/.ara‎ ذخیره و معمولاً با AES-256-GCM رمز می‌شوند. ") +
         (T(f"If encryption is unavailable, the published v{RELEASED} ZIP can fall back to reversible Base64. ",
            f"اگر رمزنگاری در دسترس نباشد، ZIP منتشرشدهٔ v{RELEASED} ممکن است از Base64 برگشت‌پذیر استفاده کند. ") if LEGACY_37 else "") +
         (T("Current main", "main فعلی") if LEGACY_37 else T(f"Since v{RELEASED}, ARA", f"از v{fa_num(RELEASED)}، ARA")) + T(" never writes Base64 fallback, protects new Windows keyrings and the Unified API key with DPAPI by default, and offers 'ara keyring protect' to migrate older files. The local keyring does not protect against malware running as your user.",
           " هرگز Base64 جایگزین نمی‌نویسد، keyring جدید ویندوز و کلید Unified API را به‌طور پیش‌فرض با DPAPI محافظت می‌کند و برای فایل‌های قدیمی دستور ara keyring protect را دارد. کلید محلی در برابر بدافزار با دسترسی کاربر شما محافظت نمی‌کند.")),
        (T("Does my data stay on my PC?", "آیا داده‌ها روی کامپیوتر می‌مانند؟"),
         T("The gateway runs locally, but a hosted model receives the prompts and context you send to it. Data handling depends on the provider; a local model can keep inference on your device, but other Antigravity interactions may reach Google. Review Google settings and terms.",
           "گیت‌وی محلی اجرا می‌شود، اما مدل ابری پرامپت و محتوای ارسالی را دریافت می‌کند. نحوهٔ نگهداری داده به سرویس‌دهنده بستگی دارد؛ مدل محلی می‌تواند پردازش را روی دستگاه انجام دهد، اما تعاملات دیگر Antigravity ممکن است به گوگل برسند. تنظیمات و قوانین گوگل را بررسی کنید.")),
        (T("What happens when Antigravity updates?", "وقتی Antigravity به‌روز شود چه می‌شود؟"),
         T("An update can replace patched files. Repair may reapply them, but compatibility and restoration are not guaranteed; check backups and output.",
           "به‌روزرسانی ممکن است فایل‌های وصله‌شده را جایگزین کند. تعمیر ممکن است وصله را بازگرداند، اما سازگاری و بازیابی تضمین نیست؛ پشتیبان و خروجی را بررسی کنید.")),
    ]
    faq_html = "\n".join(
        f'            <div class="faq__item"><h3>{q}</h3><p>{html.escape(a)}</p></div>' for q, a in faq)

    NODE_WARNING = ('          <p class="t-small">' + html.escape(T(
        f'Before installing v{RELEASED}, check the selected port is free: the installer can terminate an unrelated listener named node.exe. Save your work and read the full guide. Current main no longer kills processes by name.',
        f'پیش از نصب v{RELEASED} آزاد بودن پورت انتخابی را بررسی کنید: نصاب ممکن است listener نامرتبط با نام node.exe را متوقف کند. کارتان را ذخیره و راهنمای کامل را بخوانید. main فعلی دیگر پردازه را با نام متوقف نمی‌کند.')) + '</p>\n') if LEGACY_37 else ""
    other_lang = T('<a class="nav__link" href="fa/" hreflang="fa" lang="fa" data-lang="fa">فارسی</a>',
                   '<a class="nav__link" href="../?lang=en" hreflang="en" lang="en" data-lang="en">English</a>')

    head_lang_script = "" if fa else """<script>
  // Persian visitors land on /fa/: ?lang=fa, a saved choice, or a Persian browser
  (function () {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q) localStorage.setItem('ara-lang', q === 'fa' ? 'fa' : 'en');
      var l = q || localStorage.getItem('ara-lang') || ((navigator.language || '').toLowerCase().indexOf('fa') === 0 ? 'fa' : 'en');
      if (l === 'fa') location.replace('fa/' + location.hash);
    } catch (e) {}
  })();
</script>
"""

    return f"""<!doctype html>
<!-- Built by site/tools/build-pages.py. Edit the script, not this file. -->
<html lang="{lang}" dir="{'rtl' if fa else 'ltr'}" data-type="software" data-radius="sharp" data-buttons="tonal" data-motion>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="en" href="https://antigravity-gateway.aratm.tech/">
<link rel="alternate" hreflang="fa" href="https://antigravity-gateway.aratm.tech/fa/">
<meta property="og:type" content="website">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{T('ARA Gateway: your own models in Google Antigravity', 'ARA Gateway: مدل‌های خودتان در Google Antigravity')}">
<meta property="og:description" content="{T('Configure model providers for Antigravity with a local gateway. Compatibility and provider costs vary.', 'تنظیم سرویس‌دهنده‌های مدل در Antigravity با گیت‌وی محلی؛ سازگاری و هزینه به سرویس‌دهنده بستگی دارند.')}">
<meta property="og:image" content="https://antigravity-gateway.aratm.tech/assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{P}assets/branding/gateway.svg" type="image/svg+xml">
<meta name="theme-color" content="#091621">
<meta name="site-kind" content="software">
<meta name="page-type" content="software">
{head_lang_script}<link rel="preload" href="{P}assets/fonts/onest.woff2" as="font" type="font/woff2" crossorigin>
{'<link rel="preload" href="../assets/fonts/vazirmatn.woff2" as="font" type="font/woff2" crossorigin>' if fa else ''}
<link rel="stylesheet" href="{P}assets/kit/system.css">
<link rel="stylesheet" href="{P}assets/kit/ui/cards.css">
<link rel="stylesheet" href="{P}assets/kit/motion/motion.css">
<link rel="stylesheet" href="{P}assets/kit/layout/layout.css">
<link rel="stylesheet" href="{P}assets/kit/icons/icon.css">
<style>
:root {{
  --p-bg: #f5f8fa; --p-surface: #e8f0f3; --p-ink: #112531; --p-muted: #4d626c;
  --p-accent: #12b8b0; --p-accent-ink: #09242b; --p-action: #086e78; --p-action-ink: #ffffff;
  --p-inv-bg: #091621; --p-inv-surface: #102634; --p-inv-ink: #f4fbfd; --p-inv-muted: #b4c8d0;
  --p-inv-accent: #63e5da; --p-inv-accent-ink: #072b30; --p-inv-action: #63e5da; --p-inv-action-ink: #072b30;
  --font-display: "Onest", "Vazirmatn", system-ui, sans-serif;
  --font-text: "Onest", "Vazirmatn", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --display-weight: 400;
  --display-tracking: -0.035em;
  --display-tracking-xl: -0.04em;
}}
</style>
<link rel="stylesheet" href="{P}assets/site.css">
<script>document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)</script>
<script>document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)</script>
<link rel="modulepreload" href="{P}assets/kit/moments/moments.js">
<link rel="modulepreload" href="{P}assets/kit/moments/lib.js">
<link rel="modulepreload" href="{P}assets/kit/moments/letters-assemble/moment.js">
<script type="application/ld+json">
{{"@context":"https://schema.org","@type":"SoftwareApplication","name":"ARA Antigravity Gateway","operatingSystem":"Windows 10, Windows 11","applicationCategory":"DeveloperApplication","softwareVersion":"{RELEASED}","offers":{{"@type":"Offer","price":"0","priceCurrency":"USD"}},"license":"https://www.apache.org/licenses/LICENSE-2.0","url":"https://antigravity-gateway.aratm.tech/","downloadUrl":"{DL}"}}
</script>
</head>
<body>
<!-- type: software
     deal: hero split, nav nav-mega, close close-type, footer footer-dark, rhythm space, buttons tonal,
           mark: the client's logo, palette midnight-cyan, type onest (+ Vazirmatn for Persian), radius sharp
     moments: letters-assemble in #tested (English only: Persian letters must stay joined, so the fa page shows it still) -->
<header class="nav nav--tone">
  <div class="wrap nav__bar">
    <a class="skip-link" href="#top">{T('Skip to content', 'رفتن به محتوا')}</a>
    <a class="nav__logo" href="#top"><img src="{P}assets/branding/gateway.svg" alt="" width="28" height="28">ARA Gateway</a>
    <nav class="nav__links" aria-label="{T('Main', 'اصلی')}">
      <div class="nav__item">
        <a class="nav__link" href="#guards">{T('Guards', 'محافظ‌ها')} <svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
        <div class="nav__menu">
          <div class="wrap grid">
            <div class="menu-col span-3">
              <p class="t-label">{T('Safety', 'ایمنی')}</p>
              <a href="#brake">{T('Command brake', 'ترمز دستور')}<span>{T('Can ask for matching commands', 'ممکن است برای دستور منطبق بپرسد')}</span></a>
              <a href="#guards">{T('Language guard', 'محافظ زبان')}<span>{T('Can retry unexpected scripts', 'امکان تلاش دوباره برای خط نامنتظر')}</span></a>
              <a href="#guards">{T('Daily budget', 'سقف روزانه')}<span>{T('Optional token limit; not a bill cap', 'سقف توکن اختیاری؛ نه سقف صورتحساب')}</span></a>
            </div>
            <div class="menu-col span-3">
              <p class="t-label">{T('Cost and speed', 'هزینه و سرعت')}</p>
              <a href="#guards">{T('Slim prompt', 'پرامپت سبک')}<span>{T('Can shorten selected blocks', 'کوتاه‌سازی برخی بلوک‌ها')}</span></a>
              <a href="#guards">{T('Prompt cache', 'کش پرامپت')}<span>{T('Savings depend on provider', 'صرفه‌جویی وابسته به سرویس‌دهنده')}</span></a>
              <a href="#steering">{T('Task routes', 'مسیر کارها')}<span>{T('A model for each kind of work', 'برای هر نوع کار یک مدل')}</span></a>
            </div>
            <a class="menu-card span-3 start-10" href="{'#guards' if LEGACY_37 else '#video'}">
              <div class="menu-card__symbol" aria-hidden="true">✳</div>
              <span class="t-card">{T(f'New in {RELEASED_MINOR}', f'تازهٔ {fa_num(RELEASED_MINOR)}')}</span>
              <span class="t-small muted">{T('Six guards, each with its own switch', 'شش محافظ، هر کدام با کلید خودش') if LEGACY_37 else T('Installer & key fixes, Enterprise Gateway mode (experimental)', 'اصلاح نصاب و کلیدها، حالت Enterprise Gateway (آزمایشی)')}</span>
            </a>
          </div>
        </div>
      </div>
      <div class="nav__item"><a class="nav__link" href="#workspace">{T('Explore', 'امکانات')}</a></div>
      <div class="nav__item"><a class="nav__link" href="#demo">{T('Live demo', 'دموی زنده')}</a></div>
      <div class="nav__item"><a class="nav__link" href="#brake">{T('Brake', 'ترمز')}</a></div>
      <div class="nav__item"><a class="nav__link" href="#steering">{T('Steering', 'انتخاب‌مدل')}</a></div>
      <div class="nav__item"><a class="nav__link" href="#install">{T('Install', 'نصب')}</a></div>
      <div class="nav__item"><a class="nav__link" href="#faq">{T('Questions', 'پرسش‌ها')}</a></div>
    </nav>
    <div class="nav__actions">
      {other_lang}
      <a class="btn btn--primary" href="{DL}">{main_action}</a>
    </div>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-label="{T('Menu', 'منو')}">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    </button>
  </div>
</header>
<noscript><nav class="nojs-nav" aria-label="{T('Navigation without JavaScript', 'ناوبری بدون جاوااسکریپت')}">
  {other_lang}<a href="#demo">{T('Preview', 'پیش‌نمایش')}</a><a href="#guards">{T('Guards', 'محافظ‌ها')}</a><a href="#install">{T('Install', 'نصب')}</a><a href="trust/">{T('Trust and risks', 'اعتماد و ریسک‌ها')}</a><a href="{REPO}">GitHub</a>
</nav></noscript>

<main id="top">
  <section class="hero hero--split ground-inverse" data-enter aria-labelledby="hero-h">
    <div class="wrap"><div class="hero-text grid hero__grid">
      <div class="hero__text span-5">
        <p class="hero__kicker"><span class="dot" aria-hidden="true"></span>{T('A local gateway by ARA Team', 'گیت‌وی محلی از تیم ARA')}</p>
        <h1 id="hero-h">{T('Your models.<br><span class=hero-accent>Your rules.</span><br>Inside Antigravity.', 'مدل شما.<br><span class=hero-accent>قانون شما.</span><br>در <bdi dir=ltr>Antigravity</bdi>')}</h1>
        <p class="hero__lead">{T("A local gateway can add configured providers to Antigravity and ask before some risky commands. Compatibility varies by version, provider and model.",
                                 "گیت‌وی محلی می‌تواند سرویس‌دهنده‌های تنظیم‌شده را به Antigravity اضافه کند و پیش از برخی دستورها تأیید بخواهد. سازگاری به نسخه، سرویس‌دهنده و مدل بستگی دارد.")}</p>
        <div class="btn-row"><a class="btn btn--primary" href="{DL}">{main_action}{ARROW}</a><a class="btn btn--secondary" href="#video">{T('Watch: download to first reply (90 s)', 'ویدیو: از دانلود تا اولین پاسخ (۹۰ ثانیه)')}</a></div>
        <p class="hero-alt"><a href="{PORTABLE.replace('PORTABLE-CLI.md', 'PORTABLE-CLI.fa.md') if fa else PORTABLE}">{T('macOS / Linux: experimental CLI (source build) →', 'مک / لینوکس: CLI آزمایشی (ساخت از سورس) ←')}</a> · <a href="#demo">{T('Explore the dashboard', 'پنل را امتحان کنید')}</a></p>
        <dl class="hero-proof" aria-label="{T('Key numbers with sources', 'اعداد کلیدی با منبع')}">
          <div><dt><bdi dir="ltr">{T('65,567 → 34,339', fa_num('65,567') + ' → ' + fa_num('34,339'))}</bdi><small> {T('chars (−48%)', 'کاراکتر (−۴۸٪)')}</small><sup><a href="benchmark/#n1">{T('1', '۱')}</a></sup></dt><dd>{T('Slim prompt, Antigravity 2.38 system prompt', 'پرامپت سبک، system prompt آنتی‌گرویتی ۲٫۳۸')}</dd></div>
          <div><dt><bdi dir="ltr">{T('~43.5K → ~17.5K', '~' + fa_num('43.5') + 'K → ~' + fa_num('17.5') + 'K')}</bdi><small> {T('tokens', 'توکن')}</small><sup><a href="benchmark/#n2">{T('2', '۲')}</a></sup></dt><dd>{T('Slim history, one long live chat', 'تاریخچهٔ سبک، یک چت طولانی زنده')}</dd></div>
          <div><dt><bdi dir="ltr">{T('25 rules · 1,476', fa_num('25') + ' · ' + fa_num('1,476'))}</bdi><small> {T('commands replayed', 'قانون · فرمان ری‌پلی‌شده')}</small><sup><a href="benchmark/#n3">{T('3', '۳')}</a></sup></dt><dd>{T('Command brake; rules exported from source', 'ترمز دستور؛ قوانین مستقیم از سورس')}</dd></div>
        </dl>
        <p class="hero-proof__note">{T('1–3: figures from historical release notes, not independently reproduced; the 25 rules are testable below. Reproducible synthetic evidence and method:', '۱ تا ۳: اعداد یادداشت‌های انتشار قبلی‌اند و مستقل بازتولید نشده‌اند؛ ۲۵ قانون پایین همین صفحه قابل‌آزمون است. شواهد سینتتیک قابل‌بازتولید و روش:')} <a href="benchmark/">{T('benchmarks & methodology', 'بنچ‌مارک و روش‌شناسی')}</a>.</p>
        <div class="hero-providers" aria-label="{T('Example providers', 'نمونهٔ سرویس‌دهنده‌ها')}"><span>Claude</span><span>DeepSeek</span><span>Kimi</span><span>Ollama</span><span>+ API</span></div>
        <div class="hero__signature"><span>{T('LOCAL FIRST', 'روی دستگاه شما')}</span><i></i><span>{T('OPEN SOURCE', 'متن‌باز')}</span><i></i><span>{T('WINDOWS', 'ویندوز')}</span><i></i><span>{T('MACOS/LINUX CLI: EXPERIMENTAL', 'CLI مک/لینوکس: آزمایشی')}</span></div>
      </div>
      <div class="hero__media span-6 start-7 route-stage" data-scene="loading">
        <div class="route-stage__top"><span>{T('A local gateway for Antigravity', 'گیت‌وی محلی برای Antigravity')}</span><span>ARA / {RELEASED_MINOR}</span></div>
        <div class="route-stage__art" role="img" aria-label="{T('Illustration of model routes passing through ARA Gateway', 'تصویر مسیر مدل‌ها از گیت‌وی ARA')}">
          <svg class="route-stage__fallback" viewBox="0 0 500 420" aria-hidden="true"><g transform="translate(250 210)"><path fill="#133247" d="M-154 75 18 150 164 80 -9 5z"/><path fill="#1768b0" d="M-154 39 18 114 164 44 -9 -31z"/><path fill="#2789a3" d="M-154 3 18 78 164 8 -9 -67z"/><path fill="#35c8c0" d="M-154 -33 18 42 164 -28 -9 -103z"/><path fill="#d5f6f5" d="M-154 -69 18 6 164 -64 -9 -139z"/><path d="M-113 -68 20 -9M-113 -31 20 28M-113 5 20 64" fill="none" stroke="#174962" stroke-width="3" opacity=".45"/></g></svg>
          <canvas class="route-stage__canvas" aria-hidden="true"></canvas>
          <div class="stage-tag stage-tag--first" aria-hidden="true"><span class="stage-tag__icon">✳</span><span><small>INPUT</small><b>ANTIGRAVITY</b></span></div>
          <div class="stage-tag stage-tag--second" aria-hidden="true"><span class="stage-tag__icon">↗</span><span><small>ROUTE</small><b>YOUR MODELS</b></span></div>
        </div>
        <div class="route-stage__bottom">
          <div><span class="route-stage__label">{T('Your models. Your route.', 'مدل‌های شما. مسیر شما.')}</span><small><span class="stage-hint-closed">{T('A conceptual illustration', 'یک تصویر مفهومی')}</span><span class="stage-hint-open">{T('Models · routes · guards', 'مدل‌ها · مسیرها · محافظ‌ها')}</span></small></div>
          <button class="route-stage__action" type="button" aria-pressed="false" data-scene-toggle><span class="action-closed">{T('Explore layers', 'دیدن لایه‌ها')}</span><span class="action-open">{T('Bring together', 'بستن لایه‌ها')}</span><span aria-hidden="true">↗</span></button>
        </div>
      </div>
    </div></div>
  </section>

  <div class="product-rail" aria-label="{T('Product highlights', 'ویژگی‌های محصول')}"><div class="wrap product-rail__inner">
    <span><b>✳</b> {T('Your model providers', 'سرویس‌دهنده‌های دلخواه')}</span><span><b>↗</b> {T('Smart routing', 'مسیریابی هوشمند')}</span><span><b>◇</b> {T('Built-in guards', 'محافظ‌های داخلی')}</span><span><b>⌘</b> {T('Runs locally', 'اجرا روی دستگاه')}</span>
  </div></div>

  <section class="section video-section" id="video" aria-labelledby="video-h"><div class="wrap">
    <div class="workspace-heading"><div><p class="micro-label">{T('90 SECONDS', '۹۰ ثانیه')}</p><h2 id="video-h">{T('From download<br>to first reply.', 'از دانلود<br>تا اولین پاسخ.')}</h2></div><p>{T('A silent, captioned recording of a fixture run: the real Antigravity CLI (agy 1.5.27, Linux) talking to ARA main in Enterprise Gateway mode, answered by a local fake provider. The Antigravity app/IDE, Windows and macOS were not part of this run.', 'ضبط بی‌صدا با زیرنویس از یک اجرای آزمایشی: CLI واقعی آنتی‌گرویتی (agy 1.5.27، لینوکس) در حالت Enterprise Gateway به ARA main وصل شده و پاسخ از یک سرویس‌دهندهٔ ساختگی محلی آمده است. اپ/IDE آنتی‌گرویتی، ویندوز و مک در این اجرا نبودند.')}</p></div>
    <div class="video-frame"><video controls preload="none" playsinline width="1280" height="720" poster="{P}assets/video/first-reply-poster.png" aria-describedby="video-h"><source src="{P}assets/video/first-reply-90s.webm" type="video/webm">{T('Your browser cannot play WebM.', 'مرورگر شما WebM را پخش نمی‌کند.')} <a href="{P}assets/video/first-reply-90s.webm">{T('Download the video', 'دانلود ویدیو')}</a></video></div>
    <p class="t-small muted">{T('Recorded fixture, not a live provider. Terminal output is taken from the run log and ARA main; long lines are wrapped, some lines and the test wrapper are omitted, and the dashboard scene uses sample data.', 'اجرای آزمایشی ضبط‌شده، نه سرویس‌دهندهٔ واقعی. خروجی ترمینال از لاگ اجرا و ARA main برداشته شده؛ خطوط بلند شکسته، برخی خطوط و پوستهٔ تست حذف شده و صحنهٔ داشبورد داده نمونه دارد.')} <a class="link" href="{REPO}/blob/main/tools/launch-video/render_first_reply.py">{T('Render script', 'اسکریپت ساخت')}</a> · <a class="link" href="{REPO}/blob/main/docs/ENTERPRISE-GATEWAY.md">{T('Enterprise Gateway guide', 'راهنمای Enterprise Gateway')}</a></p>
  </div></section>

  <section class="section workspace-section" id="workspace" aria-labelledby="workspace-h"><div class="wrap">
    <div class="workspace-heading"><div><p class="micro-label">{T('ONE WORKSPACE, MORE CONTROL', 'یک فضای کار، کنترل بیشتر')}</p><h2 id="workspace-h">{T('Everything between<br>you and your models.', 'هر آنچه بین شما<br>و مدل‌هایتان است.')}</h2></div><p>{T('Bring your own models into Antigravity, decide how requests move, and keep the controls close at hand.', 'مدل‌های خودتان را به Antigravity بیاورید، مسیر درخواست‌ها را انتخاب کنید و همه‌چیز را یک‌جا زیر نظر داشته باشید.')}</p></div>
    <div class="feature-grid">
      <article class="feature feature--models"><div class="feature__top"><span class="feature__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg></span><span class="feature__index">01 / MODELS</span></div><h3>{T('Your models, together.', 'مدل‌های شما، یک‌جا.')}</h3><p>{T('Add hosted or local providers to the model picker you already use.', 'مدل‌های ابری یا محلی را به همان فهرستی اضافه کنید که هر روز استفاده می‌کنید.')}</p><div class="model-stack" aria-hidden="true"><div><span class="model-avatar">K</span><b>Kimi</b><small>MODEL</small><i>↗</i></div><div><span class="model-avatar model-avatar--blue">D</span><b>DeepSeek</b><small>MODEL</small><i>↗</i></div><div><span class="model-avatar model-avatar--slate">O</span><b>Ollama</b><small>LOCAL</small><i>↗</i></div></div><a href="#demo" class="feature__link">{T('Open the dashboard', 'باز کردن پنل')} <span aria-hidden="true">↗</span></a></article>
      <article class="feature feature--route"><div class="feature__top"><span class="feature__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h8a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h8"/></svg></span><span class="feature__index">02 / ROUTING</span></div><h3>{T('The right route for the work.', 'مسیر مناسب هر کار.')}</h3><p>{T('Pin a model, set task routes or let the router pick from your models.', 'مدل را مشخص کنید، برای کارها مسیر بگذارید یا انتخاب را به روتر بسپارید.')}</p><div class="route-mini" aria-hidden="true"><span>REQUEST</span><i></i><strong>ARA</strong><i></i><span>MODEL</span></div><a href="#route-lab" class="feature__link">{T('Explore routing', 'دیدن مسیریابی')} <span aria-hidden="true">↗</span></a></article>
      <article class="feature feature--guard"><div class="feature__top"><span class="feature__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/></svg></span><span class="feature__index">03 / GUARDS</span></div><h3>{T('A little more peace of mind.', 'با خیال راحت‌تر کار کنید.')}</h3><p>{T('Put a brake on risky commands and configure the protections you need.', 'برای دستورهای خطرناک ترمز بگذارید و محافظ‌ها را مطابق نیازتان تنظیم کنید.')}</p><div class="guard-mini" aria-hidden="true"><span>git push --force</span><b>{T('ASK FIRST', 'اول تأیید')}</b></div><a href="#brake" class="feature__link">{T('Try the brake', 'امتحان ترمز')} <span aria-hidden="true">↗</span></a></article>
      <article class="feature feature--local"><div class="feature__top"><span class="feature__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h.01M7 9h10M10 15h7"/></svg></span><span class="feature__index">04 / LOCAL</span></div><h3>{T('Your setup stays yours.', 'تنظیمات، دست خودتان.')}</h3><p>{T('The gateway runs on your PC. Hosted models receive the requests you send them.', 'گیت‌وی روی کامپیوتر شما اجرا می‌شود؛ مدل‌های ابری درخواست‌های ارسالی را دریافت می‌کنند.')}</p><div class="local-mini" dir="ltr"><span>127.0.0.1</span><i></i><span>LOCAL KEYRING</span></div><a href="#faq" class="feature__link">{T('How it works', 'جزئیات بیشتر')} <span aria-hidden="true">↗</span></a></article>
    </div>
  </div></section>

  <section class="section product-tour" id="demo" aria-labelledby="demo-h">
    <div class="wrap">
      <div class="tour-intro">
        <div><p class="tour-eyebrow">01 / {T('THE PRODUCT', 'خود محصول')}</p><h2 id="demo-h">{T('Get a feel for the real dashboard.', 'خود پنل را از نزدیک ببینید.')}</h2></div>
        <div class="tour-copy"><p>{T('Search the sample models, try the switches or add a model. This is the actual dashboard interface, running entirely in your browser with simulated responses.', 'مدل‌های نمونه را جست‌وجو کنید، کلیدها را تغییر دهید یا یک مدل اضافه کنید. این خود رابط پنل است که با پاسخ‌های شبیه‌سازی‌شده در مرورگر اجرا می‌شود.')}</p><p class="tour-note">{T('Demo only · No account, API key, device changes or provider connection.', 'فقط نمایشی · بدون حساب، کلید API، تغییر دستگاه یا اتصال به سرویس‌دهنده.')}</p></div>
      </div>
      <div class="demo-instructions"><span>{T('Try it:', 'امتحان کنید:')}</span><span>↳ {T('Search models', 'جست‌وجوی مدل')}</span><span>↳ {T('Add a sample', 'افزودن نمونه')}</span><span>↳ {T('Change a switch', 'تغییر کلیدها')}</span></div>
      <div class="demo-shell">
        <div class="demo-shell__bar"><span><i></i> {T('INTERACTIVE PREVIEW', 'پیش‌نمایش تعاملی')}</span><span class="demo-shell__dots" aria-hidden="true"><b></b><b></b><b></b></span><span>{T('SAMPLE DATA', 'دادهٔ نمونه')}</span></div>
        <iframe class="demo-frame" src="{P}demo/?lang={'fa' if fa else 'en'}" title="{T('Interactive dashboard preview with sample data', 'پیش‌نمایش تعاملی پنل با دادهٔ نمونه')}" sandbox="allow-scripts allow-modals" loading="lazy"></iframe>
      </div>
      <div class="tour-foot"><span>{T('Preview reflects the current main source; the downloadable release may look different.', 'پیش‌نمایش مربوط به کد فعلی main است؛ نسخهٔ قابل دانلود ممکن است متفاوت باشد.')}</span><a class="link" href="{P}demo/?lang={'fa' if fa else 'en'}">{T('Open full-size preview ↗', 'نمایش تمام‌صفحه ↗')}</a></div>
      <noscript><p>{T('The interactive preview requires JavaScript.', 'برای پیش‌نمایش تعاملی، جاوااسکریپت لازم است.')}</p></noscript>
    </div>
  </section>

  <section class="route-lab" id="route-lab" aria-labelledby="route-lab-h"><div class="wrap route-lab__wrap">
    <div class="route-lab__intro"><p class="micro-label">{T('ROUTING, MADE VISIBLE', 'مسیریابی، روشن و قابل‌فهم')}</p><h2 id="route-lab-h">{T('A different route<br>for every kind of work.', 'برای هر کار،<br>یک مسیر متفاوت.')}</h2><p>{T('Choose a scenario to see how the gateway can route a request. These are illustrations, not live model responses.', 'یک سناریو را انتخاب کنید تا مسیر احتمالی درخواست را ببینید. این‌ها مثال تصویری هستند، نه پاسخ واقعی مدل.')}</p></div>
    <div class="route-lab__surface">
      <div class="route-lab__tabs" role="group" aria-label="{T('Routing examples', 'مثال‌های مسیریابی')}">
        <button type="button" class="is-selected" aria-pressed="true" data-route="pin">{T('Pin a model', 'انتخاب مدل')}</button><button type="button" aria-pressed="false" data-route="task">{T('Route a task', 'مسیر کار')}</button><button type="button" aria-pressed="false" data-route="fallback">{T('Fallback', 'مدل جایگزین')}</button>
      </div>
      <div class="route-card" data-route-panel="pin" aria-live="polite"><div class="route-card__caption">{T('EXAMPLE REQUEST', 'درخواست نمونه')}</div><code dir="ltr">@ara:kimi-k2</code><p>{T('Pin this message to a model you have added.', 'این پیام را به مدلی که اضافه کرده‌اید بفرستید.')}</p><div class="route-path" dir="ltr"><span>Antigravity</span><i>→</i><span>ARA Gateway</span><i>→</i><strong>Kimi K2</strong></div></div>
      <div class="route-card" data-route-panel="task" aria-live="polite" hidden><div class="route-card__caption">{T('EXAMPLE REQUEST', 'درخواست نمونه')}</div><code dir="ltr">ultrathink</code><p>{T('Send a hard-thinking task to the model you chose for it.', 'کار نیازمند فکر عمیق را به مدلی بفرستید که برای آن انتخاب کرده‌اید.')}</p><div class="route-path" dir="ltr"><span>Antigravity</span><i>→</i><span>Task route</span><i>→</i><strong>{T('Your model', 'مدل شما')}</strong></div></div>
      <div class="route-card" data-route-panel="fallback" aria-live="polite" hidden><div class="route-card__caption">{T('EXAMPLE ROUTE', 'مسیر نمونه')}</div><code dir="ltr">model A → model B</code><p>{T('When a request fails, the router can move to another configured model.', 'اگر درخواست شکست بخورد، روتر می‌تواند به مدل تنظیم‌شدهٔ دیگری برود.')}</p><div class="route-path" dir="ltr"><span>Model A</span><i>→</i><span>Router</span><i>→</i><strong>Model B</strong></div></div>
      <noscript><p class="route-lab__noscript">{T('Enable JavaScript to explore the other examples.', 'برای دیدن مثال‌های دیگر جاوااسکریپت را فعال کنید.')}</p></noscript>
    </div>
  </div></section>

  <section class="section architecture-section" id="how-it-works" aria-labelledby="architecture-h"><div class="wrap">
    <div class="architecture-heading"><div><p class="micro-label">{T('THE BIG PICTURE', 'نمای کلی')}</p><h2 id="architecture-h">{T('A clear path from<br>prompt to model.', 'مسیر روشن از<br>پرامپت تا مدل.')}</h2></div><p>{T('One local gateway brings your providers into the workflow you already know.', 'یک گیت‌وی محلی، سرویس‌دهنده‌های شما را به محیط کاری آشنایتان می‌آورد.')}</p></div>
    <div class="architecture-board"><div class="arch-node"><span class="arch-node__icon">A</span><div><strong>Antigravity</strong><small>{T('Your workspace', 'محیط کاری شما')}</small></div></div><span class="arch-line" aria-hidden="true"><i></i></span><div class="arch-node arch-node--gateway"><img src="{P}assets/branding/gateway.svg" alt="" width="45" height="45"><div><strong>ARA Gateway</strong><small>{T('Runs on your PC', 'اجرا روی کامپیوتر شما')}</small></div></div><span class="arch-line" aria-hidden="true"><i></i></span><div class="arch-node"><span class="arch-node__icon arch-node__icon--models">✳</span><div><strong>{T('Your models', 'مدل‌های شما')}</strong><small>{T('Local or hosted', 'محلی یا ابری')}</small></div></div></div>
    <div class="architecture-notes"><div><span class="note-icon">◇</span><p><b>{T('Built for your setup', 'برای تنظیمات خودتان')}</b><br>{T('Add your own providers and configure the routes and guards you want.', 'سرویس‌دهنده‌ها را اضافه کنید و مسیرها و محافظ‌های دلخواهتان را تنظیم کنید.')}</p></div><div><span class="note-icon">↗</span><p><b>{T('Google requests and tools', 'درخواست‌ها و ابزارهای گوگل')}</b><br>{T('Google traffic is forwarded to Google; some responses can be modified. The optional tool hook can affect Google models too.', 'ترافیک گوگل به گوگل می‌رود؛ بعضی پاسخ‌ها ممکن است تغییر کنند. هوک اختیاری می‌تواند بر مدل‌های گوگل هم اثر بگذارد.')}</p></div><div><span class="note-icon">!</span><p><b>{T('Know before you install', 'پیش از نصب بدانید')}</b><br>{T('ARA modifies Antigravity runtime files. Google terms prohibit modifying or bypassing the runtime.', 'ARA فایل‌های اجرایی Antigravity را تغییر می‌دهد؛ قوانین گوگل تغییر یا دور زدن runtime را ممنوع می‌دانند.')} <a href="#faq">{T('Read more', 'بیشتر بخوانید')}</a></p></div></div>
  </div></section>

  <section class="section ground-surface" id="guards" aria-labelledby="guards-h">
    <div class="wrap">
      <div class="grid grid--top fill">
        <div class="span-6 stack-6">
          <h2 id="guards-h"><svg class="feature-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /> <path d="m9 12 2 2 4-4" /></svg><br>{T('Six guards for models that are not Gemini.', 'شش محافظ برای مدل‌های غیرگوگلی.')} <span class="muted">{T('Each has its own switch.', 'هر کدام کلید خودش را دارد.')}</span></h2>
          <ul class="rows guards">
{guard_rows}
          </ul>
        </div>
        <div class="guard-story span-6 start-7"><p class="tour-eyebrow">02 / {T('GUARDS', 'محافظ‌ها')}</p><div class="guard-visual" aria-hidden="true"><div class="guard-visual__bar"><span>ARA / GUARDS</span><span>{T('ILLUSTRATION', 'تصویر نمونه')}</span></div><div class="guard-visual__title"><span>◇</span><div><b>{T('Review before running', 'پیش از اجرا بررسی کنید')}</b><small>{T('Command brake', 'ترمز دستور')}</small></div></div><code dir="ltr">git push --force origin main</code><div class="guard-visual__result"><span>✳</span><b>{T('Confirmation required', 'نیاز به تأیید')}</b><i>↗</i></div></div><p class="guard-story__statement">{T('More control.<br>Less busywork.', 'کنترل بیشتر.<br>دردسر کمتر.')}</p><p>{T('Explore every switch in the interactive preview above. The real gateway applies your choices locally.', 'کلیدها را در پیش‌نمایش بالا ببینید. گیت‌وی واقعی انتخاب‌های شما را روی دستگاه خودتان اعمال می‌کند.')}</p><a class="link" href="#demo">{T('Explore the panel ↑', 'رفتن به پنل ↑')}</a></div>
      </div>
    </div>
  </section>

  <section class="section" id="brake" aria-labelledby="brake-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-6">
          <h2 id="brake-h">{T('Test a command against the brake', 'یک دستور را با ترمز امتحان کنید')}</h2>
          <p class="t-lead">{T("This box runs the gateway's 25 built-in rules, copied from its source code each time the site is built.",
                              "این جعبه همان ۲۵ قانون پیش‌فرض گیت‌وی را اجرا می‌کند که هر بار موقع ساخت سایت از کد برداشته می‌شوند.")}</p>
          <div class="guardfile" dir="ltr">
            <p class="guardfile__name">.agents/ara-guard.txt</p>
<pre><span class="c"># {T('your own rules, one per line', 'قانون‌های خودتان، هر خط یکی')}</span>
<span class="k">ask</span> git push origin production
<span class="k">deny:</span> npm install <span class="c">=&gt; no installs here</span>
<span class="k">deny path:</span> billing/</pre>
          </div>
        </div>
        <div class="span-6 start-7 tester" id="tester">
          <div class="tester__tabs" role="group" aria-label="{T('What the agent does', 'کاری که عامل می‌کند')}">
            <button type="button" class="is-on" aria-pressed="true" data-kind="cmd">{T('Run a command', 'اجرای دستور')}</button>
            <button type="button" aria-pressed="false" data-kind="path">{T('Edit a file', 'ویرایش فایل')}</button>
          </div>
          <label class="tester__label" for="cmdIn" id="cmdLabel">{T('Command the agent wants to run', 'دستوری که عامل می‌خواهد اجرا کند')}</label>
          <div class="tester__field" dir="ltr"><span id="prompt">PS&gt;</span><input id="cmdIn" autocomplete="off" spellcheck="false" value="git push --force origin main"></div>
          <p class="tester__label">{T('Or pick one', 'یا یکی را انتخاب کنید')}</p>
          <div class="tester__chips" id="chips" dir="ltr"></div>
          <div class="verdict" id="verdict" aria-live="polite">
            <p class="verdict__title" id="vTitle">{T('Rule tester unavailable', 'آزمونگر در دسترس نیست')}</p>
            <p class="verdict__why" id="vWhy">{T('Enable JavaScript and load the rules to see a simulated result.', 'برای مشاهدهٔ نتیجهٔ شبیه‌سازی، جاوااسکریپت و بارگذاری قوانین لازم است.')}</p>
            <p class="verdict__rule" id="vRule" dir="ltr"></p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="section statement ground-inverse" id="tested" aria-labelledby="tested-h">
    <div class="wrap"><h2 id="tested-h">{T('Know what the demo tests', 'محدودهٔ آزمون دمو')}</h2>
      <p class="mo-la__sub">{T('The rule tester uses rules exported from the current source. It is a simulation, not proof that every command will be caught or that the release behaves identically. Historical replay numbers cannot be independently reproduced from this repository; a reproducible synthetic subset is in evidence/ (5 hand-authored cases, 5/5 expected labels).', 'آزمونگر از قوانین خروجی‌گرفته‌شده از سورس فعلی استفاده می‌کند. شبیه‌سازی است، نه اثبات گرفتن همهٔ دستورها یا یکسان بودن رفتار نسخهٔ منتشرشده. آمار بازپخش تاریخی از این مخزن به‌طور مستقل بازتولید نمی‌شود؛ بخش سینتتیک قابل‌بازتولید در evidence/ موجود است (۵ مورد دست‌نویس، ۵ از ۵ برچسب مورد انتظار).')}</p>
      <p><a href="benchmark/">{T('Reproduce the synthetic evidence →', 'بازتولید شواهد سینتتیک ←')}</a> · <a href="trust/">{T('Read the evidence and limitations →', 'شواهد و محدودیت‌ها ←')}</a></p>
    </div>
  </section>

  <section class="section" id="steering" aria-labelledby="steering-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-6">
          <h2 id="steering-h"><svg class="feature-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h8.5a1 1 0 0 1 0 7h-11a1 1 0 0 0 0 7H15" /> <circle cx="18" cy="19" r="3" /> <circle cx="6" cy="5" r="3" /></svg><br>{T('Pick the model from the chat', 'مدل را از داخل چت انتخاب کنید')}</h2>
          <p class="t-lead">{T('Pin a model for one message, give a custom agent its own model, or let Auto choose for each request.',
                              'برای یک پیام مدل را مشخص کنید، به هر عامل سفارشی مدل خودش را بدهید، یا بگذارید Auto برای هر درخواست انتخاب کند.')}</p>
          <ul class="rows rows--spec steer">
            <li><span class="rows__name">{code('@ara:kimi-k2')}</span><p>{T('This message goes to that model', 'همین پیام به آن مدل می‌رود')}</p></li>
            <li><span class="rows__name">{code('<ARA-MODEL>')}</span><p>{T("In an agent's prompt, request a model for that agent", 'در پرامپت عامل؛ مدلی برای آن عامل درخواست کنید')}</p></li>
            <li><span class="rows__name">{code('ultrathink')}</span><p>{T('Goes to your hard-thinking model', 'به مدل فکر سنگین شما می‌رود')}</p></li>
          </ul>
        </div>
        <div class="span-6 start-7 chat" role="img" aria-label="{T('A chat where one message is pinned to Kimi K2 and the next goes to DeepSeek for hard thinking', 'چتی که یک پیام به Kimi K2 و پیام بعدی برای فکر سنگین به DeepSeek می‌رود')}">
          <p class="chat__me">{T('Refactor the checkout service and add tests', 'سرویس checkout را بازنویسی کن و تست بنویس')} <code dir="ltr">@ara:kimi-k2</code></p>
          <p class="chat__route" dir="ltr">[Route] @ara pin → Kimi K2 (free)</p>
          <p class="chat__bot">{T('Reading src/checkout/ first. There are 14 files and no tests yet.', 'اول src/checkout/ را می‌خوانم. ۱۴ فایل دارد و هنوز تستی ندارد.')}</p>
          <p class="chat__me">{T('Now ultrathink: why does the cart total drift by one cent?', 'حالا عمیق فکر کن: چرا جمع سبد یک سنت جابه‌جا می‌شود؟')}</p>
          <p class="chat__route" dir="ltr">[Route] think → DeepSeek V3.2</p>
          <p class="chat__bot">{T('The discount is rounded per item, then summed. Round once, on the total.', 'تخفیف برای هر قلم جدا گرد می‌شود و بعد جمع می‌خورد. فقط یک بار، روی جمع کل، گرد کنید.')}</p>
        </div>
      </div>
    </div>
  </section>

  <section class="section ground-surface" id="install" aria-labelledby="install-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-6">
          <h2 id="install-h">{T('Install in 3 steps', 'نصب در ۳ قدم')}</h2>
          <p class="t-small">{T("Desktop installation modifies the Antigravity runtime, which Google terms prohibit. Restoration can fail. Read the terms and trust page before installing.", "نصب دسکتاپ runtime آنتی‌گرویتی را تغییر می‌دهد که قوانین گوگل ممنوع می‌دانند. بازیابی ممکن است ناموفق باشد. پیش از نصب قوانین و صفحهٔ اعتماد را بخوانید.")} <a href="trust/">{T("Read risks and evidence", "خواندن ریسک‌ها و شواهد")}</a> · <a href="{REPO}/blob/main/docs/{T('ANTIVIRUS.md', 'ANTIVIRUS.fa.md')}">{T("Antivirus or SmartScreen warning?", "هشدار آنتی‌ویروس یا SmartScreen؟")}</a></p>
          <p><a class="link" href="{REPO}/blob/main/docs/{'QUICKSTART.fa.md' if fa else 'QUICKSTART.md'}">{T("Full first-run guide and recovery →", "راهنمای کامل شروع و بازیابی ←")}</a></p>
{NODE_WARNING}          <p class="t-small">{T('macOS / Linux: the desktop installer is Windows-only; an experimental standalone CLI can be built from source.', 'مک / لینوکس: نصاب دسکتاپ فقط ویندوزی است؛ CLI مستقل آزمایشی را می‌توان از سورس ساخت.')} <a href="{PORTABLE}">{T('Portable CLI guide', 'راهنمای CLI قابل‌حمل')}</a></p>
          <ol class="steps">
            <li><b>{T('Download the zip', 'فایل zip را دانلود کنید')}</b><span>{T('From the latest release on GitHub. Extract it anywhere.', 'از آخرین نسخه در GitHub. هر جا خواستید بازش کنید.')}</span></li>
            <li><b>{T('Run install.bat', 'install.bat را اجرا کنید')}</b><span>{T('It attempts to back up and patch Antigravity; review the output and risks.', 'تلاش می‌کند از فایل‌ها پشتیبان بگیرد و Antigravity را وصله کند؛ خروجی و ریسک‌ها را بررسی کنید.')}</span></li>
            <li><b>{T('Add a model', 'یک مدل اضافه کنید')}</b><span>{T('Open 127.0.0.1:50999/dashboard, enter credentials if required, test and save; then check whether the model appears in Antigravity. Provider tests can incur charges.', '127.0.0.1:50999/dashboard را باز کنید، در صورت نیاز کلید را وارد و مدل را تست و ذخیره کنید؛ سپس وجود آن را در Antigravity بررسی کنید. تست سرویس‌دهنده ممکن است هزینه داشته باشد.')}</span></li>
          </ol>
          <p class="t-small muted">{T('Targets Windows 10 or 11 and Node.js 18.17 or newer. Compatibility depends on the Antigravity version; review the trust page before installing.', 'برای ویندوز ۱۰ یا ۱۱ و Node.js نسخهٔ ۱۸٫۱۷ یا بالاتر است. سازگاری به نسخهٔ Antigravity بستگی دارد؛ پیش از نصب صفحهٔ اعتماد را بخوانید.')}</p>
        </div>
        <div class="span-6 start-7 term" dir="ltr">
          <div class="term__bar"><span>{T('EXAMPLE OUTPUT · cmd', 'خروجی نمونه · cmd')}</span><button class="term__copy" type="button" data-copy="install.bat --auto-repair" aria-label="{T('Copy the auto-repair command', 'کپی دستور تعمیر خودکار')}">{T('Copy', 'کپی')}</button></div>
<pre><span class="k">install.bat</span> --auto-repair   <span class="c">:: re-apply after updates</span>
<span class="k">install.bat</span> --port 51000    <span class="c">:: use another port</span>
<span class="k">uninstall.bat</span>               <span class="c">:: attempt restoration</span>
<span class="k">node</span> bin/ara.js doctor      <span class="c">:: find what is wrong</span>

<span class="c">ARA gateway listening on 127.0.0.1:50999</span>
<span class="c">7 models ready, guards on</span></pre>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="faq" aria-labelledby="faq-h">
    <div class="wrap">
      <div class="grid grid--top">
        <div class="span-5 stack-4">
          <h2 id="faq-h">{T('Questions', 'پرسش‌ها')}</h2>
          <p class="t-lead">{T('Have a question? You can open a public issue after removing sensitive details.', 'سؤال دیگری دارید؟ پس از حذف اطلاعات حساس می‌توانید issue عمومی باز کنید.')}</p>
          <p><a class="link" href="trust/">{T("Trust, data and limitations", "اعتماد، داده و محدودیت‌ها")}</a></p>
          <p><a class="link" href="https://antigravity.google/terms/">{T('Read the official Antigravity terms', 'متن رسمی قوانین Antigravity')}</a></p>
          <p><a class="link" href="{REPO}/issues">{T('Open an issue on GitHub', 'باز کردن issue در GitHub')}</a></p>
        </div>
        <div class="faq span-6 start-7">
{faq_html}
        </div>
      </div>
    </div>
  </section>
</main>

<footer class="footer closing footer--dark ground-inverse" id="contact" aria-labelledby="close-h">
  <div class="wrap">
    <div class="closing__cta close--type">
      <div class="section-head">
        <h2 id="close-h">{T('Add your first model', 'اولین مدل خودتان را اضافه کنید')}</h2>
        <p>{T(f'Latest release {RELEASED}, free and open source under Apache-2.0.', f'آخرین نسخهٔ منتشرشده {fa_num(RELEASED)}، رایگان و متن‌باز با مجوز Apache-2.0.')}</p>
      </div>
      <a class="btn btn--primary btn--xl btn--wide" href="{DL}">{main_action}{ARROW}</a>
    </div>
    <div class="closing__links">
      <div class="grid">
        <div class="span-4 stack-4">
          <a class="nav__logo" href="#top"><img src="{P}assets/branding/gateway.svg" alt="" width="28" height="28">ARA Gateway</a>
          <p class="footer__lede">{T('A local gateway for Google Antigravity.', 'یک گیت‌وی محلی برای Google Antigravity.')}</p>
          <div class="parent-brand"><img src="{P}assets/branding/ara-team.svg" alt="" width="32" height="32"><div><strong>ARA TM</strong><span>{T('The team behind the gateway', 'تیم سازندهٔ گیت‌وی')}</span></div></div>
        </div>
        <div class="span-2 footer__col"><h3>{T('Product', 'محصول')}</h3><ul><li><a href="#guards">{T('Guards', 'محافظ‌ها')}</a></li><li><a href="#brake">{T('Brake', 'ترمز')}</a></li><li><a href="#steering">{T('Steering', 'انتخاب مدل')}</a></li></ul></div>
        <div class="span-2 footer__col"><h3>{T('Project', 'پروژه')}</h3><ul><li><a href="{REPO}">GitHub</a></li><li><a href="{REPO}/releases">{T('Releases', 'نسخه‌ها')}</a></li><li><a href="{REPO}/blob/main/CHANGELOG.md">{T('Changelog', 'تغییرات')}</a></li><li><a href="benchmark/">{T('Benchmarks', 'بنچ‌مارک')}</a></li></ul></div>
        <div class="span-2 footer__col"><h3>{T('Guides', 'راهنما')}</h3><ul><li><a href="{REPO}/blob/main/README.md">README</a></li><li><a href="{REPO}/blob/main/README.fa.md" lang="fa">راهنمای فارسی</a></li><li><a href="{REPO}/blob/main/docs/ARCHITECTURE.md">{T('Architecture', 'معماری')}</a></li></ul></div>
        <div class="span-2 footer__col"><h3>{T('Help', 'کمک')}</h3><ul><li><a href="#install">{T('Install', 'نصب')}</a></li><li><a href="#faq">{T('Questions', 'پرسش‌ها')}</a></li><li><a href="{REPO}/issues">{T('Report a bug', 'گزارش مشکل')}</a></li></ul></div>
      </div>
      <div class="footer__legal">
        <span>&copy; 2026 ARA TM &nbsp; Apache-2.0</span>
        <span>{T('Not affiliated with Google. Antigravity and Gemini are trademarks of Google LLC. Based on', 'وابسته به گوگل نیست. Antigravity و Gemini نشان‌های تجاری Google LLC هستند. بر پایهٔ')} <a href="https://github.com/trytotest13/Jev-AnityG-Mode-Antigravity-Custom-Model">Jev-AnityG-Mode</a>.</span>
      </div>
    </div>
  </div>
</footer>

<script src="{P}assets/brake-rules.js"></script>
<script src="{P}assets/site.js"></script>
<script src="{P}assets/experience.js"></script>
<script type="module" src="{P}assets/hero-3d.js"></script>
<script type="module" src="{P}assets/kit/system.js"></script>
<script type="module" src="{P}assets/kit/motion/motion.js"></script>
<script type="module" src="{P}assets/kit/layout/layout.js"></script>
</body>
</html>
"""


def trust_page(lang):
    # Render the small, controlled Markdown subset used in docs/TRUST*.md.
    # Relative code links point to GitHub; the two trust pages stay on Pages.
    import re
    import posixpath
    fa = lang == "fa"
    file = "TRUST.fa.md" if fa else "TRUST.md"
    with open(os.path.join(ROOT, "..", "docs", file), encoding="utf-8") as src:
        lines = src.read().splitlines()
    def inline(text):
        text = html.escape(text)
        def link(m):
            label, href = m.group(1), html.unescape(m.group(2))
            if href in ("TRUST.md", "TRUST.fa.md"):
                href = "../../trust/" if href == "TRUST.md" else "../../fa/trust/"
            elif not href.startswith("https://"):
                href = REPO + "/blob/main/" + posixpath.normpath(posixpath.join("docs", href))
            return '<a href="' + html.escape(href, quote=True) + '">' + label + '</a>'
        text = re.sub(r'\[([^]]+)\]\(([^)]+)\)', link, text)
        text = re.sub(r'`([^`]+)`', r'<code dir="ltr">\1</code>', text)
        text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', text)
        return text
    body, listing = [], False
    for line in lines:
        if listing and not line.startswith('- '):
            body.append('</ul>'); listing = False
        if not line.strip(): continue
        if line.startswith('- '):
            if not listing: body.append('<ul>'); listing = True
            body.append('<li>' + inline(line[2:]) + '</li>')
        elif line.startswith('## '): body.append('<h2>' + inline(line[3:]) + '</h2>')
        elif line.startswith('# '): body.append('<h1>' + inline(line[2:]) + '</h1>')
        else: body.append('<p>' + inline(line) + '</p>')
    if listing: body.append('</ul>')
    return """<!doctype html><html lang="%s" dir="%s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s | ARA Gateway</title><style>
:root{color-scheme:light;--ink:#112531;--teal:#086e78}*{box-sizing:border-box}body{margin:0;background:#f5f8fa;color:var(--ink);font:17px/1.8 system-ui,sans-serif}header{background:#091621;color:#fff;padding:1.3rem max(1.25rem,calc((100vw - 980px)/2))}header a{color:#63e5da}header img{vertical-align:middle;margin-inline-end:.6rem}main{max-width:980px;margin:auto;padding:2rem 1.25rem 5rem}article{background:white;border:1px solid #dbe6e8;border-radius:20px;padding:clamp(1.3rem,4vw,3.5rem);box-shadow:0 16px 45px #0916210d}h1,h2{line-height:1.3}h1{font-size:clamp(2rem,5vw,3.3rem);margin-top:0}h2{margin-top:2.3rem;font-size:1.45rem}a{color:var(--teal);overflow-wrap:anywhere}li{margin-block:.75rem}code{background:#eaf3f3;border-radius:4px;padding:.1rem .25rem;overflow-wrap:anywhere;font-size:.9em}a:focus-visible{outline:3px solid #0c9992;outline-offset:3px}
</style></head><body><header><a href="%s"><img src="%sassets/branding/gateway.svg" alt="" width="32" height="32">ARA Gateway</a></header><main><article>%s</article></main></body></html>""" % (lang, "rtl" if fa else "ltr", "اعتماد و محدودیت‌ها" if fa else "Trust and limitations", "../" if not fa else "../", "../../" if fa else "../", "\n".join(body))


def benchmark_page(lang):
    """Separate numbers + methodology + downloadable results page (en/fa)."""
    fa = lang == "fa"
    def T(en, f):
        return f if fa else en
    up = "../../" if fa else "../"
    with open(os.path.join(ROOT, "..", "evidence", "slim-synthetic-result.json"), encoding="utf-8") as f:
        slim = json.load(f)
    with open(os.path.join(ROOT, "..", "evidence", "brake-synthetic.json"), encoding="utf-8") as f:
        brake = json.load(f)
    b, a = slim["beforeUtf16CodeUnits"], slim["afterUtf16CodeUnits"]
    pct = round(100 * (b - a) / b)
    n = (lambda v: fa_num(v)) if fa else (lambda v: v)
    rows_hist = [
        ("n1", T("Slim prompt", "پرامپت سبک"), n("65,567 → 34,339") + T(" characters (−48%)", " کاراکتر (−۴۸٪)"),
         T("One real Antigravity 2.38 system prompt, measured in characters (not tokens or cost). Source: historical release notes in CHANGELOG.md. The prompt itself is not published, so the figure is not independently reproducible.",
           "یک system prompt واقعی آنتی‌گرویتی ۲٫۳۸ که بر حسب کاراکتر (نه توکن یا هزینه) اندازه‌گیری شد. منبع: یادداشت‌های انتشار قدیمی در CHANGELOG.md. خود پرامپت منتشر نشده و این عدد به‌طور مستقل قابل بازتولید نیست.")),
        ("n2", T("Slim history", "تاریخچهٔ سبک"), n("~43.5K → ~17.5K") + T(" tokens", " توکن"),
         T("One long live chat reported in the release notes with a correct answer afterwards. Single sample; the conversation is private and not reproducible here.",
           "یک چت طولانی زنده که در یادداشت انتشار با پاسخ درست گزارش شد. یک نمونه؛ گفتگو خصوصی است و اینجا قابل بازتولید نیست.")),
        ("n3", T("Command brake", "ترمز دستور"), n("25") + T(" rules · 1,476 commands replayed", " قانون · ری‌پلی " ) + (n("1,476") + " فرمان" if fa else ""),
         T("The 25 rules are exported from src/gateway/commandGuard.ts at every site build and run in the browser tester. The 1,476-command replay is a historical report; its dataset is not public. No false-positive rate or coverage is claimed.",
           "۲۵ قانون در هر ساخت سایت از src/gateway/commandGuard.ts استخراج و در آزمونگر مرورگر اجرا می‌شوند. ری‌پلی ۱٬۴۷۶ فرمان گزارشی تاریخی است و داده‌اش عمومی نیست. نرخ مثبت کاذب یا پوشش ادعا نمی‌شود.")),
    ]
    hist = "\n".join(f'<tr id="{i}"><th>{html.escape(k)}</th><td dir="ltr"><bdi>{html.escape(v)}</bdi></td><td>{html.escape(d)}</td></tr>' for i, k, v, d in rows_hist)
    cases = "\n".join(f'<tr><td><code dir="ltr">{html.escape(c["command"])}</code></td><td><code>{html.escape(c["expected"])}</code></td></tr>' for c in brake["cases"])
    title = T("Benchmarks and methodology", "بنچ‌مارک و روش‌شناسی")
    body = f"""<h1>{title}</h1>
<p><a href="{'../../benchmark/' if fa else '../fa/benchmark/'}">{T('فارسی', 'English')}</a> · <a href="{up}">{T('Home', 'خانه')}</a> · <a href="{up}{'fa/' if fa else ''}trust/">{T('Trust', 'اعتماد')}</a></p>
<p>{T('This page separates historical figures (reported, not reproducible) from synthetic evidence you can rerun from the source. None of it is a guarantee for your prompts, provider, cost or safety.', 'این صفحه اعداد تاریخی (گزارش‌شده، غیرقابل بازتولید) را از شواهد سینتتیکی که از سورس قابل اجرای دوباره‌اند جدا می‌کند. هیچ‌کدام تضمینی برای پرامپت، سرویس‌دهنده، هزینه یا امنیت شما نیست.')}</p>
<h2>{T('1. Historical figures (hero numbers)', '۱. اعداد تاریخی (اعداد بالای صفحه)')}</h2>
<table><thead><tr><th>{T('Feature', 'قابلیت')}</th><th>{T('Reported', 'گزارش‌شده')}</th><th>{T('Method and limits', 'روش و محدودیت')}</th></tr></thead><tbody>
{hist}
</tbody></table>
<h2 id="slim">{T('2. Reproducible: slim prompt on a synthetic prompt', '۲. قابل بازتولید: پرامپت سبک روی پرامپت سینتتیک')}</h2>
<p dir="ltr"><bdi><strong>{n(f'{b:,}')} → {n(f'{a:,}')}</strong> UTF-16 code units (−{n(str(pct))}%)</bdi></p>
<p>{T('Dataset', 'داده')}: <code dir="ltr">{html.escape(slim['dataset'])}</code> · {T('input SHA-256', 'SHA-256 ورودی')}: <code dir="ltr">{html.escape(slim['inputSha256'])}</code> · {T('all 32 paths and the selected rule retained', 'هر ۳۲ مسیر و قانون انتخابی حفظ شدند')}: <code>{str(slim['allFixturePathsRetained'] and slim['selectedRuleRetained']).lower()}</code></p>
<p>{T('Deliberately repetitive fictional input, so the reduction is much larger than on real prompts. Characters are not tokens; no cost or quality claim.', 'ورودی خیالی عمداً تکراری است؛ بنابراین کاهش بسیار بیشتر از پرامپت واقعی است. کاراکتر توکن نیست؛ ادعای هزینه یا کیفیت وجود ندارد.')}</p>
<h2 id="brake">{T('3. Reproducible: synthetic command-brake replay', '۳. قابل بازتولید: ری‌پلی سینتتیک ترمز دستور')}</h2>
<p>{T('Five hand-authored commands, compared against the current rule matcher; 5/5 labels match. Commands are never executed. Not a safety benchmark.', 'پنج فرمان دست‌نویس با تطبیق‌دهندهٔ فعلی قوانین مقایسه می‌شوند؛ ۵ از ۵ برچسب منطبق است. فرمان‌ها هرگز اجرا نمی‌شوند. معیار امنیت نیست.')}</p>
<table><thead><tr><th>{T('Command', 'فرمان')}</th><th>{T('Expected', 'مورد انتظار')}</th></tr></thead><tbody>
{cases}
</tbody></table>
<h2>{T('Reproduce', 'بازتولید')}</h2>
<pre dir="ltr">git clone https://github.com/parham7991/ara-antigravity-gateway
cd ara-antigravity-gateway
npm ci &amp;&amp; npm run build
node scripts/benchmark-synthetic.cjs     # slim prompt
node scripts/replay-synthetic.cjs        # command brake
npx vitest run test/synthetic-benchmark.test.ts test/synthetic-evidence.test.ts</pre>
<h2>{T('Download results', 'دانلود نتایج')}</h2>
<ul><li><a href="{up}benchmark/data/slim-synthetic-result.json">slim-synthetic-result.json</a></li><li><a href="{up}benchmark/data/brake-synthetic.json">brake-synthetic.json</a> · <a href="{up}benchmark/data/brake-synthetic-result.txt">brake-synthetic-result.txt</a></li>
<li><a href="{REPO}/blob/main/docs/BENCHMARK.md">BENCHMARK.md</a> · <a href="{REPO}/tree/main/evidence">evidence/</a></li></ul>
<p>{T('A CI test fails if the published slim result drifts from the current source.', 'اگر نتیجهٔ منتشرشده با سورس فعلی ناهمگام شود، تست CI شکست می‌خورد.')}</p>"""
    return """<!doctype html><html lang="%s" dir="%s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s | ARA Gateway</title><style>
:root{color-scheme:light;--ink:#112531;--teal:#086e78}*{box-sizing:border-box}body{margin:0;background:#f5f8fa;color:var(--ink);font:17px/1.8 system-ui,"Vazirmatn",sans-serif}header{background:#091621;color:#fff;padding:1.3rem max(1.25rem,calc((100vw - 980px)/2))}header a{color:#63e5da}main{max-width:980px;margin:auto;padding:2rem 1.25rem 5rem}article{background:white;border:1px solid #dbe6e8;border-radius:20px;padding:clamp(1.3rem,4vw,3.5rem)}h1{font-size:clamp(2rem,5vw,3rem);margin-top:0;line-height:1.3}h2{margin-top:2.3rem;font-size:1.35rem}a{color:var(--teal);overflow-wrap:anywhere}table{border-collapse:collapse;width:100%%;font-size:.92em}th,td{border-bottom:1px solid #dbe6e8;padding:.6rem;text-align:start;vertical-align:top}code,pre{background:#eaf3f3;border-radius:4px;padding:.1rem .25rem;overflow-wrap:anywhere;font-size:.88em}pre{padding:1rem;overflow:auto}
</style></head><body><header><a href="%s">ARA Gateway</a></header><main><article>%s</article></main></body></html>""" % (lang, "rtl" if fa else "ltr", title, up, body)


if __name__ == "__main__":
    for lang, rel in (("en", "index.html"), ("fa", "fa/index.html")):
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(build(lang))
        print("wrote", rel)

    for lang, rel in (("en", "benchmark/index.html"), ("fa", "fa/benchmark/index.html")):
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(benchmark_page(lang))
        print("wrote", rel)
    data = os.path.join(ROOT, "benchmark", "data")
    os.makedirs(data, exist_ok=True)
    for name in ("slim-synthetic-result.json", "brake-synthetic.json", "brake-synthetic-result.txt"):
        shutil.copyfile(os.path.join(ROOT, "..", "evidence", name), os.path.join(data, name))

    for lang, rel in (("en", "trust/index.html"), ("fa", "fa/trust/index.html")):
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(trust_page(lang))
        print("wrote", rel)
