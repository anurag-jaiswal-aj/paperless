# M30 Backup, Restore & Operator Readiness Audit

- **Blocker:** `backup/Dockerfile:6-8` does not install `mongodump`, `mongorestore`, or `mc`.
- **High:** `restore.mjs:208,218` uses `mongorestore --drop` + non-atomic `mc mirror --overwrite` (no `--remove`); `self-hosting-runbook.md` lacks `BACKUP_INTERNAL_TOKEN` and `mc alias set` setup details.
- **Medium:** In-memory file hashing (`fsAdapter.readFile`) in `backup.mjs`/`restore.mjs` risks OOM on large objects.
- **Low:** `restore.mjs` does not verify `BACKUP_COMPLETE.json`; partial `BACKUP_DIR` not cleaned on failure.
