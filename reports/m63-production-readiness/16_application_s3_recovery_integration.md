# M63 Application-Level S3 Backup & Restore Integration Verification

## Decision: **APPLICATION-LEVEL S3 RECOVERY VERIFIED**

## 1. Architecture & Code Paths Exercised
- **`backup/scripts/backup.mjs`**:
  - `GET /api/health/ready` -> `POST /api/admin/quiescence/acquire` -> `POST /api/admin/quiescence/drain`
  - `mongodump --uri=<MONGO_URI> --out=<targetBackupDir>/mongo`
  - `mc --config-dir <0700-temp> ls --recursive --json` & `mc mirror --overwrite` into `<targetBackupDir>/objects`
  - SHA-256 `manifest.json` + atomic `BACKUP_COMPLETE.json`
  - `POST /api/admin/quiescence/release`
- **`backup/scripts/restore.mjs`**:
  - `--confirm-restore=YES` + `--target-dir` + `--target-mongo-uri` + `--target-s3-bucket`
  - Full `BACKUP_COMPLETE.json` + `manifest.json` SHA-256 verification (3 files verified)
  - `mongorestore --drop --nsInclude=paperless_app_test.* --nsFrom=paperless_app_test.* --nsTo=paperless_app_test.*`
  - `mc --config-dir <0700-temp> mirror --overwrite` from `objects/` to `minio/paperless-app-test`

## 2. Isolated Environment & Resource Names
- **Docker Network**: `paperless-app-s3-net`
- **Containers**: `app-rehearsal-mongo` (`mongo:7`), `app-rehearsal-minio` (`cgr.dev/chainguard/minio:latest`), `app-rehearsal-api` (`node:20-alpine` quiescence stub)
- **Tooling Container**: `paperless-backup:latest` mounting `backup/scripts` read-only at `/rehearsal-scripts` and temp dir `/tmp/paperless-app-s3-rehearsal.*` at `/backups`

## 3. Verification Evidence
- **Backup Output**: `Backup completed successfully at /backups/backup-2026-12-06T08-28-40-977Z-3a0da99d (3 files).` (`BACKUP_COMPLETE.json` and `manifest.json` present).
- **Simulated Data Loss**: Dropped `paperless_app_test` in `app-rehearsal-mongo` and deleted `minio/paperless-app-test/uploads/test-doc.txt`.
- **Restore Output**: `Restore completed successfully (3 files verified).` (exit `0`).
- **Post-Restore Verification**:
  - `RESTORED_DOC=app-rehearsal-doc`
  - `RESTORED_OBJ=application-level-s3-payload`
- **Cleanup**: `app-rehearsal-mongo`, `app-rehearsal-minio`, `app-rehearsal-api`, `paperless-app-s3-net`, and `/tmp/paperless-app-s3-rehearsal.*` removed on exit.
