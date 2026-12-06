# M34 Staging Execution Runbook (Proposed — Not Executed)

> [!IMPORTANT]
> All steps below require explicit user authorization before execution.

## 1. Isolated Staging Contract
- **Compose Project:** `-p paperless-m34-staging`
- **Env File:** `--env-file .env.m34-staging` (never auto-load `.env`)
- **Host Port:** `STAGING_PORT=18080` (avoids `8080` collision)
- **Backup Env:** `API_BASE_URL=http://server:5000`, `BACKUP_DIR=/backup/spool`, `MC_CONFIG_DIR=/tmp/mc-config`, `MC_HOST_<alias>=...`

## 2. Backup Verification Sequence
1. **[APPROVAL GATE 1]** Start disposable staging stack (`docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging up -d`).
2. Verify `mongo`, `minio`, and `server` (`/api/health/ready`) readiness.
3. Seed synthetic dataset (Section 1 of `04_synthetic_dataset_and_integrity_plan.md`) and record baseline hashes/counts.
4. **[APPROVAL GATE 2]** Execute `node /backup/scripts/backup.mjs` inside `backup` container.
5. Verify `manifest.json`, `BACKUP_COMPLETE.json`, `mongo/`, `objects/`, and secret-free logs.

## 3. Restore Verification Sequence
1. **[APPROVAL GATE 3]** Provision disposable restore targets (`paperless_staging_restore` DB, `paperless-staging-restore` bucket).
2. **[APPROVAL GATE 4]** Execute `node /backup/scripts/restore.mjs --confirm-restore=YES --target-dir=/backup/spool/<backup-id> --target-mongo-uri=... --target-s3-bucket=paperless-staging-restore`.
3. Compare restored records and object SHA-256 against pre-backup baseline; confirm source DB/bucket untouched.
