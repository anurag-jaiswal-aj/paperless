# M60.6.19 — Fresh Backup Invocation Plan

After explicit authorization, execute `/backup/scripts/backup.mjs` inside `paperless-backup-1` with `MINIO_BUCKET=paperless-staging` and `MC_HOST_paperless` derived in memory from `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` (never printed or persisted).
