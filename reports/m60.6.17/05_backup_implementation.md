# M60.6.17 — Backup Implementation

- Updated `backup/scripts/backup.mjs`:
  - Added `computeEmptyInventorySha256(bucket)` and `parseMcLsJson(stdout)`.
  - Updated `buildManifest(backupDir, fsAdapter, options)` to record `manifest.artifacts.objects`.
  - Updated `runBackup()` to query `mc ls --recursive --json`, run `mc mirror`, verify `objects/` dir exists, and validate `hasMongo && (hasObjects || validEmptyObjects)` plus object count match.
