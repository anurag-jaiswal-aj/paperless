# M60.6.0 — Backup Implementation Audit

- `/backup/scripts/backup.mjs` (14,545 bytes) orchestrates quiescence, `mongodump`, MinIO mirror, `manifest.json` SHA-256 generation, and atomic `BACKUP_COMPLETE.json` publication.
- Directories lacking `BACKUP_COMPLETE.json` are treated as incomplete/partial by `restore.mjs` and `prune.mjs`.
