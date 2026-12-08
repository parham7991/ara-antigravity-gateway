# Recovery and safe-operation notes / راهنمای بازیابی

These notes cover newer main source, not the published v3.7.0 ZIP. They are conservative manual guidance, not an automated restore or assurance against every failure. Secrets, settings, logs and backups may contain plaintext credentials: store copies privately and never post them publicly.

## If a model or phone edit is refused

1. Stop **all** Gateway instances and related clients; avoid cloud-sync/manual edits while reviewing. Do not delete files or retry writes to make an error disappear.
2. Make separate, private byte-for-byte copies of `custom_models.json`, `phone.json`, `keyring.key`, any backups and `.lock` / `.ara-tmp-*` files that exist in the configured ARA data directory. Include legacy locations if relevant. Check copies are readable and equal to their sources. A keyring and data encrypted with it are a matched set: do not substitute a random key or share either file.
3. Determine whether a lock is still owned by a running process. A crash can leave a stale lock; the software never automatically removes it. Only after independently verifying that **all** relevant writers have stopped and copying the evidence should a person review/removal of the specific `.lock`. If ownership cannot be determined, keep it and seek trusted local help. Never remove another process's live lock.
4. Malformed JSON, unknown top-level data, links, or an unreadable credential intentionally block edits. Retain original files. If a keyring is missing or corrupt, find a known matching backup; do not generate a replacement to decrypt old ciphertext. Unsupported old `enc:` credentials are not recoverable by this implementation. `fallback:` is reversible encoding, not encryption.
5. The experimental offline tools below support limited snapshot apply/rollback, but no complete multi-file transaction or power-loss guarantee is provided. Test any proposed restore on independent copies first. An older backup may discard subsequent changes. Do not overwrite the only copy of either current or backup data.

## IDE uninstall (newer main only)

If blocked because `jetski.cloudCodeUrl` still points to the Gateway, close the IDE, privately copy both current `settings.json` and `.ara-orig`, and compare their contents. Manually restore **only** the previous `jetski.cloudCodeUrl` value, or remove that field if it was absent originally; keep all unrelated later settings and comments. If the backup is missing or ambiguous, do not guess—retain the files and seek trusted local help. Retry uninstall after the targeted edit; newer main retains `.ara-orig`. An IDE or other external writer can still race your manual changes. Original installation and the old ZIP may rewrite full settings; no real device was exercised here.

## خلاصهٔ فارسی

فایل‌های مدل، Phone، keyring و بکاپ‌ها ممکن است حاوی رمز باشند؛ آن‌ها را عمومی نکنید. ابتدا همهٔ Gatewayها و برنامه‌های مرتبط را متوقف و از **همهٔ فایل‌های موجود** کپی خصوصی و قابل‌خواندن تهیه کنید. keyring و فایل رمز‌شده باید جفتِ هم باشند؛ کلید تصادفی، اطلاعات قدیمی را بازیابی نمی‌کند. قفل باقی‌مانده پس از crash را تنها بعد از اطمینان مستقل از توقف تمام نویسنده‌ها و کپی مدارک بررسی کنید؛ قفل فعال را حذف نکنید. برای حذف IDE در main جدید، فقط مقدار `jetski.cloudCodeUrl` را با مقایسهٔ بکاپ دستی برگردانید و بقیهٔ تنظیمات را حفظ کنید. این راهنما تضمین بازیابی، مهاجرت یا تحمل قطع برق نیست.

## Offline copy-only model migration (newer main)

After stopping all writers and building the project, the experimental command is:

```
node scripts/migrate-models-copy.cjs <models.json> <matching-keyring.key> <new-output-directory>
```

All three arguments are explicit. The output directory must not exist. Originals are never replaced by this command. It requires an existing matching keyring, refuses unreadable credentials and leaves incomplete output for inspection on failure. Its private output includes exact original model/key copies, transformed models and a completion manifest; **the original copy may contain plaintext credentials and the keyring is a secret**. Inspect and independently verify hashes/bytes and ensure the command completed successfully; explicit snapshot apply/rollback is described below. Avoid exposing these files or hashes. `enc:` is unsupported. See the migration design for limits and fault-test evidence. For Windows, inherited ACLs require independent review; mode bits alone do not prove privacy.

## IDE install (newer main)

The installer will not edit settings. Close the IDE and make a private copy of existing settings, then manually set only the `jetski.cloudCodeUrl` value shown by the installer and retry. Keep the previous value securely for uninstall. This is a patch/configuration path, **not** the separate ACP no-patch experiment. Neither the old released ZIP nor existing installations acquire these changes automatically.

## Runtime recovery

Newer deployments retain prior versions under unique `gateway.ara-prev-*` directories; a legacy `gateway.old` causes deployment to stop for review instead of deleting it. Do not delete recovery folders until their contents and the current runtime have been independently checked. A failed swap or rollback can leave both staged and old directories; stop all installers and preserve them for manual investigation. There is no tested power-loss durability guarantee.

## Experimental explicit offline apply and rollback (source build only)

These tools are **not** in the released v3.7.0 ZIP. First test on disposable copies. Stop all Gateway instances, IDEs and other writers, including sync services. Keep independent, private backups and the original keyring; never send them or logs to a public service. Run `npm ci` and `npm run build` in a trusted source checkout.

