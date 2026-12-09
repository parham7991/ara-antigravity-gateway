# CLI مستقل مک و لینوکس — آزمایشی، از سورس

این مسیر **گیت‌وی محلی مستقل** است؛ نصاب دسکتاپ، برنامهٔ macOS یا اتصال تأییدشده به Antigravity نیست. مدل را خودکار به picker اضافه نمی‌کند و client را تنظیم نمی‌کند. فرمان‌های وصلهٔ `install`، `uninstall` و `repair` فقط برای Windows هستند و روی مک/لینوکس متوقف می‌شوند. کارکرد با هر client باید جداگانه ثابت شود؛ هیچ ادعایی دربارهٔ نصب واقعی Antigravity، provider، امضا یا notarization وجود ندارد.

## ساخت و اجرا از مخزن بررسی‌شده

Git، Node (برای ساخت Node 20 یا 22 پیشنهاد می‌شود)، npm و اینترنت برای دریافت وابستگی‌ها لازم‌اند. این پروژه مستقل از گوگل است:

```sh
git clone https://github.com/parham7991/ara-antigravity-gateway.git
cd ara-antigravity-gateway
npm ci
npm run build
node bin/ara.js version
node bin/ara.js start --port 50999
```

ترمینال را باز نگه دارید؛ داشبورد روی همان دستگاه در `http://127.0.0.1:50999/dashboard` است. در ترمینال دیگری از همان پوشه:

```sh
node bin/ara.js status --port 50999
node bin/ara.js stop --port 50999
```

یا با Ctrl+C برنامهٔ foreground را متوقف کنید. پورت آزاد انتخاب کنید و فرایند نامرتبط را نبندید. پروتکل health/shutdown هویت فرایند محلی بدخواه را اثبات نمی‌کند؛ سرویس را روی شبکهٔ نامطمئن در دسترس نگذارید.

## اتصال CLI آنتی‌گرویتی (حالت Enterprise Gateway، آزمایشی)

گیت‌وی مستقل می‌تواند از طریق تنظیمات مستند Enterprise Gateway گوگل به CLI رسمی آنتی‌گرویتی (`agy`) سرویس بدهد، بدون تغییر در آنتی‌گرویتی:

```sh
node bin/ara.js start --enterprise-gateway --port 50999      # ترمینال ۱
node bin/ara.js enterprise-config --out ./ara-enterprise-gateway --port 50999
source ./ara-enterprise-gateway/gateway.env && agy -p "hello" --model <شناسهٔ-مدل>
```

این مسیر فقط با `agy` 1.5.27 روی لینوکس x64 و provider ساختگی محلی تأیید شده؛ مک و اپ/IDE آنتی‌گرویتی تأیید نشده‌اند. مراحل کامل و محدودیت‌ها: [Enterprise Gateway](ENTERPRISE-GATEWAY.fa.md).

## فایل انتشار

انتشارها از v3.8.0 به بعد فایل `ara-antigravity-gateway-<version>-cli-experimental.tgz` را همراه با `SHA256SUMS` دارند ([v3.8.0](https://github.com/parham7991/ara-antigravity-gateway/releases/tag/v3.8.0)). این همان tarball npm بخش بعد است که در CI آزمون دود (smoke) می‌شود و در رجیستری npm منتشر **نمی‌شود**. v3.7.0 و نسخه‌های قدیمی‌تر این فایل را ندارند. بعد از بررسی checksum با `npx --package=./<file>.tgz ara version` نصب کنید.

## بستهٔ محلی npx (منتشر نشده)

پس از ساخت، `npm pack` یک tarball محلی می‌سازد که وابستگی‌های runtime را داخل خود ندارد. مسیر مطلق و نام واقعی چاپ‌شده را جایگزین کنید:

```sh
npm pack
npm_config_ignore_scripts=true npx --yes --package="/absolute/path/to/ara-antigravity-gateway-3.8.0.tgz" ara version
npm_config_ignore_scripts=true npx --yes --package="/absolute/path/to/ara-antigravity-gateway-3.8.0.tgz" ara start --port 50999
```

`npx` ممکن است وابستگی‌ها را از npm دریافت و cache کند. پیش از استفاده بسته و وابستگی‌ها را بررسی کنید. نام بستهٔ عمومی در npm برای این سورس ادعا نمی‌شود. نسخهٔ داخل نام فایل متادیتای بسته است و به معنی وجود انتشار منتشرشدهٔ متناظر نیست. این بسته امضای باینری ندارد.

## داده، هزینه و حذف

تنظیمات، گزارش‌ها و کلیدها به‌طور پیش‌فرض در `~/.ara/gateway` هستند؛ شروع می‌تواند تنظیمات legacy موجود در `~/.gemini/antigravity` را در نبود فایل متناظر وارد کند. پیش از اجرا یا حذف، پشتیبان بگیرید و داده‌ها را بررسی کنید. provider ابری محتوای درخواست را دریافت می‌کند و ممکن است هزینه داشته باشد؛ تست provider نیز درخواست واقعی است. رمزنگاری با کلید محلی در برابر بدافزار با دسترسی همان کاربر محافظت نمی‌کند ؛ در main کلید Unified رمزشده ذخیره می‌شود و کلید متن سادهٔ قدیمی با `ara keyring protect` مهاجرت می‌کند ([محافظت کلیدها](KEY-PROTECTION.fa.md)). کلید و لاگ بررسی‌نشده را منتشر نکنید.

ابتدا گیت‌وی را متوقف کنید. حذف پوشهٔ سورس یا tarball، داده‌های `~/.ara/gateway`، cache npm یا داده‌های قدیمی را پاک نمی‌کند. فقط پس از بررسی و پشتیبان‌گیری، در صورت تمایل آن‌ها را جداگانه حذف کنید. حذف خودکار برای حالت مستقل وجود ندارد و از uninstall وصلهٔ Windows روی مک/لینوکس استفاده نکنید.
