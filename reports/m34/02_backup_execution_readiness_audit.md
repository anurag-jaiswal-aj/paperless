# M34 Backup Execution Readiness Audit

- **Readiness & Quiescence:** `backup/scripts/backup.mjs` validates config (`EXIT_CODES.INVALID_CONFIG = 1`), checks `GET /api/health/ready` (`HEALTH_CHECK_FAILED = 3`), acquires quiescence (`POST /api/admin/quiescence/acquire`), drains (`POST /api/admin/quiescence/drain`), and releases in `finally`.
- **`BACKUP_DIR` Lifecycle:** Missing dir -> uses `BACKUP_DIR` directly; existing empty dir (e.g. `/backup/spool`) -> creates `backup-<timestamp>-<uuid8>`; existing non-empty dir -> fails with `DESTINATION_EXISTS` (`2`).
- **`mc` Config Isolation:** Creates `paperless-mc-<uuid>` under `MC_CONFIG_DIR` or `os.tmpdir()` with `0o700`, passes `--config-dir` and `MC_CONFIG_DIR` env, cleans up in `finally`.
- **Live-Run Observation Requirements:**
  1. Verify how `mc` resolves `MINIO_ALIAS` with an empty `--config-dir` (e.g., `MC_HOST_<alias>` env var).
  2. Verify `mongodump` against `mongo:7.0` replica set `rs0`.
  3. Verify `server` quiescence endpoints with `BACKUP_INTERNAL_TOKEN`.
  4. Verify UID/GID `10001:10001` writes to `/backup/spool`.
  5. Verify `SIGINT`/`SIGTERM` quiescence release.
