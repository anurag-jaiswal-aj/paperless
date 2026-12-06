# M27 Backup & Restore Design

- **Consistency Model:** MongoDB and MinIO/S3 do **not** participate in one atomic distributed transaction. To minimize state skew, `backup/scripts/backup.mjs` verifies `/api/health/ready`, acquires quiescence (`POST /api/admin/quiescence/acquire`), runs `mongodump`, runs `mc mirror`, writes a SHA-256 `manifest.json` (zero secrets), and releases quiescence in `finally` (`POST /api/admin/quiescence/release`).
- **Restore Model:** `backup/scripts/restore.mjs` requires explicit `--target-dir=<path>` and `--confirm-restore=YES`, verifies `manifest.json` SHA-256 checksums before touching target data, and then runs `mongorestore --drop` and `mc mirror`.
- **Untracked `setImmediate` Email:** Documented in `docs/operations/self-hosting-runbook.md` as best-effort post-commit notification dispatch (`responseController.js:1164`) that is not drained on shutdown; carried forward to M28.
