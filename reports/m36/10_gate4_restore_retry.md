# M36.4.2 — Controlled Staging Restore Retry Report

## 1. Executive Summary & Final Verdict
- **M36.4.2 Verdict:** **FAIL** (`paperless_staging_restore` remained unpopulated despite `restore.mjs` exiting `0` with `--nsFrom=paperless_staging.* --nsTo=paperless_staging_restore.*`).
- **MinIO (`paperless-staging-restore`):** `m34-synthetic-upload.txt` (`53B`, SHA-256 `8eff2d57d1c8ed8a449e9987ffafb78c27de97cbee3daa2b7339fc8f81000af0` — **MATCH**).
- **MongoDB (`paperless_staging_restore`):** `dstCols: ["__restore_target_probe__"]`, `users: 0`, `forms: 0`, `responses: 0` (**FAIL**). Passing `--nsFrom=paperless_staging.* --nsTo=paperless_staging_restore.*` with `mongoDir` (`/backup/spool/backup-m36-retry/mongo`) without `--nsInclude=paperless_staging.*` (or `-d paperless_staging_restore` + `<mongoDir>/<sourceDb>`) did not populate `paperless_staging_restore`.

## 2. Infrastructure & Container Preservation
- **Image Build (`docker compose ... build backup`):** Exit code `0` (`0.9s`).
- **Container Recreation (`docker compose ... up -d --no-deps backup`):** Exit code `0` (`87aff269296d` -> `b33b86b2c187`). All other 5 container IDs (`584195f36377`, `76a397d862ae`, `10e91edccf29`, `fd7ae8f93fa5`, `0fb684d289ca`) remained unchanged.
- **Readiness (`GET http://127.0.0.1:18080/api/health/ready`):** **HTTP 200** (before & after).

## 3. Restore Execution
- **Command (redacted):**
  `docker exec paperless-m34-staging-backup-1 node /backup/scripts/restore.mjs --confirm-restore=YES --target-dir=/backup/spool/backup-m36-retry --target-mongo-uri=mongodb://mongo:27017/paperless_staging_restore --target-s3-bucket=paperless-staging-restore`
- **Exit Code:** `0`
- **Output:** `Restoring MongoDB from /backup/spool/backup-m36-retry/mongo (namespace paperless_staging.* -> paperless_staging_restore.*)` / `Restore completed successfully (27 files verified).`

## 4. Verification & Preservation
- **Source MongoDB (`paperless_staging`):** `users: 1, forms: 1, responses: 1`.
- **Source MinIO (`paperless-staging`):** `m34-synthetic-upload.txt` (`53B`, SHA-256 match).
- **Unit Tests:** `npx vitest run --project server server/src/services/restoreTooling.test.js server/src/services/backupTooling.test.js` -> **2/2 files, 43/43 tests passed**.
- **`PROJECT_CONTEXT_HANDOVER.md` SHA-256:** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
- No second restore, cleanup, rollback, or shutdown was performed.
