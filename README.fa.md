<div dir="rtl">

<p align="center">
  <img src="assets/logo.svg" width="96" alt="ARA" />
</p>

<h1 align="center">ARA Antigravity Gateway</h1>

<p align="center">
  هر مدلی که بخواهید را داخل Google Antigravity استفاده کنید: OpenAI، Claude، DeepSeek، OpenRouter، Ollama و هر سرویس سازگار با OpenAI.<br/>
  یک گیت‌وی سبک و محلی، همراه با روتر هوشمند، جابه‌جایی خودکار بین مدل‌ها و داشبورد تحت وب.
</p>

<p align="center">
  <a href="README.md">English</a> · <b>فارسی</b>
</p>

---

## چرا؟

Antigravity به‌طور پیش‌فرض فقط با مدل‌های گوگل کار می‌کند. ARA یک گیت‌وی روی `127.0.0.1` بین Antigravity و اینترنت قرار می‌دهد. با این کار مدل‌های خودتان کنار Gemini در لیست مدل‌ها ظاهر می‌شوند. ترافیک گوگل هم بدون تغییر به خود گوگل می‌رود.

برخلاف ماد‌های قدیمی، ARA **کد Antigravity را جایگزین نمی‌کند**. فقط دو نقطهٔ کوچک داخل `app.asar` و یک آدرس داخل `language_server.exe` عوض می‌شود. فایل‌های اصلی هم نگه داشته می‌شوند تا حذف کامل و تمیز ممکن باشد. به همین دلیل با تغییر رابط کاربری Antigravity خراب نمی‌شود و صفحهٔ سیاه هم نمی‌دهد.

<p align="center">
  <img src="assets/dashboard-fa.png" alt="داشبورد ARA Gateway" width="900" />
</p>

## امکانات

- **مدل‌های خودتان**: پشتیبانی از OpenAI، Anthropic، Google AI Studio، OpenRouter، Ollama و هر endpoint سازگار با OpenAI.
- **روتر هوشمند (Auto)**: یک مدل مجازی که هر درخواست را بررسی می‌کند (تصویر، کد، خطا، tool call، طول متن) و بهترین مدل را از بین مدل‌هایی که تعریف کرده‌اید انتخاب می‌کند.
- **جابه‌جایی خودکار بدون گیر کردن**: در صورت محدودیت نرخ، تایم‌اوت، خطاهای 402/413/422 یا «prompt is too long»، درخواست به مدل مناسب بعدی می‌رود. یک circuit breaker هم سرویس‌های خراب را مدتی از چرخه کنار می‌گذارد.
- **فشرده‌سازی کانتکست (ARA Mode)**: وقتی گفتگو از ظرفیت مدل بیشتر شود، یک مدل داور تصمیم می‌گیرد کدام نتیجه‌های قدیمی ابزارها حذف شوند. هر چیزی که می‌ماند، عیناً و بدون خلاصه‌سازی حفظ می‌شود.
- **داشبورد** در `http://127.0.0.1:50999/dashboard`: آمار زنده (تعداد درخواست، نرخ موفقیت، تأخیر)، انتخاب سرویس‌دهنده با یک کلیک، وضعیت سلامت هر مدل، تست و غیرفعال‌سازی گروهی و نمایش زندهٔ مسیریابی. رابط کاربری به دو زبان فارسی (راست‌چین) و انگلیسی است و بدون اینترنت هم کامل بارگذاری می‌شود، چون به فونت یا اسکریپت خارجی وابسته نیست.
- **کلید API واحد**: یک endpoint سازگار با Anthropic، تا ابزارهایی مثل Claude Code هم بتوانند از همهٔ مدل‌های شما استفاده کنند.
- **امن به‌صورت پیش‌فرض**: گیت‌وی فقط روی localhost گوش می‌دهد و درخواست‌هایی با `Host` یا `Origin` غیرمحلی را رد می‌کند (جلوگیری از DNS rebinding و درخواست‌های مخفی از طرف سایت‌ها). کلیدهای API هم با AES-256-GCM رمز می‌شوند.
- **سازگاری با آپدیت‌ها**: با گزینهٔ auto-repair، بعد از آپدیت خودکار Antigravity پچ دوباره اعمال می‌شود.
- **`ara doctor`**: مشکل را پیدا می‌کند و راه حلش را می‌گوید.

