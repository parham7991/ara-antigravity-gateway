# محافظت keyring با DPAPI در Windows

> این صفحه جایگزین یادداشت آزمایشی قبلی است. راهنمای کامل و به‌روز: [KEY-PROTECTION.fa.md](KEY-PROTECTION.fa.md).

در سورس main، **keyring جدید در ویندوز به‌طور پیش‌فرض با DPAPI و محدودهٔ `CurrentUser` محافظت می‌شود** (قالب فایل `dpapi1:`)؛ خود داده‌ها همچنان `ara1` (AES-256-GCM) هستند. `ARA_KEYRING_PROTECTION=plain` این رفتار را غیرفعال می‌کند. خطای DPAPI باعث توقف می‌شود، نه ساخت کلید جدید یا ذخیرهٔ plaintext. کلید Unified API جدید هم رمزشده (`ara1:`) ذخیره می‌شود.

**فایل موجود خودکار تبدیل نمی‌شود.** برای تبدیل keyring plaintext قدیمی، رمز کردن کلید Unified قدیمی و مهاجرت اعتبارنامه‌های Base64 نسخهٔ ۳.۷، گیت‌وی را متوقف و `ara keyring protect` را اجرا کنید. `ara keyring status` فقط قالب‌ها را نشان می‌دهد.

DPAPI به همان کاربر و پروفایل Windows وابسته است؛ از دست رفتن پروفایل می‌تواند بازیابی را ناممکن کند. در برابر بدافزار یا کد با دسترسی همان کاربر تضمینی نیست. دستور ثابت PowerShell از مسیر سیستم اجرا و کلید از stdin ارسال می‌شود؛ خروجی PowerShell در لاگ نوشته نمی‌شود. شاخه‌های DPAPI فقط در Windows CI اجرا شده‌اند، نه روی پروفایل واقعی کاربر. این قابلیت در ZIP منتشرشدهٔ v3.7.0 نیست. منبع: [Microsoft CryptProtectData](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata).
