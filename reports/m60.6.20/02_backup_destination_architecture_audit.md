# M60.6.20 — Backup Destination Architecture Audit

- Previously, `backup.mjs` rejected any non-empty `BACKUP_DIR` (`entries.length > 0`), preventing coexistence with completed or failed backup directories under `/backup/spool`.
- Under the new contract, `BACKUP_DIR` is the spool root; each run allocates a unique `backup-<ISO>-<uuid8>` subdirectory and checks `lstat` on both the spool root (must be a real directory, not a symlink) and `targetBackupDir` (must not already exist).
