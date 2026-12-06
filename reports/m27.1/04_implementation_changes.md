# M27.1 Implementation Changes

1. **`backup/scripts/backup.mjs`:**
   - Reads `BACKUP_INTERNAL_TOKEN` (with `ADMIN_TOKEN` fallback) for `Authorization: Bearer ...`.
   - Parses `leaseId` from `acquire`, calls `POST /api/admin/quiescence/drain` with `{ leaseId }`, and releases via `POST /api/admin/quiescence/release` with `{ leaseId }` in `finally`.
   - Verifies `manifest.files.length > 0` and both `mongo/` and `objects/` artifacts; writes `BACKUP_COMPLETE.json` only after verification succeeds.
   - Registers `SIGINT` / `SIGTERM` handlers in CLI mode to attempt quiescence release on interruption.
2. **`backup/scripts/restore.mjs`:**
   - Requires explicit `--target-mongo-uri` (`RESTORE_TARGET_MONGO_URI`), `--target-s3-bucket` (`RESTORE_TARGET_MINIO_BUCKET`), `MINIO_ALIAS`, `--target-dir`, and `--confirm-restore=YES`.
   - Hardens `verifyManifest`: rejects empty `manifest.files`, requires `mongo/` and `objects/` entries, blocks `..` path traversal, and wraps missing-file errors with `MANIFEST_INVALID`.
   - Redacts credentials in all error/log output.
3. **`docker-compose.yml` & `docs/operations/self-hosting-runbook.md`:**
   - Added `API_BASE_URL=http://server:5000`, `MINIO_ALIAS`, `MINIO_BUCKET`, `BACKUP_DIR=/backup/spool`, and `depends_on: server` to `backup`.
   - Updated runbook commands, ports (`5000`/`8080`), env var names, and mocked-vs-live validation status.
4. **Tests (`backupTooling.test.js`, `restoreTooling.test.js`):**
   - Added deterministic mocked-adapter failure-path tests for all backup and restore stages.
