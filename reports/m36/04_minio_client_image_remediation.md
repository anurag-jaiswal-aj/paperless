# M36.3.1 — MinIO Client Image Remediation

## 1. Root Cause
- Alpine's `minio-client=0.20240524.090849-r2` package installs the MinIO Client binary at `/usr/bin/mcli` (`-rwxr-xr-x 1 root root 28450824`, `RELEASE.2024-05-24T09-08-49Z`) rather than `mc`, causing `backup.mjs` to fail with `spawn mc ENOENT` (exit code `6`).

## 2. Dockerfile Remediation
- Updated `backup/Dockerfile` to verify `/usr/bin/mcli` is executable, create a compatibility symlink `/usr/local/bin/mc -> /usr/bin/mcli`, and run `mc --version` during image build:
  ```dockerfile
  test -x /usr/bin/mcli && \
  ln -s /usr/bin/mcli /usr/local/bin/mc && \
  mc --version
  ```

## 3. Image Build & Contract Verification
- **Command:** `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging build backup`
- **Exit Code:** `0` (`13.4s`, `paperless-backup:latest` built)
- **Preservation:**
  - `USER 10001:10001`, `read_only: true`, `/tmp` `tmpfs`, and `MC_CONFIG_DIR=/tmp/mc-config` remain unchanged.
  - All 6 staging containers remain in their previous states (not restarted or recreated).
  - `GET http://127.0.0.1:18080/api/health/ready`: **HTTP 200**.
  - Partial backup directory `backup-2026-12-01T15-31-08-310Z-34c9b12b` remains untouched.
  - `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
