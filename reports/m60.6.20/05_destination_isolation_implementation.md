# M60.6.20 — Destination Isolation Implementation

- Updated `backup/scripts/backup.mjs` (`runBackup`):
  - Verified `config.backupDir` via `fs.lstat` (rejects symlinks/non-directories).
  - Allocated `backupId` (`backup-<ISO>-<uuid8>` or validated `explicitBackupId` matching `/^backup-[A-Za-z0-9._-]+$/` without `..`).
  - Verified `targetBackupDir` does not exist (`DESTINATION_EXISTS` on collision).
