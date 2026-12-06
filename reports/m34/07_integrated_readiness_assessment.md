# M34 Integrated Readiness Assessment

## Readiness Classification

**READY WITH LIMITATIONS** (for explicit live-execution approval)

## Key Gaps Identified Before Live Run

1. `docker-compose.staging.yml` is missing `MC_CONFIG_DIR=/tmp/mc-config`, `BACKUP_DIR=/backup/spool`, and `API_BASE_URL=http://server:5000` on `backup` (present in `docker-compose.yml`).
2. `backup.mjs` / `restore.mjs` use an empty per-invocation `--config-dir`, so live `mc` execution requires `MC_HOST_<alias>` (or equivalent) to resolve `MINIO_ALIAS`.
3. `restore.mjs` lacks `lstat`/`realpath` symlink containment checks in `validateTargetDirectory` / `verifyManifest`.
