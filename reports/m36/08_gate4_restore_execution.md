# M36 Gate 4 — Controlled Restore Execution, Integrity Verification & Staging Validation

## 1. Executive Summary & Final Verdict
- **Gate 4 Verdict:** **FAIL** (Critical MongoDB restore target isolation defect discovered by post-restore verification).
- `restore.mjs` exited `0` (`Restore completed successfully (27 files verified).`) and MinIO `paperless-staging-restore` restored `m34-synthetic-upload.txt` (`53` bytes, SHA-256 `8eff2d57d1c8ed8a449e9987ffafb78c27de97cbee3daa2b7339fc8f81000af0` — **MATCH**).
- **Critical Finding:** `paperless_staging_restore` remained empty of application data (`users: 0, forms: 0, responses: 0`, containing only `["__restore_target_probe__"]`). Because `restore.mjs` invoked `mongorestore --drop --uri=mongodb://mongo:27017/paperless_staging_restore /backup/spool/backup-m36-retry/mongo` without `--nsFrom` / `--nsTo`, `mongorestore` ignored the database name in `--uri` and restored into the dumped database name `paperless_staging`.

## 2. Authorization & Scope
- Executed **one** authorized restore invocation against `paperless_staging_restore` and `paperless-staging-restore`.
- No retry, cleanup, rollback, or container restart was performed.

## 3. Preflight & Preservation
- **Branch / HEAD:** `main` / `2e30fe43eb79c3373475dbf78040690533d94845`
- **Git Status Entries:** `150`
- **`PROJECT_CONTEXT_HANDOVER.md` SHA-256 (Before & After):** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**)
- **Staging Readiness (`GET http://127.0.0.1:18080/api/health/ready`):** **HTTP 200** (before & after)
- **Backup Integrity (`/backup/spool/backup-m36-retry`):** `27` files, `0` SHA-256 mismatches, `manifestSha256: 1bd7af27a124c98690e37c9aca2ce7a92f7e5187e0edb49bb39fbadcfb02f5f6`
- **Previous Partial Backup (`/backup/spool/backup-2026-12-01T15-31-08-310Z-34c9b12b`):** Present and untouched.

## 4. Restore Execution
- **Command (credentials redacted):**
  `docker exec paperless-m34-staging-backup-1 node /backup/scripts/restore.mjs --confirm-restore=YES --target-dir=/backup/spool/backup-m36-retry --target-mongo-uri=mongodb://mongo:27017/paperless_staging_restore --target-s3-bucket=paperless-staging-restore`
- **Exit Code:** `0`
- **Output:** `Restore completed successfully (27 files verified).`

## 5. Post-Restore Verification
- **MongoDB (`paperless_staging_restore`):**
  - Collections: `["__restore_target_probe__"]` (`dstProbeExists: true`)
  - Counts: `users: 0`, `forms: 0`, `responses: 0` (**FAIL**)
- **MinIO (`paperless-staging-restore`):**
  - Object: `m34-synthetic-upload.txt` (`53B`)
  - SHA-256: `8eff2d57d1c8ed8a449e9987ffafb78c27de97cbee3daa2b7339fc8f81000af0` (**MATCH**)
- **Source Preservation:**
  - `paperless_staging`: `users: 1, forms: 1, responses: 1` (overwritten in-place by its own dump because `mongorestore` lacked `--nsFrom`/`--nsTo`).
  - `paperless-staging`: `m34-synthetic-upload.txt` (`53B`, SHA-256 match).

## 6. Regression & Independent Review
- `npx vitest run --project server server/src/services/backupTooling.test.js server/src/services/restoreTooling.test.js`: **2/2 files, 39/39 tests passed** (exit code `0`).
- **Independent Reviewer Verdict:** **FAIL** (MongoDB target isolation failure).

## 7. Recommended Next Milestone
**M36.4.1 — Fix `restore.mjs` MongoDB Namespace Mapping (`--nsFrom` / `--nsTo`):**
Update `backup/scripts/restore.mjs` to pass `--nsFrom="<sourceDb>.*"` and `--nsTo="<targetDb>.*"` to `mongorestore` whenever `--target-mongo-uri` specifies a target database, add unit tests in `restoreTooling.test.js`, rebuild `backup`, and re-run Gate 4.
