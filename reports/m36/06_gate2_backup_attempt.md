# M36.3.3 — Gate 2 Authorized Staging Backup Attempt

## 1. Pre-Execution Checks
- `paperless-m34-staging-backup-1` running with `mc version RELEASE.2024-05-24T09-08-49Z`
- `/backup/spool/backup-m36-retry` absent (`DEST_CLEAR`)
- `/backup/spool/backup-2026-12-01T15-31-08-310Z-34c9b12b` present (`PARTIAL_PRESENT`)
- `GET http://127.0.0.1:18080/api/health/ready` -> **HTTP 200**
- `.env.m34-staging` (`0600`, git-ignored) and `PROJECT_CONTEXT_HANDOVER.md` SHA-256 unchanged.

## 2. Backup Execution
- **Command:** `docker exec -e MINIO_BUCKET=paperless-staging -e BACKUP_DIR=/backup/spool/backup-m36-retry paperless-m34-staging-backup-1 node /backup/scripts/backup.mjs`
- **Exit Code:** `0`
- **Status:** `Backup completed successfully at /backup/spool/backup-m36-retry (27 files).`

## 3. Artifact & Integrity Verification
- `manifest.json`: `27` files, **`0` SHA-256 mismatches**
- `BACKUP_COMPLETE.json`: `backupId: "backup-m36-retry"`, `completedAt: "2026-12-01T15:40:42.320Z"`, `manifestSha256: "1bd7af27a124c98690e37c9aca2ce7a92f7e5187e0edb49bb39fbadcfb02f5f6"`
- `mongo/`: `users.bson`, `forms.bson`, and `responses.bson` present
- `objects/m34-synthetic-upload.txt`: SHA-256 `8eff2d57d1c8ed8a449e9987ffafb78c27de97cbee3daa2b7339fc8f81000af0` (**MATCH**)
- **Secret Redaction:** No credentials, tokens, or connection strings in stdout/stderr.

## 4. Preservation
- No retry, restore, target provisioning, or cleanup occurred.
- `backup-2026-12-01T15-31-08-310Z-34c9b12b` remains untouched.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
