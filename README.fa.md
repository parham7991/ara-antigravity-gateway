<p align="center"><img src="assets/branding/gateway.svg" width="96" alt="Antigravity Gateway by ARA" /></p>
<h1 align="center">ARA Antigravity Gateway</h1>
<p align="center"><img src="assets/branding/ara-team.svg" width="22" alt="ARA Team" /> &nbsp; <b>by ARA TM</b></p>
<p align="center"><b>فراتر از جاذبه بساز؛ با مدل‌های خودت.</b><br/>گیت‌وی محلی برای تنظیم مدل‌های بیشتر در Antigravity.</p>
<p align="center"><a href="https://antigravity-gateway.aratm.tech/fa/">سایت</a> · <a href="README.md">English</a> · <b>فارسی</b> · <a href="https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.fa.md">اعتماد و محدودیت‌ها</a> · <a href="https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/QUICKSTART.fa.md">شروع گام‌به‌گام</a> · <a href="#install">نصب</a> · <a href="https://github.com/parham7991/ara-antigravity-gateway/blob/main/CHANGELOG.md">تغییرات</a></p>

> [!WARNING]
> **پیش از نصب بخوانید.** نصاب دسکتاپ فایل‌های runtime آنتی‌گرویتی را تغییر می‌دهد. [قوانین Antigravity گوگل](https://antigravity.google/terms/) تغییر یا دور زدن runtime را ممنوع می‌دانند؛ نقض آن‌ها ممکن است به تعلیق دسترسی Antigravity منجر شود و مسیر اعتراض وجود دارد. نصاب بتای IDE در v3.7.0 تنظیمات را تغییر می‌دهد؛ main جدید به تنظیم دستی `jetski.cloudCodeUrl` نیاز دارد. پیش از تصمیم، قوانین و [صفحهٔ اعتماد](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.fa.md) را بخوانید. ARA مستقل و غیر وابسته به گوگل است.
>
> گیت‌وی محلی است، اما سرویس‌دهندهٔ ابری، پرامپت و محتوای ارسالی شما را دریافت می‌کند. استفاده از مدل محلی الزاماً همهٔ تعاملات Antigravity را از گوگل دور نگه نمی‌دارد. کلیدهای API معمولاً با AES-256-GCM رمز می‌شوند؛ اگر رمزنگاری شکست بخورد، ZIP منتشرشدهٔ `v3.7.0` ممکن است کلید تازه را به‌شکل Base64 برگشت‌پذیر ذخیره کند. main جدید نوشتن تازه را در این حالت متوقف می‌کند، keyring جدید ویندوز و کلید Unified را به‌طور پیش‌فرض با DPAPI/AES محافظت می‌کند و `ara keyring protect` مقادیر Base64 قدیمی را مهاجرت می‌دهد ([محافظت کلیدها](docs/KEY-PROTECTION.fa.md)). کلید محلی در برابر بدافزار با دسترسی همان کاربر محافظت نمی‌کند.

> **مک/لینوکس:** CLI مستقل آزمایشی از سورس قابل ساخت است، اما برنامهٔ دسکتاپ Antigravity را نصب یا به آن متصل نمی‌کند. [راهنمای CLI](docs/PORTABLE-CLI.fa.md). انتشار عمومی npm ادعا نمی‌شود.

<p align="center"><a href="site/assets/video/first-reply-90s.webm"><img src="assets/first-reply-poster.png" width="720" alt="ضبط ۹۰ ثانیه‌ای با زیرنویس: از ساخت سورس تا اولین پاسخ از طریق CLI آنتی‌گرویتی در حالت Enterprise Gateway"/></a><br/><sub><b>از دانلود تا اولین پاسخ، ۹۰ ثانیه</b> (WebM بی‌صدا با زیرنویس). اجرای آزمایشی: CLI رسمی <code>agy</code> 1.5.27 لینوکس ← ARA main با <code>--enterprise-gateway</code> ← provider ساختگی محلی؛ نه اپ/IDE، نه ویندوز و نه provider واقعی. <a href="docs/ENTERPRISE-GATEWAY.fa.md">راهنمای Enterprise Gateway</a>.</sub></p>

## چه کار می‌کند؟

خود Antigravity مدل‌های داخلی دارد. ARA تلاش می‌کند سرویس‌دهنده‌هایی را که تنظیم می‌کنید به فهرست مدل اضافه کند، از جمله APIهای شبیه OpenAI و Anthropic و سرورهای محلی مثل Ollama. دسترسی مدل، فراخوانی ابزار، تصویر و استریم به سرویس‌دهنده، مدل، نسخه و تنظیمات وابسته است؛ سازگاری همهٔ مدل‌ها یا APIها تضمین نمی‌شود.

- **مدل و مسیر:** تنظیم سرویس‌دهنده، انتخاب مدل برای پیام و نوع کار، و استفاده از روتر خودکار و جایگزینی در شرایط قابل پشتیبانی.
- **ترمز دستور:** قوانین مبتنی بر الگو می‌توانند پیش از برخی دستورها یا ویرایش‌های خطرناک تأیید بخواهند. هوک اختیاری Antigravity در لایهٔ ابزار عمل می‌کند و می‌تواند بر مدل‌های گوگل هم اثر بگذارد. این قابلیت sandbox یا محافظت کامل نیست.
- **زبان و پرامپت:** تلاش مجدد اختیاری برای زبان، کوتاه‌سازی پرامپت و نشانه‌های کش؛ نتیجه و صرفه‌جویی متفاوت است.
- **بودجهٔ توکن:** سقف اختیاری روزانه و هر مدل؛ به‌صورت پیش‌فرض خاموش است و شمارش می‌تواند تخمینی باشد. اگر جایگزین مناسب نباشد و توقف کامل روشن نباشد، درخواست می‌تواند ادامه یابد. تضمین صورتحساب نیست.
- **داشبورد و گوشی:** داشبورد محلی، تنظیم مدل و قابلیت‌های اختیاری هوک، پشتیبان چت و تلگرام. پیش از اشتراک‌گذاری لاگ یا پشتیبان، اطلاعات حساس را بررسی کنید.
- **Doctor:** بعضی خطاهای رایج تنظیمات را بررسی می‌کند، نه همهٔ خطاها.

[اعتماد و محدودیت‌ها](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.fa.md) مسیر داده، پشتیبان، مرزهای امنیتی، تفاوت نسخه‌ها و شواهد را توضیح می‌دهد. قیمت و قوانین سرویس‌دهنده جدا از گیت‌وی متن‌باز است. [نمونهٔ benchmark مصنوعی](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/BENCHMARK.fa.md) اندازه‌گیری توکن یا هزینهٔ واقعی نیست.

<p align="center"><img src="assets/dashboard.png" alt="پیش‌نمایش داشبورد با دادهٔ نمونهٔ شبیه‌سازی‌شده" width="900"/><br/><sub>پیش‌نمایش سورس main با دادهٔ نمونه است، نه نصب واقعی؛ zip منتشرشده ممکن است ظاهر متفاوتی داشته باشد. <a href="https://antigravity-gateway.aratm.tech/fa/#demo">دموی تعاملی</a>.</sub></p>

## پیش‌نیازها

نصاب منتشرشده برای ویندوز ۱۰ یا ۱۱، برنامهٔ دسکتاپ Antigravity و Node.js نسخهٔ ۱۸٫۱۷ یا بالاتر است. مسیر IDE بتاست. سازگاری با به‌روزرسانی Antigravity تغییر می‌کند؛ ادعاهای نسخه‌های تاریخی در این بررسی روی دستگاه تمیز مستقلاً تأیید نشده‌اند. [آخرین انتشار](https://github.com/parham7991/ara-antigravity-gateway/releases/latest) و [صفحهٔ اعتماد](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.fa.md) را ببینید.

<a id="install"></a>
## نصب

پیش از ادامه [راهنمای کامل شروع](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/QUICKSTART.fa.md)، شامل پشتیبان، تست، عیب‌یابی و بازیابی را بخوانید.

پس از مطالعهٔ هشدار بالا:

۱. zip ویندوز را از [انتشارها](https://github.com/parham7991/ara-antigravity-gateway/releases) دانلود و استخراج کنید.
۲. `install.bat` را اجرا و خروجی و خطاها را بررسی کنید. مسیر دسکتاپ تلاش می‌کند Antigravity را ببندد، از فایل‌ها پشتیبان بگیرد، آن‌ها را وصله و برنامه را دوباره اجرا کند. مسیر IDE در v3.7.0 تنظیمات را تغییر می‌دهد؛ در main جدید باید پیش از نصب `jetski.cloudCodeUrl` را دستی تنظیم کرد.
۳. در صورت موفقیت نصب، `http://127.0.0.1:50999/dashboard` را باز کنید، سرویس‌دهنده را تنظیم و مدل را تست کنید. سرویس‌دهندهٔ ابری ممکن است هزینه داشته باشد.

روش دیگر clone کردن مخزن و اجرای `install.bat` از پوشهٔ سورس است. bootstrap سورس ممکن است رجیستری npm و mirrorهای شخص ثالث را بررسی و از آن‌ها وابستگی نصب کند؛ `ARA_NPM_REGISTRY` رجیستری را انتخاب می‌کند. پیش از اجرا اسکریپت‌ها را بررسی کنید.

```bat
install.bat --auto-repair
install.bat --port 51000
install.bat --no-launch
install.bat --target ide
```

Auto-repair تلاش می‌کند پس از به‌روزرسانی وصله را دوباره اعمال کند؛ سازگاری تضمین نیست. [کد نصاب](https://github.com/parham7991/ara-antigravity-gateway/blob/main/src/installer/) و [معماری](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/ARCHITECTURE.md) را ببینید.

## حذف و عیب‌یابی

`uninstall.bat` برای تلاش در بازگرداندن فایل‌های اصلی است. پشتیبان ممکن است ناموجود، نامعتبر یا متعلق به نسخهٔ دیگر باشد؛ خروجی و برنامه را پس از حذف بررسی کنید و در صورت لزوم Antigravity را دوباره نصب کنید. گزینهٔ `--purge` runtime و پشتیبان‌ها را هم حذف می‌کند؛ مدل‌های `~/.ara` باقی می‌مانند. حذف IDE در v3.7.0 ممکن است پشتیبان قدیمی را برگرداند و تغییرات بعدی را بازنویسی کند. main جدید settings و بکاپ را دست‌نخورده می‌گذارد و نیازمند بازگردانی دستی فقط `jetski.cloudCodeUrl` است. ابتدا نسخهٔ جداگانه نگه دارید؛ [راهنمای بازیابی](docs/plans/part-4-recovery-guide.md) را بخوانید.

برای عیب‌یابی `doctor.bat` یا برای لاگ اخیر `node bin/ara.js logs -n 60` را اجرا کنید. پیش از اشتراک، مسیرها، محتوای گفتگو، شناسه‌ها و اطلاعات محرمانه را **بررسی و حذف** کنید. [issueهای گیت‌هاب](https://github.com/parham7991/ara-antigravity-gateway/issues) عمومی‌اند؛ کلید، توکن یا جزئیات حساس امنیتی را آنجا منتشر نکنید.

| دستور | کار |
|---|---|
| `install` / `uninstall [--purge]` | نصب یا تلاش برای بازیابی |
| `repair` / `doctor [--json]` | تلاش برای تعمیر / عیب‌یابی |
| `start` / `stop` / `status` | مدیریت گیت‌وی |
| `dashboard` / `logs [-n 100]` | باز کردن پنل / لاگ اخیر |

## محل داده‌ها

Runtime: `%LOCALAPPDATA%\ARA\gateway`؛ وضعیت نصب: `%LOCALAPPDATA%\ARA\state.json`؛ مدل‌ها و کلیدها: `~/.ara/gateway/custom_models.json`؛ لاگ‌ها: `~/.ara/gateway/logs/`؛ پشتیبان اختیاری چت: `~/.ara/gateway/chats/`؛ هوک اختیاری: `~/.gemini/config/hooks.json`. این فایل‌ها ممکن است حساس باشند. برای fallback ذخیرهٔ کلید و مسیر داده [اعتماد و محدودیت‌ها](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/TRUST.fa.md) را ببینید.

## توسعه

برای checkout آزمایشی، مسیر PR و کارهای پیشنهادی [راهنمای مشارکت](CONTRIBUTING.fa.md) و [نقشهٔ راه](ROADMAP.md) را ببینید. نصاب را برای راه‌اندازی توسعه اجرا نکنید.


```bash
npm ci
npm run typecheck
npm test
npm run build
python3 site/tools/build-pages.py
```

[workflow انتشار](https://github.com/parham7991/ara-antigravity-gateway/blob/main/.github/workflows/release.yml) سورس تگ‌شده را بسته‌بندی می‌کند. main ممکن است حتی با شمارهٔ یکسان با آخرین نسخه فرق کند. تست‌ها سازگاری همهٔ دستگاه‌ها، سرویس‌دهنده‌ها یا نسخه‌های Antigravity را ثابت نمی‌کنند. [معماری](https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/ARCHITECTURE.md) · [تغییرات](https://github.com/parham7991/ara-antigravity-gateway/blob/main/CHANGELOG.md) · [مجوز](LICENSE).

> در سورس جدید `main`، پیش از نصب یا حذف نسخهٔ دسکتاپ، برنامه و language server باید بسته باشند؛ نصاب آن‌ها را با نام فرایند به‌زور نمی‌بندد. فرایند نامرتبط هم‌نام نیز ممکن است محافظه‌کارانه مانع شود. این تغییر در ZIP منتشرشدهٔ v3.7.0 وجود ندارد.
