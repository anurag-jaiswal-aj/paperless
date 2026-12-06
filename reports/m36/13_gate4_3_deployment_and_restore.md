# M36 Gate 4.3 — Deployment & Controlled Staging Restore Report

## 1. Executive Summary & Final Verdict
- **Gate 4.3 Verdict:** **PASS**
- Deployed the M36.4.3 `restore.mjs` fix (`58992ca1931a67692ff98e17638849908686aecdbd12e374efcf0e6b7841d578`) by rebuilding only `backup` and recreating only `paperless-m34-staging-backup-1` (`b33b86b2c187` -> `c59f5a42f44c`). All other 5 container IDs remained identical.
- Executed **one** controlled restore into `paperless_staging_restore` and `paperless-staging-restore` (exit code `0`, `27` files verified).
- Independently verified all 3 MongoDB collections (`users: 1`, `forms: 1`, `responses: 1`), synthetic IDs, ownership/form relationships, `__restore_target_probe__` preservation, source `paperless_staging` preservation, and MinIO object SHA-256 parity (`8eff2d57d1c8ed8a449e9987ffafb78c27de97cbee3daa2b7339fc8f81000af0`).

## 2. Deployment & Container Preservation
- **Image Build:** `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging build backup` -> exit `0` (`0.6s`).
- **Container Recreation:** `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging up -d --no-deps backup` -> exit `0`.
- **Deployed Script SHA-256:** `58992ca1931a67692ff98e17638849908686aecdbd12e374efcf0e6b7841d578` (**MATCH**).
- **Unchanged Container IDs:** `client` (`584195f36377`), `minio` (`76a397d862ae`), `minio-init` (`10e91edccf29`), `mongo` (`fd7ae8f93fa5`), `server` (`0fb684d289ca`).
- **Readiness (`GET http://127.0.0.1:18080/api/health/ready`):** **HTTP 200**.

## 3. Restore Execution & Post-Restore Verification
- **Command (redacted):**
  `docker exec paperless-m34-staging-backup-1 node /backup/scripts/restore.mjs --confirm-restore=YES --target-dir=/backup/spool/backup-m36-retry --target-mongo-uri=mongodb://mongo:27017/paperless_staging_restore --target-s3-bucket=paperless-staging-restore`
- **Exit Code:** `0`
- **Namespace Diagnostics:** `nsInclude=paperless_staging.*, nsFrom=paperless_staging.*, nsTo=paperless_staging_restore.*`
- **MongoDB Target (`paperless_staging_restore`):**
  - `users`: `1` (`6b0ee80c582513832ed7a6ef`)
  - `forms`: `1` (`6b0ee81cdcae87326986caa1`, `ownerId: 6b0ee80c582513832ed7a6ef`)
  - `responses`: `1` (`6b0ee82cc56cf32625fd6269`, `formId: 6b0ee81cdcae87326986caa1`, `answerValue: "m34-synthetic-upload.txt"`)
  - `__restore_target_probe__`: **intact** (`0` documents)
- **MongoDB Source (`paperless_staging`):** `users: 1, forms: 1, responses: 1` (**preserved**).
- **MinIO Target & Source (`paperless-staging-restore` & `paperless-staging`):** `m34-synthetic-upload.txt` (`53B`, SHA-256 `8eff2d57d1c8ed8a449e9987ffafb78c27de97cbee3daa2b7339fc8f81000af0` — **MATCH**).

## 4. Preservation & Stop
- `/backup/spool/backup-m36-retry` and `backup-2026-12-01T15-31-08-310Z-34c9b12b` remain untouched.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
- Staging services left running; no cleanup or second restore performed.
