# M58 — Backup, Restore & DR Interaction Audit (Agent C)

## Files Inspected
- `docs/operations/self-hosting-runbook.md` (Sections 5, 6, 11)
- `server/migrations/README.md`

## Findings
1. **Coordinated Backup Prerequisite**: `self-hosting-runbook.md` (lines 104–130, 218, 303) requires a quiesced MongoDB + MinIO backup (`BACKUP_COMPLETE.json`) before upgrading or transitioning existing installations. However, `migrate.js` does not enforce backup presence, and `server/migrations/README.md` does not repeat the backup prerequisite.
2. **Mid-Migration Backup Hazard**: `mongorestore --drop` restores `schema_migrations`, `schema_migration_locks`, and `migration_checkpoints` as of backup time. Restoring a backup taken *mid-migration* would reintroduce stale locks/checkpoints, causing startup to fail closed until `recover-lock` + `resume` are run.
3. **Rollback vs. DB Restore**: Clearly distinguished in `self-hosting-runbook.md` (lines 230–236, 317, 340) and `server/migrations/README.md` (lines 19, 65–70). Pre-M57 binaries fail closed with `UNKNOWN_MIGRATION` and require `restore.mjs`.
4. **Remote Replication & RPO/RTO**: MinIO defaults to `REMOTE_LOCK_MODE=conditional-put-only` (locks retained; `backupId` reuse fails closed with `LOCK_CONFLICT`). RPO, RTO, and backup freshness SLAs are undefined; live production DR remains unvalidated (`self-hosting-runbook.md:135`).
