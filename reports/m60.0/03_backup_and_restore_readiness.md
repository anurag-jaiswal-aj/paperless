# M60.0 — Backup & Restore Readiness (Agent C)

- **Coordinated Backup**: `backup.mjs` requires `server` `/api/health/ready` (200) and quiescence, capturing `mongo/<sourceDb>/*.bson`, `objects/`, `manifest.json`, and `BACKUP_COMPLETE.json`.
- **Migration Preservation**: `schema_migrations` and `migration_checkpoints` are inside `<sourceDb>` and are preserved by `mongorestore --drop` in `restore.mjs`.
- **Remote Replication**: MinIO defaults to `REMOTE_LOCK_MODE=conditional-put-only` (locks retained; `LOCK_CONFLICT` on `backupId` reuse).
- **Unvalidated**: Live production DR, zero-downtime upgrade/rollback, and AWS S3 `s3-if-match` conditional delete.
