# Keystore fail-closed and migration — design, not implemented

## Why this is a blocker

The existing `src/platform/keystore.ts` can write `fallback:<base64>` when AES/keyring access fails, and `loadKey()` can regenerate an existing unreadable/malformed keyring. `loadCustomModels()` also attempts an automatic plaintext migration using a best-effort backup and a direct write. Model load failures return an empty list, and later dashboard writes can act on that incomplete view; the phone settings have a separate encrypted token path. A blanket replacement of the fallback without auditing all these paths could lose credentials or make existing installs unusable.

An experimental local implementation was **not retained**: review found that simply adding exclusive locks around the final write did not prevent a stale read from overwriting another process's update, and separate phone/model writers and missing keyring cases were not yet covered. No user data or production configuration was touched.

## Required contract before implementation

1. **Read:** decrypt existing `ara1` only with an existing validated key, without silently generating a new one; read historic `fallback:` and plaintext, preserve opaque `enc:` bytes where unsupported; never treat a decryption-failure sentinel as a credential to encrypt. Failures must not become an empty writable model list. Phone token and dashboard edits need the same guarantees.
2. **New writes:** when encryption or keyring access fails, return a clear error without writing a new reversible credential. Existing data must stay byte-for-byte intact. Empty/`none` semantics need explicit tests.
3. **Key creation:** never overwrite a malformed, inaccessible or already-existing keyring. Concurrent creators must converge on one fully written key and safely handle publication failure, power loss, partial writes, filesystems without hard-link support and Windows ACL limitations. Avoid creating a new key when existing ciphertext requires a missing original keyring. A missing parent, permissions, invalid key and race must all fail safely.
4. **Explicit migration:** first inspect a consistent snapshot; lock before read-modify-write or verify the original version under the lock, across processes. Decode every entry without dropping invalid/unknown records; abort on any unreadable key unless there is an explicit non-destructive recovery path. Preserve additional/unknown fields. Keep a private, byte-verified backup of original models and keyring; report the backup may contain plaintext. Do not publish partial state. Persist staged files and use supported atomic rename semantics, retaining recovery artifacts after every failed step. Avoid advertising complete crash durability without filesystem-specific evidence.
5. **Rollback:** document restore of a matched keyring and model backup as a pair; preserve later edits, verify integrity/version and never overwrite the only copy. Protect backup permissions and make deletion explicit. Handle stale locks safely after process crash; do not remove another running process's lock based on guesses.
6. **Required tests:** old fallback/enc/plaintext/ara1 fixtures; missing/corrupt/inaccessible keyring; encryption, backup, fsync, disk-full and rename faults; crash boundaries; two process creation and concurrent model edits; phone token failure; exact bytes before/after failed migration; rollback from each stage; Linux and Windows CI. Use synthetic secrets only.

## Current position

No keystore implementation or migration has been changed by this design. Existing warnings for main and `v3.7.0` remain accurate. Completion of Part 4 is blocked until the contract above has an implementation, fault tests and review. No independent audit or security guarantee is implied.
