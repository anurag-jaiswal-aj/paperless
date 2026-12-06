# M57.1 — Recovery Protocol & Implementation

## Stale-Lock Recovery Protocol (`recoverMigrationLock` / `recover-lock`)
1. Requires `operatorQuiescenceConfirmed === true` (`--confirm-quiescence --confirm-recover-lock`).
2. Validates `SchemaMigration` is in `running` or `failed` state, `rec.checksum === m.checksum`, and `rec.ownerId === expectedOwnerId`.
3. Validates `MigrationLock` (`_id: 'singleton'`) exists and `lock.ownerId === expectedOwnerId`.
4. Executes atomic compare-and-delete: `MigrationLock.deleteOne({ _id: 'singleton', ownerId: expectedOwnerId })` (`deletedCount === 1`).
5. Preserves `MigrationCheckpoint` so `resumeMigration` / `resume` can continue from the last saved cursor.

## Files Modified
- `server/src/migrations/migrationCheckpointRepository.js`
- `server/src/migrations/migrationRunner.js`
- `server/scripts/migrate.js`
- `server/src/migrations/migrationFramework.test.js`
- `server/migrations/README.md`
- `docs/operations/self-hosting-runbook.md`
