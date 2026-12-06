# M27.1 Independent Review

Conducted by **Agent D** (read-only):
- Verified `backup.mjs` uses `BACKUP_INTERNAL_TOKEN`, passes `{ leaseId }` to `drain` and `release`, verifies `mongo/` + `objects/` artifacts, writes `BACKUP_COMPLETE.json` only after verification, and registers `SIGINT`/`SIGTERM` handlers.
- Verified `restore.mjs` requires explicit target identity (`--target-mongo-uri`/`RESTORE_TARGET_MONGO_URI` and `--target-s3-bucket`/`RESTORE_TARGET_MINIO_BUCKET`), `--confirm-restore=YES`, and full `verifyManifest` (non-empty, `mongo/` + `objects/`, no path traversal, SHA-256) before `mongorestore --drop`.
- Verified `docker-compose.yml` and `docs/operations/self-hosting-runbook.md` match actual script flags/env vars and distinguish mocked tests from live infrastructure validation.
- **Verdict:** **PASS**.
