# M36.4.1 — MongoDB Restore Namespace Mapping Remediation

## 1. Executive Summary & Root Cause
- **Root Cause:** `backup/scripts/restore.mjs` invoked `mongorestore --drop --uri=${config.mongoUri} ${mongoDir}` without `--nsFrom` / `--nsTo`. When restoring a directory dump (`mongo/<sourceDb>/*.bson`), `mongorestore` ignores the database name in `--uri` and restores into the dumped database name (`paperless_staging`), leaving `paperless_staging_restore` empty and overwriting `paperless_staging`.
- **Fix:** Added `extractTargetDatabaseFromUri(mongoUri)` and `deriveSourceDatabaseFromManifest(manifest)` to `backup/scripts/restore.mjs`, and updated `runRestore` to pass `--nsFrom=${sourceDb}.*` and `--nsTo=${targetDb}.*` to `mongorestore`.

## 2. Files Changed
- `backup/scripts/restore.mjs`:
  - `extractTargetDatabaseFromUri`: extracts and validates target DB name (`/^[A-Za-z0-9_-]+$/`) from `--target-mongo-uri` / `RESTORE_TARGET_MONGO_URI` (fails closed with `INVALID_ARGS` if missing/invalid).
  - `deriveSourceDatabaseFromManifest`: derives single source DB namespace from `mongo/<dbName>/<file>.bson` entries in `manifest.json` (fails closed with `MANIFEST_INVALID` on missing, malformed, or multiple namespaces).
  - `runRestore`: passes `['--drop', '--uri=...', '--nsFrom=<sourceDb>.*', '--nsTo=<targetDb>.*', mongoDir]` to `execCommand('mongorestore', ...)`.
- `server/src/services/restoreTooling.test.js`:
  - Added regression tests for cross-database namespace remapping (`paperless_staging.*` -> `paperless_staging_restore.*` across `users`, `forms`, `responses`), malformed dump layout, ambiguous multiple namespaces, and missing/invalid target DB in URI.

## 3. Verification & Independent Review
- `npx vitest run --project server server/src/services/restoreTooling.test.js server/src/services/backupTooling.test.js`: **2/2 files, 43/43 tests passed** (`24 + 19`, `0` skipped)
- `npm run format:check`: **PASSED**
- `npm run lint`: **PASSED** (`0` errors, `4` pre-existing warnings)
- `npm run test:client`: **14/14 files, 169/169 tests passed**
- `npm run test:reconciliation`: **2/2 files, 18/18 tests passed**
- `npm run build:client`: **PASSED** (`1.64s`)
- **Independent Review (Phase G):** **PASS**

## 4. Preservation
- No live restore, backup, database mutation, bucket mutation, cleanup, or service restart was performed.
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
- **Ready for Separately Authorized Restore Retry:** Yes (after rebuilding `backup` image, recreating `backup` container, and accounting for the existing `paperless_staging_restore` / `paperless-staging-restore` target state).
