# M36.3 Gate 2 — Synthetic Data Seeding & One Staging Backup

## 1. Pre-Seeding Safety Checks
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**)
- `.env.m34-staging`: present, `0600`, git-ignored
- All 6 staging containers running (`mongo` healthy, `minio` healthy, `server` ready HTTP 200, `/backup/spool` empty)

## 2. Synthetic Dataset & Baseline
- **Database:** `paperless_staging` (baseline before seeding: `users: 0`, `forms: 0`, `responses: 0`; after seeding: `users: 1`, `forms: 1`, `responses: 1`)
  - `userId`: `6b0ee80c582513832ed7a6ef`
  - `formId`: `6b0ee81cdcae87326986caa1`
  - `responseId`: `6b0ee82cc56cf32625fd6269`
  - `questionId`: `6b0ee82bc56cf32625fd6267`
- **Bucket:** `paperless-staging`
  - Key: `m34-synthetic-upload.txt` (`53` bytes)
  - SHA-256: `8eff2d57d1c8ed8a449e9987ffafb78c27de97cbee3daa2b7339fc8f81000af0`

## 3. Single Backup Execution
- **Command:** `docker exec -e MINIO_BUCKET=paperless-staging paperless-m34-staging-backup-1 node /backup/scripts/backup.mjs`
- **Exit Code:** `6` (`EXIT_CODES.MC_MIRROR_FAILED`)
- **Backup Directory Created:** `/backup/spool/backup-2026-12-01T15-31-08-310Z-34c9b12b`
- **Observed Progress:**
  1. Readiness check (`http://server:5000/api/health/ready`): **PASSED**
  2. Quiescence acquire & drain: **PASSED**
  3. `mongodump`: **PASSED**
  4. `mc mirror`: **FAILED** (`spawn mc ENOENT`) — Alpine's `minio-client` package does not provide `/usr/bin/mc` under the name `mc` (it installs as `minio-client`/`mcli` to avoid Midnight Commander collision).
  5. Quiescence release (`finally`): **PASSED**

## 4. Preservation & Scope Compliance
- No second backup was attempted.
- No restore target was provisioned and no restore was executed.
- No cleanup was performed.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
