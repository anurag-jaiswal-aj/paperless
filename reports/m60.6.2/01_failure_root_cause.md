# M60.6.2 — Failure Root Cause

- `backup/scripts/backup.mjs:95` requires `MC_HOST_${minioAlias}` (`MC_HOST_paperless` when `MINIO_ALIAS=paperless`).
- `paperless-backup-1` has `MINIO_ALIAS`, `MINIO_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, and `MC_HOST_remoteminio`, but **does not have `MC_HOST_paperless`**.
- `docker-compose.yml:236` only forwards `MC_HOST_remoteminio=${MC_HOST_remoteminio:-}`.
- The failure occurs at startup validation in `backup.mjs` before any MongoDB or MinIO capture begins.
