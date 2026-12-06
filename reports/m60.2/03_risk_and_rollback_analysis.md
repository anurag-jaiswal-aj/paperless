# M60.2 — Risk & Rollback Analysis

- **Existing MinIO**: `paperless-minio-1` is already `Up (healthy)`; `docker compose --env-file .env.staging up -d` will leave it running untouched unless its config changed.
- **Volume Impact**: Named volumes (`paperless_staging_mongo_data`, `paperless_staging_minio_data`, `paperless_staging_backup_spool`) are preserved.
- **Rollback / Stop Procedure (if Gate 2 fails)**:
  - `docker compose --env-file .env.staging stop server client` (or `docker compose --env-file .env.staging down` without `-v` to preserve volumes).
