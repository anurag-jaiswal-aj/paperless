# M36.4.3 — MongoDB Restore Execution Correction & Real-Tool Integration

## 1. Executive Summary
- **M36.4.3 Verdict:** **PASS**
- **Confirmed Root Cause:** In `mongorestore` (`100.x`), passing a database path in `--uri` (e.g., `mongodb://mongo:27017/paperless_staging_restore`) causes `mongorestore` to look for `<mongoDir>/paperless_staging_restore/` instead of `<mongoDir>/paperless_staging/`, resulting in `0 document(s) restored successfully` while exiting `0`.
- **Fix:** Updated `backup/scripts/restore.mjs` to strip the `/<targetDb>` path from the `--uri` passed to `mongorestore` (preserving host, auth, and query params) and pass `--nsInclude=${nsFrom}`, `--nsFrom=${nsFrom}`, and `--nsTo=${nsTo}`, plus fail-closed detection when `mongorestore` reports `0 document(s) restored successfully`.

## 2. Files Changed
- `backup/scripts/restore.mjs`:
  - Stripped `/<targetDb>` from `mongoRestoreUri` passed to `mongorestore`.
  - Added `--nsInclude=${nsFrom}` alongside `--nsFrom=${nsFrom}` and `--nsTo=${nsTo}`.
  - Added zero-restore detection (`0 document(s) restored successfully` -> `RESTORE_EXIT_CODES.MONGORESTORE_FAILED`).
- `server/src/services/restoreTooling.test.js`:
  - Updated `--nsInclude` assertion.
  - Added `rejects zero-document restore false-positive with MONGORESTORE_FAILED`.
  - Added real-tool integration test `restores real mongodump into isolated target DB while preserving source DB and unrelated collections` using `MongoMemoryServer`, real `mongodump`, and real `mongorestore` (`100.12.2`).

## 3. Verification Results
- `npx vitest run --project server server/src/services/restoreTooling.test.js server/src/services/backupTooling.test.js`: **2/2 files, 45/45 tests passed** (`26 + 19`, `0` skipped), including the real `mongodump`/`mongorestore` integration test (`1047ms`).
- `npm run format:check`: **PASSED**
- `npm run lint`: **PASSED** (`0` errors, `4` pre-existing warnings)
- `npm run test:client`: **14/14 files, 169/169 tests passed**
- `npm run test:reconciliation`: **2/2 files, 18/18 tests passed**
- `npm run build:client`: **PASSED** (`1.56s`)

## 4. Preservation
- No live staging restore, backup, container rebuild, or cleanup was performed.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
