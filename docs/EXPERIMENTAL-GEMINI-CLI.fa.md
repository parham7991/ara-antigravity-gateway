# آزمایش مسیر Gemini بدون وصله — هنوز Enterprise نیست

این قابلیت **آزمایشی** در سورس جدید است، نه در ZIP منتشرشده. با دستور زیر گیت‌وی مستقل روی loopback شروع می‌شود و مسیرهای شناخته‌نشده به proxy عمومی Google فرستاده نمی‌شوند:

```sh
node bin/ara.js start --no-google-fallback --port 50999
```

این گزینه فقط fallback عمومی و مسیرهای discovery انتخاب‌شدهٔ Cloud Code / language server را محدود می‌کند. فهرست محلی `GET /v1beta/models` و درخواست‌های `generateContent`/`streamGenerateContent` برای مدل‌های تنظیم‌شده در fixture با provider ساختگی آزمایش شده‌اند. کلید ساختگی caller به آن provider ساختگی منتقل نشد. مسیر ناشناخته 404 می‌دهد. endpoint یک provider که خودتان تنظیم کرده‌اید، از جمله Google، همچنان می‌تواند محتوا را دریافت کند؛ این گزینه دیوار آتش یا محدودکنندهٔ همهٔ ارتباطات نیست. داشبورد و APIهای دیگر هنوز وجود دارند. فرآیند محلی هم‌کاربر ممکن است به سرویس دسترسی داشته باشد؛ TLS، احراز هویت عمومی و ایزوله‌سازی مستقر نشده‌اند.

این نتیجه **اتصال واقعی Antigravity CLI یا App**، picker، token counting، ابزارها، همهٔ شکل‌های SSE یا سازگاری provider را ثابت نمی‌کند. تنظیم خودکار حساب یا اپ انجام نمی‌شود. برای مطالعه، [مستندات رسمی ورود CLI و Gemini API](https://antigravity.google/docs/install/) و [راهنمای Enterprise](https://docs.cloud.google.com/gemini/enterprise/docs/ai-developer-tools/connect-enterprise-gateway) را ببینید؛ محتوای بازیابی‌شده ممکن است تاریخ‌هایی پس از تاریخ مبنای این نشست داشته باشد. راهنمای Enterprise، HTTPS، تنظیمات سازمانی، نسخه و الزامات دسترسی دارد؛ ARA در این آزمایش آن قرارداد کامل، bearer، attribution یا telemetry را پیاده‌سازی نکرده و «Enterprise-ready» نیست. قوانین و هزینه‌ها باید مستقل بررسی شوند.

پیش از استفادهٔ واقعی، اجرای نسخه‌دار CLI اصلی بدون patch در محیط موقت، انتخاب مدل، جریان کامل، احراز و خطاها، امنیت ورودی، credential، billing و شرایط ارائه‌دهنده باید جداگانه بررسی شوند. هیچ حساب یا فایل تنظیمات شخصی در این آزمایش تغییر نکرده است.
