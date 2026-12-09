# Why antivirus or SmartScreen may flag ARA, and what to check

[فارسی](ANTIVIRUS.fa.md) · [Trust](TRUST.md) · [Signing plan](plans/part-7-signing-runbook.md)

Some antivirus products, Windows SmartScreen or browsers may warn about the ARA ZIP. A warning is not proof of malware, and the absence of a warning is not proof of safety. This page explains what in ARA looks suspicious to heuristics, and how to check the download yourself.

## What triggers heuristics

| ARA behaviour | Why heuristics care |
|---|---|
| **Unsigned** `.bat` launchers and JavaScript. ARA has no code-signing certificate. | Unknown publisher, no reputation. SmartScreen warns about new, rarely downloaded files even when they are signed. |
| The classic desktop installer **modifies files of another application** (Antigravity runtime files), with backups. | Patching another program is typical of tampering tools. It is also why Google's terms matter; see the warning in the README. |
| A **Startup-folder entry**: classic repair task, or the IDE-mode resident gateway. | Persistence is a common malware trait. `uninstall` removes it. |
| A **local HTTP server** on loopback that forwards prompts to providers you configure. | Proxy and traffic interception behaviour. |
| On main, **PowerShell** is called with a fixed command for Windows DPAPI key protection. | Script-host use is heavily scored. |
| Newly published ZIP with few downloads. | Low reputation. |

The [Enterprise Gateway mode](ENTERPRISE-GATEWAY.md) avoids the most suspicious item, patching another app, because it modifies no Antigravity file.

## Check the download yourself

1. Download only from the [GitHub releases page](https://github.com/parham7991/ara-antigravity-gateway/releases).
2. Compare the checksum with the release's `SHA256SUMS`:
   ```powershell
   Get-FileHash .\ara-antigravity-gateway-<version>-win.zip -Algorithm SHA256
   ```
   A checksum proves the bytes match what the release page lists. It does **not** prove who built them or that the code is safe.
3. Read the source for the version you use. The ZIP contains the JavaScript sources (`dist/`, `src/`) and scripts in plain text.
4. Optionally, scan the ZIP on a multi-engine scanner. Uploads to such services can be shared with third parties: do not upload files that contain your keys or data.

## If your antivirus flags it

- Do **not** disable your antivirus globally or add broad folder exclusions to make ARA run.
- If you have verified the checksum and still want to use ARA, report a false positive to the vendor, for example via the [Microsoft security intelligence submission portal](https://www.microsoft.com/en-us/wdsi/filesubmission). Include the version and SHA-256.
- If you have doubts, don't install. Use the [portable CLI](PORTABLE-CLI.md) or Enterprise Gateway mode from source, which do not patch anything.

## Code signing status

There is **no Authenticode signature** today, and no certificate has been purchased. Signing a ZIP or `.bat` files is not meaningful by itself; a signable installer format is needed first. Even an EV or OV signature does not remove SmartScreen warnings automatically, because reputation still has to build up. The preparation steps and their gates are in the [signing runbook](plans/part-7-signing-runbook.md). This page will be updated only when a signed artifact actually exists.
