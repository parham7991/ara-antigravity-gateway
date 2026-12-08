# Recovery and safe-operation notes / راهنمای بازیابی

These notes cover newer main source, not the published v3.7.0 ZIP. They are conservative manual guidance, not an automated restore or assurance against every failure. Secrets, settings, logs and backups may contain plaintext credentials: store copies privately and never post them publicly.

## If a model or phone edit is refused

1. Stop **all** Gateway instances and related clients; avoid cloud-sync/manual edits while reviewing. Do not delete files or retry writes to make an error disappear.
2. Make separate, private byte-for-byte copies of `custom_models.json`, `phone.json`, `keyring.key`, any backups and `.lock` / `.ara-tmp-*` files that exist in the configured ARA data directory. Include legacy locations if relevant. Check copies are readable and equal to their sources. A keyring and data encrypted with it are a matched set: do not substitute a random key or share either file.
3. Determine whether a lock is still owned by a running process. A crash can leave a stale lock; the software never automatically removes it. Only after independently verifying that **all** relevant writers have stopped and copying the evidence should a person review/removal of the specific `.lock`. If ownership cannot be determined, keep it and seek trusted local help. Never remove another process's live lock.
4. Malformed JSON, unknown top-level data, links, or an unreadable credential intentionally block edits. Retain original files. If a keyring is missing or corrupt, find a known matching backup; do not generate a replacement to decrypt old ciphertext. Unsupported old `enc:` credentials are not recoverable by this implementation. `fallback:` is reversible encoding, not encryption.
5. No automatic backup verification, migration, fsync, multi-file transaction or rollback is provided. Test any proposed restore on independent copies first. An older backup may discard subsequent changes. Do not overwrite the only copy of either current or backup data.

## IDE uninstall (newer main only)

If blocked because `jetski.cloudCodeUrl` still points to the Gateway, close the IDE, privately copy both current `settings.json` and `.ara-orig`, and compare their contents. Manually restore **only** the previous `jetski.cloudCodeUrl` value, or remove that field if it was absent originally; keep all unrelated later settings and comments. If the backup is missing or ambiguous, do not guess—retain the files and seek trusted local help. Retry uninstall after the targeted edit; newer main retains `.ara-orig`. An IDE or other external writer can still race your manual changes. Original installation and the old ZIP may rewrite full settings; no real device was exercised here.

## خلاصهٔ فارسی

فایل‌های مدل، Phone، keyring و بکاپ‌ها ممکن است حاوی رمز باشند؛ آن‌ها را عمومی نکنید. ابتدا همهٔ Gatewayها و برنامه‌های مرتبط را متوقف و از **همهٔ فایل‌های موجود** کپی خصوصی و قابل‌خواندن تهیه کنید. keyring و فایل رمز‌شده باید جفتِ هم باشند؛ کلید تصادفی، اطلاعات قدیمی را بازیابی نمی‌کند. قفل باقی‌مانده پس از crash را تنها بعد از اطمینان مستقل از توقف تمام نویسنده‌ها و کپی مدارک بررسی کنید؛ قفل فعال را حذف نکنید. برای حذف IDE در main جدید، فقط مقدار `jetski.cloudCodeUrl` را با مقایسهٔ بکاپ دستی برگردانید و بقیهٔ تنظیمات را حفظ کنید. این راهنما تضمین بازیابی، مهاجرت یا تحمل قطع برق نیست.
