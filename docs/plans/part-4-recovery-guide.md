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

## Offline copy-only model migration (newer main)

After stopping all writers and building the project, the experimental command is:

```
node scripts/migrate-models-copy.cjs <models.json> <matching-keyring.key> <new-output-directory>
```

All three arguments are explicit. The output directory must not exist. Originals are never replaced by this command. It requires an existing matching keyring, refuses unreadable credentials and leaves incomplete output for inspection on failure. Its private output includes exact original model/key copies, transformed models and a completion manifest; **the original copy may contain plaintext credentials and the keyring is a secret**. Inspect and independently verify hashes/bytes and ensure the command completed successfully; no automatic apply or rollback is implemented. Avoid exposing these files or hashes. `enc:` is unsupported. See the migration design for limits and fault-test evidence. For Windows, inherited ACLs require independent review; mode bits alone do not prove privacy.

## IDE install (newer main)

The installer will not edit settings. Close the IDE and make a private copy of existing settings, then manually set only the `jetski.cloudCodeUrl` value shown by the installer and retry. Keep the previous value securely for uninstall. This is a patch/configuration path, **not** the separate ACP no-patch experiment. Neither the old released ZIP nor existing installations acquire these changes automatically.

## Runtime recovery

Newer deployments retain prior versions under unique `gateway.ara-prev-*` directories; a legacy `gateway.old` causes deployment to stop for review instead of deleting it. Do not delete recovery folders until their contents and the current runtime have been independently checked. A failed swap or rollback can leave both staged and old directories; stop all installers and preserve them for manual investigation. There is no tested power-loss durability guarantee.