```text
node scripts/migrate-models-copy.cjs <models.json> <matching-keyring.key> <new-model-preparation-dir>
node scripts/apply-model-migration.cjs apply <new-model-preparation-dir> <models.json> <matching-keyring.key> --confirm
node scripts/apply-model-migration.cjs rollback <new-model-preparation-dir> <models.json> <matching-keyring.key> --confirm

node scripts/phone-migration.cjs prepare <phone.json> <matching-keyring.key> <new-phone-preparation-dir>
node scripts/phone-migration.cjs apply <new-phone-preparation-dir> <phone.json> <matching-keyring.key> --confirm
node scripts/phone-migration.cjs rollback <new-phone-preparation-dir> <phone.json> <matching-keyring.key> --confirm
```

Preparation requires a fresh directory and an existing valid key. `enc:` cannot be decoded; failures leave original inputs and may leave sensitive incomplete output without a manifest. These tools preserve unknown Phone fields during preparation, but that does **not** establish that runtime editing accepts them. On apply, the current file and keyring must exactly match the prepared originals; rollback requires exactly the prepared migrated bytes and the same keyring. **Later edits intentionally block rollback:** preserve all versions, do not overwrite later changes or invent a matching key. A private `.ara-recovery-*` directory retains previous file and keyring copies. Model and Phone are separate operations, not an atomic pair. Hashes detect accidental mismatches, not malicious alteration of both manifest and files. If no AES credential exists, the key's historical match cannot be verified. File permissions/Windows ACLs require independent verification. SIGKILL at selected staging and rename boundaries was tested with synthetic fixtures; power failure, all filesystems, ACLs and interference from external writers are not proven safe. If interrupted, stop all writers and preserve stages, recovery data and lock before reviewing; do not blindly rerun.

## Classic archive/binary recovery

The newer code retains prior archive pairs in `.ara-history-*`, refuses legacy `.ara-prev`/`.ara-new` stages and stages/validates copies. Binary replacement retains a previous copy and never overwrites an existing original backup. Interrupted multi-step installs can nevertheless leave mismatched live archive/unpacked/binary/runtime or settings; the archive pair is not atomically swapped. Do not launch after an incomplete operation. Preserve live, `.ara-orig`, `.ara-history-*`, `.ara-stage-*`, `.ara-prev`, `.ara-new`, `.ara-operation` and lock files for manual review against the exact app version. Real installations, full crash recovery, metadata/ACL preservation and power loss are not verified.

## مهاجرت و بازیابی آزمایشی — فارسی

دستورهای بالا فقط برای سورس جدیدِ buildشده‌اند و در ZIP منتشرشده نیستند. ابتدا روی کپی ساختگی امتحان کنید؛ همهٔ نویسنده‌ها را ببندید و از مدل، Phone و keyring جفت‌شده بکاپ خصوصی مستقل بگیرید. `prepare` فقط پوشهٔ تازه می‌سازد؛ `apply` و `rollback` با تأیید صریح و فقط هنگام تطابق دقیق بایت‌ها کار می‌کنند. ویرایش بعدی مانع rollback می‌شود تا دادهٔ جدید از بین نرود. خروجی و پوشهٔ بازیابی ممکن است رمز و کلید داشته باشند. عملیات مدل و Phone مستقل‌اند، تراکنش مشترک نیستند؛ `enc:` قدیمی پشتیبانی نمی‌شود و صحت کلید بدون دادهٔ AES اثبات نمی‌شود. در توقف یا خطا همهٔ فایل‌ها و قفل را نگه دارید؛ قفل فعال را حذف نکنید. Classic نیز مبادلهٔ اتمیک چندفایلی یا تحمل قطع برق را تضمین نمی‌کند.

## Interrupted Classic operation marker

Before Classic backup refresh/archive publication (and before uninstall publication), newer source creates and fsyncs a `.ara-operation` marker. A failure or process termination retains it; install, uninstall and auto-repair refuse to proceed while it exists. An uninstall preflight now verifies both archive and binary before changing the live archive. If the marker remains, do not launch the app or blindly retry: stop all relevant processes, copy the marker and all current/backup/staging/history files privately, and compare exact versions and archive/unpacked/binary state before manual recovery. Only after independent review should the specific stale marker be removed; never remove a live operation's marker. This mechanism detects some interruptions, it does not automatically roll back, coordinate old installers or guarantee directory metadata after power loss. Runtime deployment happens earlier and has separate recovery artifacts.

### نشانگر وقفهٔ Classic
در سورس جدید `.ara-operation` پیش از مراحل اصلی ساخته می‌شود؛ در خطا باقی می‌ماند و نصب، حذف و تعمیر مجدد را متوقف می‌کند. ابتدا برنامه را اجرا نکنید؛ تمام فایل‌های فعلی، بکاپ، مرحله‌بندی، history و نشانگر را خصوصی نگه دارید و وضعیت را بررسی کنید. این نشانگر rollback خودکار یا تضمین قطع برق نیست و نباید هنگام اجرای عملیات پاک شود.
