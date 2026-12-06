# M34 Synthetic Dataset and Integrity Verification Plan

## 1. Synthetic Dataset Specification (Non-Production)

- **MongoDB (`paperless_staging`):**
  - `users`: 1 synthetic test user (`staging-verify@example.invalid`).
  - `forms`: 1 synthetic form (`M34 Staging Verification Form`) referencing the test user and containing a file-upload question.
  - `responses`: 1 synthetic response referencing the form and the uploaded MinIO object key.
- **MinIO (`paperless-staging` bucket):**
  - 1 deterministic synthetic file (`m34-synthetic-upload.txt`) with known byte size and pre-computed SHA-256 digest.

## 2. Integrity Comparison Method

1. **Pre-Backup Baseline:** Record exact document counts (`users`, `forms`, `responses`), record IDs, and the SHA-256 of `m34-synthetic-upload.txt`.
2. **Post-Backup Check:** Verify `manifest.json` lists both `mongo/` and `objects/` entries, `BACKUP_COMPLETE.json` matches `manifestSha256`, and no credentials appear in logs or `manifest.json`.
3. **Post-Restore Check (Separate Disposable Target):** Restore into a separate disposable database (`paperless_staging_restore`) and bucket (`paperless-staging-restore`), then compare restored document counts, IDs, object-key references, and the restored object's SHA-256 against the pre-backup baseline.
