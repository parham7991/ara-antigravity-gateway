# آزمایش مسیر Gemini بدون وصله — هنوز Enterprise نیست

این قابلیت **آزمایشی** در سورس جدید است، نه در ZIP منتشرشده. با دستور زیر گیت‌وی مستقل روی loopback شروع می‌شود و مسیرهای شناخته‌نشده به proxy عمومی Google فرستاده نمی‌شوند:

```sh
node bin/ara.js start --no-google-fallback --port 50999
```

این گزینه فقط fallback عمومی و مسیرهای discovery انتخاب‌شدهٔ Cloud Code / language server را محدود می‌کند. فهرست محلی `GET /v1beta/models` و درخواست‌های `generateContent`/`streamGenerateContent` برای مدل‌های تنظیم‌شده در fixture با provider ساختگی آزمایش شده‌اند. کلید ساختگی caller به آن provider ساختگی منتقل نشد. مسیر ناشناخته 404 می‌دهد. endpoint یک provider که خودتان تنظیم کرده‌اید، از جمله Google، همچنان می‌تواند محتوا را دریافت کند؛ این گزینه دیوار آتش یا محدودکنندهٔ همهٔ ارتباطات نیست. داشبورد و APIهای دیگر هنوز وجود دارند. فرآیند محلی هم‌کاربر ممکن است به سرویس دسترسی داشته باشد؛ TLS، احراز هویت عمومی و ایزوله‌سازی مستقر نشده‌اند.

این نتیجه **اتصال واقعی Antigravity CLI یا App**، picker، token counting، ابزارها، همهٔ شکل‌های SSE یا سازگاری provider را ثابت نمی‌کند. تنظیم خودکار حساب یا اپ انجام نمی‌شود. برای مطالعه، [مستندات رسمی ورود CLI و Gemini API](https://antigravity.google/docs/install/) و [راهنمای Enterprise](https://docs.cloud.google.com/gemini/enterprise/docs/ai-developer-tools/connect-enterprise-gateway) را ببینید؛ محتوای بازیابی‌شده ممکن است تاریخ‌هایی پس از تاریخ مبنای این نشست داشته باشد. راهنمای Enterprise، HTTPS، تنظیمات سازمانی، نسخه و الزامات دسترسی دارد؛ ARA در این آزمایش آن قرارداد کامل، bearer، attribution یا telemetry را پیاده‌سازی نکرده و «Enterprise-ready» نیست. قوانین و هزینه‌ها باید مستقل بررسی شوند.

پیش از استفادهٔ واقعی، اجرای نسخه‌دار CLI اصلی بدون patch در محیط موقت، انتخاب مدل، جریان کامل، احراز و خطاها، امنیت ورودی، credential، billing و شرایط ارائه‌دهنده باید جداگانه بررسی شوند. هیچ حساب یا فایل تنظیمات شخصی در این آزمایش تغییر نکرده است.

## آزمایش با CLI واقعی (۲۰۲۶-۱۲-۰۹)

این حالت با **باینری رسمی Antigravity CLI (`agy`) نسخهٔ ۱.۵.۲۷** نیز آزمایش شد: فایل از مسیر مانیفست رسمی نصب‌کنندهٔ گوگل دانلود و `sha512` مانیفست با `sha512sum -c` تأیید شد. کل اجرا داخل یک network namespace تازه فقط با loopback بود؛ یعنی هیچ فرایندی به اینترنت دسترسی نداشت و `HOME` CLI به پوشهٔ موقت اشاره می‌کرد؛ هیچ حساب یا تنظیمات واقعی خوانده یا نوشته نشد. مسیر: `agy --print` با `modelProvider=gemini`، `GEMINI_API_KEY` ساختگی و `GOOGLE_GEMINI_BASE_URL` (متغیر مستند endpoint سفارشی) → یک proxy ثبت‌کننده → گیت‌وی ARA با `--no-google-fallback` → یک provider ساختگی محلی.

نتیجه: CLI با **کد خروج ۰** پاسخ `fixture-pong` را چاپ کرد؛ دقیقاً **یک** درخواست `POST /v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse` ارسال شد (بدون حلقهٔ retry)؛ گیت‌وی با SSE استاندارد Gemini (سطح بالای `candidates`، بدون پوشش Cloud Code) پاسخ داد؛ provider فقط `Bearer` کلید پیکربندی‌شدهٔ خودش را دید و `x-goog-api-key` caller منتقل نشد. پیش از این، پاسخِ درون پوشش `{"response":…}` باعث می‌شد SDK خالی ببیند و درخواست را تکرار کند؛ اصلاح با تست fail-first در `test/no-google-fallback.e2e.test.ts` انجام شد و مسیرهای `/v1internal` پوشش قبلی را حفظ می‌کنند. شواهد کامل (نسخه، هش، لاگ‌ها، محدودیت‌ها) در فایل `cli-probe-evidence.md` در همین workspace ثبت است.

این آزمایش همچنان **اتصال Enterprise یا App/IDE نیست**: upstream فقط یک provider ساختگی محلی بود؛ احراز هویت bearer/سرویس‌حساب، TLS، telemetry، entitlement و billing واقعی Google وجود نداشت؛ `agy models` فهرست داخلی خود CLI را چاپ کرد و به base URL وصل نشد؛ ابزارها، token counting، session چندمرحله‌ای، ویندوز/macOS و حساب واقعی تست نشدند. نتیجه فقط برای همین نسخه CLI، همین پلتفرم و همین پیکربندی معتبر است.