## پیش‌نیازها

- ویندوز ۱۰ یا ۱۱
- نسخهٔ دسکتاپ [Antigravity](https://antigravity.google) (تست‌شده روی **2.36.0**). از Antigravity IDE 2.5 به بالا هم به‌صورت بتا پشتیبانی می‌شود.
- [Node.js](https://nodejs.org) نسخهٔ ۱۸ یا بالاتر (پیشنهاد: 20 LTS)

## نصب

**روش اول: فایل zip ریلیز (بدون نیاز به npm)**

۱. فایل `ara-antigravity-gateway-<version>-win.zip` را از بخش [Releases](https://github.com/parham7991/ara-antigravity-gateway/releases) دانلود کنید و هر جایی که خواستید از حالت فشرده خارج کنید.
۲. روی **`install.bat`** دوبار کلیک کنید.

**روش دوم: از سورس**

</div>

```bat
git clone https://github.com/parham7991/ara-antigravity-gateway.git
cd ara-antigravity-gateway
install.bat
```

<div dir="rtl">

در اجرای اول، `install.bat` بررسی می‌کند کدام رجیستری npm از شبکهٔ شما سریع‌تر جواب می‌دهد (رجیستری رسمی و چند میرور، از جمله میرورهای ایرانی لیارا، کارگدان و چابکان). بعد وابستگی‌ها را نصب می‌کند، پروژه را build می‌کند و نصب را انجام می‌دهد.

نصب‌کننده این کارها را انجام می‌دهد:

۱. فایل‌های گیت‌وی را در `%LOCALAPPDATA%\ARA\gateway` کپی می‌کند (بعد از نصب می‌توانید پوشهٔ دانلودشده را پاک کنید).
۲. Antigravity را می‌بندد.
۳. از `app.asar` و `language_server.exe` اصلی نسخهٔ پشتیبان می‌گیرد (`*.ara-orig`).
۴. آن‌ها را پچ می‌کند و قبل از جایگزینی، نتیجه را بررسی می‌کند.
۵. Antigravity را دوباره اجرا می‌کند.

بعد از نصب، آدرس **http://127.0.0.1:50999/dashboard** را باز کنید و یک مدل اضافه کنید. سپس در Antigravity همان مدل (یا **Auto (Smart Router)**) را انتخاب کنید.

### گزینه‌ها

</div>

```bat
install.bat --auto-repair      :: re-apply after Antigravity updates
install.bat --port 51000       :: use another port
install.bat --no-launch        :: don't start Antigravity at the end
install.bat --target ide       :: Antigravity IDE
```

<div dir="rtl">

## حذف

روی **`uninstall.bat`** دوبار کلیک کنید تا فایل‌های اصلی برگردانده شوند. با `--purge` نسخه‌های پشتیبان و فایل‌های گیت‌وی هم پاک می‌شوند. مدل‌های شما در `~/.ara` در هر حال حفظ می‌شوند.

## دستورها

فایل‌های `.bat` در واقع پوسته‌ای روی ابزار خط فرمان `ara` هستند. می‌توانید آن را مستقیم هم اجرا کنید: `node bin/ara.js <command>`

| دستور | کار |
|---|---|
| `install` | پچ Antigravity و نصب گیت‌وی |
| `uninstall [--purge]` | برگرداندن فایل‌های اصلی |
| `repair` | اعمال دوبارهٔ پچ بعد از آپدیت (اگر لازم نباشد کاری نمی‌کند) |
| `doctor [--json]` | عیب‌یابی |
| `start` / `stop` / `status` | اجرا، توقف یا بررسی وضعیت گیت‌وی به‌صورت دستی |
| `dashboard` | باز کردن داشبورد |
| `logs [-n 100]` | نمایش لاگ |

## استفاده از روتر

در لیست مدل‌ها **Auto (Smart Router)** را انتخاب کنید تا ARA برای هر درخواست بهترین مدل را انتخاب کند. برای اجبار یک انتخاب در یک پیام خاص:

</div>

```
#model:deepseek-chat      use this model
#:code                    prefer coding models
#:vision                  prefer vision models
```

<div dir="rtl">

## نحوهٔ کار

- در `dist/languageServer.js`، فلگ‌های آدرس API و Cloud Code مربوط به language server به گیت‌وی تغییر داده می‌شوند.
- به ابتدای `dist/main.js` یک بلوک کوچک اضافه می‌شود. این بلوک گیت‌وی را با Node اجرا می‌کند و PID برنامهٔ Antigravity را به آن می‌دهد، تا گیت‌وی با بسته شدن Antigravity خودش هم بسته شود.
- در `language_server.exe` یک آدرس Cloud Code ثابت وجود دارد. این آدرس با یک آدرس محلی هم‌طول جایگزین می‌شود و گیت‌وی بخش اضافهٔ آن را حذف می‌کند.

جزئیات بیشتر در [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) آمده است.

## مسیر فایل‌ها

| مسیر | توضیح |
|---|---|
| `%LOCALAPPDATA%\ARA\gateway` | فایل‌های نصب‌شدهٔ گیت‌وی |
| `%LOCALAPPDATA%\ARA\state.json` | وضعیت نصب (پورت، نسخه، گزینه‌ها) |
| `~/.ara/gateway/custom_models.json` | مدل‌های شما (کلیدها رمز شده‌اند) |
| `~/.ara/gateway/logs/gateway.log` | لاگ (هر ۵ مگابایت چرخش می‌کند) |
| `…\antigravity\resources\app.asar.ara-orig` | نسخهٔ پشتیبان آرشیو اصلی |

اگر قبلاً از ماد Jev AnityG استفاده کرده‌اید، مدل‌های شما از `~/.gemini/antigravity` در اولین اجرا خودکار منتقل می‌شوند.

## رفع مشکل

اول **`doctor.bat`** را اجرا کنید؛ تقریباً همهٔ مشکلات را تشخیص می‌دهد.

| مشکل | راه حل |
|---|---|
| بعد از آپدیت Antigravity مدل‌ها غیب شدند | دوباره `install.bat` را اجرا کنید، یا نصب را با `--auto-repair` انجام دهید |
| خطای `EPERM` یا `EBUSY` هنگام نصب | Antigravity را کامل ببندید (آیکون کنار ساعت را هم). ممکن است آنتی‌ویروس در حال اسکن پوشه باشد؛ کمی صبر کنید و دوباره امتحان کنید |
| `Port 50999 is used by …` | آن برنامه را ببندید یا از `install.bat --port 51000` استفاده کنید |
| `npm install` گیر می‌کند | از فایل zip ریلیز استفاده کنید، یا `ARA_NPM_REGISTRY` را روی رجیستری‌ای بگذارید که برایتان کار می‌کند |
| ورود به Antigravity یا Gemini کار نمی‌کند | مشکل از دسترسی به گوگل است، نه ARA. خروجی `doctor` نشان می‌دهد گوگل در دسترس هست یا نه |
| مقایسه با Antigravity بدون تغییر | قبل از اجرای برنامه `set ARA_GATEWAY_DISABLED=1` را بزنید، یا `uninstall.bat` را اجرا کنید |

## توسعه

</div>

```bash
npm install
npm run typecheck
npm test
npm run build
node bin/ara.js start
```

<div dir="rtl">

## قدردانی

ARA بر پایهٔ پروژهٔ [Jev AnityG-Mode](https://github.com/trytotest13/Jev-AnityG-Mode-Antigravity-Custom-Model) از trytotest13 (Apache-2.0) شروع شد و بخش زیادی از آن بازنویسی شده است. جزئیات در فایل [NOTICE](NOTICE).

## مجوز

[Apache-2.0](LICENSE) © 2026 ARA TM

این پروژه وابسته به گوگل نیست. «Antigravity» و «Gemini» علائم تجاری Google LLC هستند.

</div>
