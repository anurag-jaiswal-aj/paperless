# M60.8.2 — Staging Compose Reconciliation

- Added `INDEX_MANAGEMENT_MODE=${INDEX_MANAGEMENT_MODE:-legacy}` and `SCHEMA_COMPATIBILITY_MODE=${SCHEMA_COMPATIBILITY_MODE:-legacy}` to `server.environment` in `docker-compose.staging.yml`.
- Connected `paperless-server-staging` to `paperless_backend-network` so it reaches `paperless-mongo-1` and `paperless-minio-1` without recreating dependencies.
