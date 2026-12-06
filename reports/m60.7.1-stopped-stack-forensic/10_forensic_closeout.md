# M60.7.1-STOPPED-STACK-FORENSIC — Forensic Closeout

**M60.7.1-STOPPED-STACK-FORENSIC — PASS**

1. **Confirmed shutdown cause**: Docker Desktop / daemon shutdown at `2026-12-05T18:35:16Z–19Z` sent `SIGTERM` to all containers.
2. **Exit code 137**: `OOMKilled=false`; `paperless-server` was `SIGKILL`ed ~3s into graceful shutdown.
3. **MongoDB & MinIO**: Both shut down cleanly (`ExitCode=0`, WiredTiger closed cleanly).
4. **Persistent volumes**: `paperless_mongo_data`, `paperless_minio_data`, `paperless_backup_spool` intact.
5. **Gate 4 backup**: Volume intact; live verification unavailable while `paperless-backup-1` is stopped.
6. **Staging recovery**: Safe.
7. **Next authorized operation**: Start staging dependencies (`mongo`, `minio`, `client`, `backup`), then rebuild/recreate `server` with `--no-deps`.
