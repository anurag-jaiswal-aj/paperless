# M60.6.19 — Backup Runtime Configuration Audit

- `paperless-backup-1` has `MINIO_ALIAS=paperless`, `MINIO_BUCKET=paperless-staging`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `MONGO_URI`, `BACKUP_DIR=/backup/spool`, and `BACKUP_INTERNAL_TOKEN` (verified matching `paperless-server` in M60.6.15).
- In-memory `MC_HOST_paperless` derivation remains required at invocation.
