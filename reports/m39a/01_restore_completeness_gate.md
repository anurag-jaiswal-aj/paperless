# M39A — Restore Completeness Gate (`BACKUP_COMPLETE.json`)

## Executive Summary
- **Verdict:** **PASS**
- Implemented strict `BACKUP_COMPLETE.json` + `manifestSha256` validation in `backup/scripts/restore.mjs` (`verifyManifest`) before any destructive restore command (`mongorestore --drop` or `mc mirror --overwrite`) can execute.

## Metadata Contract
- `backup.mjs` writes `BACKUP_COMPLETE.json` with `{ backupId, completedAt, manifestSha256 }`, where `manifestSha256` is the SHA-256 of the exact serialized `manifest.json` bytes.
- `restore.mjs` now:
  1. Checks `BACKUP_COMPLETE.json` with `assertNotSymlinkAndContained` (`lstat` + `realpath`).
  2. Parses `BACKUP_COMPLETE.json` and validates non-empty `backupId`, `completedAt`, and 64-hex `manifestSha256` (fails closed with `MANIFEST_INVALID = 3`).
  3. Computes SHA-256 of `manifest.json` raw bytes and compares against `manifestSha256` (fails closed with `CHECKSUM_MISMATCH = 4`).
  4. Continues with per-file SHA-256 verification before invoking `mongorestore` or `mc mirror`.

## Files Modified
- `backup/scripts/restore.mjs`
- `server/src/services/restoreTooling.test.js`
- `server/src/services/backupTooling.test.js`

## Verification & Preservation
- `npx vitest run --project server server/src/services/restoreTooling.test.js server/src/services/backupTooling.test.js`: **2/2 files, 49/49 tests passed** (`30 + 19`, `0` skipped)
- `npm run format:check`: **PASSED**
- `npm run lint`: **PASSED** (`0` errors, `4` pre-existing warnings)
- `npm run test:client`: **14/14 files, 169/169 tests passed**
- `npm run test:reconciliation`: **2/2 files, 18/18 tests passed**
- `npm run build:client`: **PASSED** (`2.39s`)
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
- No Docker, MongoDB, MinIO, or Git state-mutating operations were performed.
