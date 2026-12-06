# M42 — Off-Host Backup Replication Foundation

## 1. M40 Architecture Decision & Rationale
- **Selected Target:** Separate-host S3-compatible / MinIO object store using `mc` (`minio-client`, already present in `backup/Dockerfile`), with `BACKUP_COMPLETE.json` uploaded **last** over HTTPS.

## 2. Workflow Architecture (`backup/scripts/replicate.mjs`)
- **State Model:** `BACKUP_COMPLETE` → `REPLICATION_PENDING` → `REPLICATING` → `REPLICATION_VERIFIED` (or `REPLICATION_FAILED`).
- **Pre-Replication Gate:** Runs `validateTargetDirectory` + `verifyManifest` (M39A `BACKUP_COMPLETE.json` + `manifestSha256` + per-file SHA-256 + symlink containment) before any `mc` command.
- **Conflict & Overwrite Protection:** Checks remote `BACKUP_COMPLETE.json`; if `manifestSha256` differs, fails closed with `DESTINATION_CONFLICT` (`6`).
- **Upload Ordering:** Uploads `mongo/`, `objects/`, and `manifest.json` first via `mc cp --recursive`, then `BACKUP_COMPLETE.json` last.
- **Independent Verification:** Reads back remote `BACKUP_COMPLETE.json` and `manifest.json` via `mc cat` and verifies `backupId` and `manifestSha256` match (`VERIFICATION_FAILED` = `7` on mismatch).
- **Security:** Validates `MC_HOST_<remoteAlias>` (`http:`/`https:`), redacts credentials (`redactSecrets`), isolates `mcConfigDir` (`0o700`) with `finally` cleanup, and treats source backups as read-only.

## 3. M41 Pruning Compatibility & Limitations
- `prune.mjs` was not modified. Future integration can gate `RETENTION_ELIGIBLE` on `REPLICATION_VERIFIED` status.
- **Limitation:** M42 tests use mocked `mc` commands and temporary directories; live off-host replication remains unexecuted and requires separate infrastructure authorization.
