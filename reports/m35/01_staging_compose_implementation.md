# M35 — Staging Compose Contract Implementation

## Summary
Updated the `backup` service in `docker-compose.staging.yml` to align with the staging compose contract.

## Changes in `docker-compose.staging.yml`
Under `services.backup.environment`:
1. Added `API_BASE_URL=http://server:5000`
2. Added `BACKUP_DIR=/backup/spool`
3. Added `MC_CONFIG_DIR=/tmp/mc-config`
4. Added `MINIO_ALIAS=${MINIO_ALIAS:-stagingminio}` and `MC_HOST_stagingminio=http://${S3_ACCESS_KEY_ID:-staging_minio_admin}:${S3_SECRET_ACCESS_KEY:-staging_minio_password}@minio:9000` so `mc` resolves the staging alias with an empty `--config-dir` without literal credentials.

## Consistency Verification
Verified `services.backup` in `docker-compose.staging.yml`:
- `user: "10001:10001"`
- `read_only: true`
- `tmpfs: - /tmp:mode=1777,size=128M`
- `volumes: - staging_backup_spool:/backup/spool`

## Validation
Ran `docker compose -f docker-compose.staging.yml config --quiet`, which exited with code `0` (no containers started).
