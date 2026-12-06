# M32 Next Roadmap Recommendation

## Recommended Next Milestone

**M33 — Backup/Restore Script & Compose Runtime Alignment (`mc` alias/config & `BACKUP_DIR`):**

Address the two static runtime blockers identified by Agent C in `backup/scripts/backup.mjs`, `backup/scripts/restore.mjs`, and `docker-compose.yml` (`mc alias set` with writable `MC_CONFIG_DIR` under `read_only: true`, and `BACKUP_DIR` subdirectory handling under `/backup/spool`), then re-evaluate M30 release-candidate sign-off.
