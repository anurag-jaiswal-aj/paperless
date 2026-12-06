# M49.2 — Staging Resource Inventory (Gate 2)

- **Compose File:** `docker-compose.staging.yml` (`--env-file .env.m34-staging`)
- **Services Started:** `minio` (`paperless-minio-1`), `minio-init` (`paperless-minio-init-1`)
- **Named Volume Preserved:** `paperless_staging_minio_data`
- **Network Created:** `paperless_staging-backend-network` (bridge)
- **No Unrelated Services Started:** `mongo`, `server`, `client`, and `backup` were not started.
