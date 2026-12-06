# M60.6.17 — Backup ID and Failure Recovery

- `backup/scripts/backup.mjs` generates a unique `backup-<ISO>-<uuid8>` directory per invocation.
- Failed M60.6.16 directory `/backup/spool/backup-2026-12-05T09-55-03-830Z-d2660608` remains preserved untouched with no `BACKUP_COMPLETE.json`.
