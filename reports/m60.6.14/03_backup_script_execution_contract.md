# M60.6.14 — Backup Script Execution Contract (Agent B)

- **Script**: `backup/scripts/backup.mjs` (`runBackup`)
- **Sequence**: `validateBackupConfig` → resolve `BACKUP_DIR` → `GET /api/health/ready` → `POST /api/admin/quiescence/acquire` → `POST /api/admin/quiescence/drain` → `mongodump` → `mc --config-dir <tmp> mirror --overwrite <MINIO_ALIAS>/<MINIO_BUCKET> <objectsDir>` → `buildManifest` (`manifest.json` + atomic `BACKUP_COMPLETE.json`) → `finally` (`rm mcConfigDir` + `POST /api/admin/quiescence/release`).
- **Required env**: `API_BASE_URL`, `MONGO_URI`, `MINIO_ALIAS`, `MINIO_BUCKET`, `BACKUP_DIR`, `MC_HOST_<MINIO_ALIAS>`, plus `BACKUP_INTERNAL_TOKEN` (sent as `Authorization: Bearer <token>`).
- **In-memory `MC_HOST_paperless`**: Still required because `mc` runs with an empty per-invocation `--config-dir`.
- **Expected exit code**: `0` (`EXIT_CODES.SUCCESS`).
