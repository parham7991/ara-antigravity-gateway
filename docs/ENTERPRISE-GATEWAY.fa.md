# حالت Enterprise Gateway (آزمایشی) — آنتی‌گرویتی بدون وصله

[English](ENTERPRISE-GATEWAY.md) · [اعتماد](TRUST.fa.md) · [CLI قابل‌حمل](PORTABLE-CLI.fa.md)

گوگل برای آنتی‌گرویتی تنظیمی به نام **Enterprise Gateway** مستند کرده است: کلاینت درخواست‌های مدل را به‌جای backend گوگل به endpoint تحت کنترل سازمان می‌فرستد ([راهنمای اتصال](https://docs.cloud.google.com/gemini/enterprise/docs/ai-developer-tools/connect-enterprise-gateway)، [راهنمای استقرار](https://docs.cloud.google.com/gemini/enterprise/docs/ai-developer-tools/deploy-enterprise-gateway)). ARA main می‌تواند روی سیستم خودتان همان endpoint باشد. **هیچ فایلی از آنتی‌گرویتی تغییر نمی‌کند**؛ این جایگزین بلندمدت نصاب وصله‌کنندهٔ دسکتاپ است.

> **وضعیت: آزمایشی، فقط در سورس main (نه در ZIP منتشرشدهٔ v3.7.0).** فقط با CLI رسمی آنتی‌گرویتی `agy` 1.5.27 روی لینوکس x64 و یک provider ساختگی محلی تأیید شده است. اپ آنتی‌گرویتی، IDE، ویندوز و مک **تأیید نشده‌اند**. حالت gateway قابلیت Gemini Enterprise است؛ پیش از استفاده مجوز سازمان و شرایط ارائه‌دهنده را بررسی کنید.

## ARA در این حالت چه می‌کند

| بخش | رفتار |
|---|---|
| `ara start --enterprise-gateway` | پروتکل Gemini (`genai`) را سرو می‌کند: `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` و `generateContent` و `GET /v1beta/models`. |
| احراز هویت | هر مسیر Gemini به `Authorization: Bearer <کلید یکپارچهٔ ARA>` نیاز دارد. کلید نبود یا اشتباه بود → `401 UNAUTHENTICATED`. |
| بدون بازگشت به گوگل | `--no-google-fallback` را هم فعال می‌کند: مسیر ناشناخته 404 می‌گیرد و هرگز به گوگل proxy نمی‌شود. |
| جداسازی کلید | کلید bearer فراخواننده منتقل **نمی‌شود**؛ provider فقط کلید خودش را می‌بیند. |
| `ara enterprise-config` | فایل‌های تنظیم کلاینت را می‌سازد (پایین). |

## ۱. اجرای گیت‌وی

```sh
git clone https://github.com/parham7991/ara-antigravity-gateway
cd ara-antigravity-gateway && npm ci && npm run build
node bin/ara.js start --enterprise-gateway --port 50999
```

اول دست‌کم یک مدل در داشبورد (`http://127.0.0.1:50999/dashboard`) اضافه کنید؛ شناسهٔ مدل‌های مرحلهٔ ۲ از همین فهرست برداشته می‌شود.

## ۲. ساخت فایل‌های کلاینت

```sh
node bin/ara.js enterprise-config --out ./ara-enterprise-gateway --port 50999
```

| فایل | مجوز | محتوا |
|---|---|---|
| `admin_settings.json` | 0644 | `gateway.enabled/url/wireProtocol/customHeaders` و `models.defaultModelId/list`. **بدون کلید.** |
| `gateway.env` | 0600 | `AGY_LLM_GATEWAY_URL`، `AGY_LLM_GATEWAY_API_KEY` (کلید یکپارچهٔ شما)، `AGY_LLM_GATEWAY_WIRE_PROTOCOL=genai`، `AGY_LLM_GATEWAY_MODELS`. |
| `gateway.cmd` | 0600 | همان متغیرها برای `cmd` ویندوز. |
| `IMPORT-MODELS.md` | 0644 | مراحل «Import Gateway Models» پایین، با پورت و مدل‌های شما. |

`gateway.env` و `gateway.cmd` رمز دارند: commit، اشتراک یا paste نکنید.

## ۳. وارد کردن مدل‌های Gateway در آنتی‌گرویتی

**یکی** از این دو روش:

- **برای یک شل یا CI:** `source ara-enterprise-gateway/gateway.env` (ویندوز: `call gateway.cmd`) و بعد `agy`.
- **برای کل سیستم (مدیر):** `admin_settings.json` را *قابل‌خواندن برای کاربران* نصب کنید و کلید را همچنان با `AGY_LLM_GATEWAY_API_KEY` بدهید، چون فایل مدیر عمداً کلید ندارد.
  - لینوکس: `sudo install -d -m 755 /etc/antigravity && sudo install -m 644 admin_settings.json /etc/antigravity/`
  - مک: `/Library/Application Support/Antigravity/admin_settings.json`
  - ویندوز: `%ProgramData%\Antigravity\admin_settings.json`

طبق مستندات گوگل، `admin_settings.json` بر متغیرهای محیطی و آن‌ها بر تنظیمات کاربر اولویت دارند. گزارش شده فایلی که فقط root بخواند باعث بازگشت بی‌صدا به فهرست عادی مدل‌ها می‌شود؛ از مجوز 644 استفاده کنید.

بررسی: `agy -p "hello" --model <id>` باید از مدل شما پاسخ دهد و لاگ ARA `Routing models/<id> to …` را نشان دهد. برای برگشت، فایل را حذف یا متغیرها را unset کنید؛ آنتی‌گرویتی به ورود عادی برمی‌گردد.

## رفع اشکال

| نشانه | علت |
|---|---|
| `UNAUTHENTICATED (code 401)` | `AGY_LLM_GATEWAY_API_KEY` اشتباه یا خالی است؛ با `enterprise-config` دوباره بسازید. |
| 404 / مدل شناخته نشد | شناسهٔ مدل در ARA تنظیم نشده یا در `AGY_LLM_GATEWAY_MODELS` نیست. |
| درخواست ورود | `AGY_LLM_GATEWAY_URL` در آن پردازه تنظیم نشده یا فایل مدیر خوانا نیست. |
| خطای x509 | فقط برای gateway با HTTPS؛ `AGY_LLM_GATEWAY_CA_CERT` را تنظیم کنید. |

راهنمای گوگل آدرس HTTPS را توصیف می‌کند. در آزمایش ضبط‌شده `agy` 1.5.27 آدرس `http://127.0.0.1` را روی loopback پذیرفت؛ نسخه‌های دیگر ممکن است نپذیرند. ARA خودش TLS ندارد. اگر HTTPS لازم دارید، یک reverse proxy تحت کنترل خودتان جلوی آن بگذارید و بدون آن هرگز گیت‌وی را بیرون از loopback در دسترس نگذارید.

## شواهد (۲۰۲۶-۱۲-۰۹، fixture)

باینری رسمی `agy` 1.5.27 لینوکس از مانیفست نصاب گوگل دانلود و با `sha512` تأیید شد. کل اجرا در network namespace فقط-loopback و با `HOME` موقت بود. زنجیره: `agy --print 'hello fixture' --model smoke` → ARA main با `--enterprise-gateway` → provider ساختگی محلی به سبک OpenAI.

- کلید درست: کد خروج ۰ و چاپ `fixture-pong`. لاگ ARA: `Routing models/smoke to openai (isStream: true)` و `first token 18 ms`.
- کلید اشتباه: کد خروج ۳ و `UNAUTHENTICATED (code 401): Invalid or missing ARA gateway API key.`
- provider فقط `Bearer fake-provider` را دید؛ کلید گیت‌وی منتقل نشد.
- خودکار: `test/enterprise-gateway.e2e.test.ts` (۷ تست). تأیید شد که تست احراز با غیرفعال‌کردن دروازه شکست می‌خورد.

[ضبط ۹۰ ثانیه‌ای با زیرنویس](../site/assets/video/first-reply-90s.webm) از همین اجرا روی سایت هست.

**ثابت نشده:** اپ یا IDE آنتی‌گرویتی («Connected: Enterprise Gateway»)، کلاینت‌های ACP، ویندوز، مک، provider واقعی، ابزارها و حلقهٔ agent، شمارش توکن، TLS، telemetry، مجوز یا صورت‌حساب. خروج از بتا و پیش‌فرض‌شدن این مسیر در نصاب، به همین آزمون‌های روی سیستم تمیز نیاز دارد؛ ماتریس در [ENGINE-COMPATIBILITY.fa.md](ENGINE-COMPATIBILITY.fa.md) است.
