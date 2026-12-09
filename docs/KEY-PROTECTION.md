# API keys at rest and `ara keyring`

[فارسی](KEY-PROTECTION.fa.md) · [Trust](TRUST.md)

Applies to **v3.8.0 and later**. The older `v3.7.0` ZIP can still write reversible Base64 (`fallback:`) when encryption fails, and stores the Unified API key in plaintext. After moving to v3.8.0, `ara keyring protect` repairs files written by that release.

## Storage since v3.8.0

| Item | Format | Notes |
|---|---|---|
| Provider keys (`custom_models.json`) | `ara1:` AES-256-GCM | The data key is `keyring.key`. Failure to encrypt is an error; Base64 is never written. |
| `keyring.key` on Windows | `dpapi1:` (DPAPI CurrentUser) by default for **new** keyrings | `ARA_KEYRING_PROTECTION=plain` opts out. If DPAPI is unavailable, creation fails closed. |
| `keyring.key` on macOS/Linux | 32-byte key, owner-only file (0600) | No OS wrapper. |
| Unified API key | new keys: `ara1:` | Existing plaintext keys keep working until you migrate them. |
| Legacy `fallback:` / `enc:` | read-only | Read for compatibility; migrate them with `ara keyring protect`. |

## Migrate an existing installation

1. Stop every gateway: `ara stop`. `protect` refuses to run while a gateway answers on the port.
2. Check the current state. Only formats are printed, never secrets:
   ```sh
   ara keyring status
   ```
3. Migrate:
   ```sh
   ara keyring protect          # add --no-backup to skip the plaintext keyring recovery copy
   ```
   The steps run in this order, and each one verifies its result before replacing a file:
   1. **Legacy Base64 model credentials** are re-encrypted through the reviewed copy → verify → apply migration. If no keyring exists yet, which is typical after a v3.7 fallback, one is created first through the normal keystore (DPAPI on Windows). An existing keyring is never replaced. The command prints a private copy directory and a recovery file.
   2. **Windows only:** a plaintext keyring is wrapped with DPAPI. The original is kept as a recovery copy unless you pass `--no-backup`.
   3. **Unified API key:** a plaintext key is encrypted in place. The value is unchanged, so clients keep working.
4. Run `ara keyring status` again, then start the gateway and test one model.
5. The recovery and copy files can contain plaintext secrets. Once everything works, delete them deliberately.

Running `protect` a second time is safe: it reports "already encrypted" and changes nothing. A legacy phone token is reported separately and migrated with `scripts/phone-migration.cjs`.

## Tested

- `test/key-protection.test.ts`: Windows default selection, Unified key encrypt-in-place and fail-closed behaviour, and legacy migration without an existing keyring. That last test fails without the fix.
- `test/dpapi-keyring.test.ts` and the multi-process keyring and migration crash tests.
- A CLI smoke run on Linux with a temporary `ARA_HOME_OVERRIDE`: a v3.7-style `fallback:` credential plus a plaintext Unified key → `protect` exit 0. Both values decrypt to the originals and a second run is a no-op.
- The DPAPI branches only run on Windows (Windows CI). They have **not** been tested on a user's Windows profile.

## Limits

- DPAPI ties the keyring to the Windows user and profile. A lost profile, or restoring the files on another account, can make keys unrecoverable. Keep your provider keys elsewhere.
- None of this protects against malware or code running as the same user.
- Older builds cannot read a DPAPI keyring. Do not run v3.7 and main against the same data folder.
