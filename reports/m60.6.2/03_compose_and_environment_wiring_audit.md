# M60.6.2 — Compose & Environment Wiring Audit

- `docker-compose.yml:236` forwards `MC_HOST_remoteminio=${MC_HOST_remoteminio:-}`.
- `paperless-backup-1` env var names: `MC_HOST_remoteminio`, `MINIO_ALIAS`, `MINIO_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_SECRET_ACCESS_KEY`.
- `MC_HOST_paperless` is absent.
