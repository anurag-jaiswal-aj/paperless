# M60.10.0 — Backup CLI and Implementation Audit

- `backup/scripts/backup.mjs` creates a unique `backup-<ISO>-<uuid8>` directory under `/backup/spool`, runs `mongodump`, `mc ls`, `mc mirror`, `buildManifest`, and atomically writes `BACKUP_COMPLETE.json`.
