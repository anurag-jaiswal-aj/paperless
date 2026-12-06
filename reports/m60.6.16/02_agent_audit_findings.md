# M60.6.16 — Agent Audit Findings

- **Backup script**: `backup/scripts/backup.mjs` requires `MC_HOST_paperless` in memory and `BACKUP_INTERNAL_TOKEN` for quiescence.
- **Source data**: `paperless_staging` (`1/1/3/1`) and MinIO `paperless-staging` (`0` objects) verified read-only.
