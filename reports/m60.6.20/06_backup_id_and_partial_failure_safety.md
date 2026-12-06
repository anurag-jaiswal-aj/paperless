# M60.6.20 — Backup ID and Partial Failure Safety

- Failed M60.6.16 directory `/backup/spool/backup-2026-12-05T09-55-03-830Z-d2660608` remains preserved untouched with no `BACKUP_COMPLETE.json`.
- New backups allocate a fresh `backup-<ISO>-<uuid8>` subdirectory and never overwrite or adopt partial directories.
