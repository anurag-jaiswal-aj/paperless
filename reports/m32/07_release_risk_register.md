# M32 Release Risk Register

## Remaining Limitations & Risks

1. **Docker Level 4 (Live Backup/Restore Execution) Not Run:**
   - Real `backup.mjs` and `restore.mjs` runs against live MongoDB and MinIO containers remain outside M32 scope.
2. **Static Findings in `backup.mjs` / `restore.mjs` / `docker-compose.yml` (from Agent C):**
   - `mc alias set` is not configured in `backup/Dockerfile` or `docker-compose.yml`, and `backup` runs with `read_only: true` without a writable `HOME` or `MC_CONFIG_DIR`.
   - `docker-compose.yml` sets `BACKUP_DIR=/backup/spool` (the mounted volume root), which triggers `EXIT_CODES.DESTINATION_EXISTS` (`2`) in `backup.mjs` unless overridden to a non-existent subdirectory.
3. **Alpine `apk` Package Pinning Drift:**
   - `mongodb-tools=100.9.4-r5` and `minio-client=0.20240524.090849-r2` are pinned, while `alpine:3.20` (no `@sha256` digest) and `bash`/`curl`/`ca-certificates`/`tzdata`/`nodejs` float within `alpine:3.20`.
