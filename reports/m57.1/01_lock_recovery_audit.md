# M57.1 — Lock & Interrupted-Process Recovery Audit (Agent A)

## Files Inspected
- `server/src/migrations/migrationLockRepository.js`
- `server/src/migrations/migrationRunner.js`
- `server/src/migrations/migrationHistoryRepository.js`
- `server/src/migrations/migrationCheckpointRepository.js`
- `server/scripts/migrate.js`

## Findings
- Before M57.1, a process crash left `{ _id: 'singleton', ownerId }` in `schema_migration_locks` and `status: 'running'` in `schema_migrations`.
- `resumeMigration` called `acquireMigrationLock`, which failed closed with `LOCK_CONFLICT` (`11000`), leaving no safe CLI recovery path.
- M57.1 closes this gap with `recoverMigrationLock` and `node server/scripts/migrate.js recover-lock`.
