# M58 — Migration Engine Correctness Audit (Agent A)

## Files Inspected
- `server/src/migrations/migrationRegistry.js`
- `server/src/migrations/migrationRunner.js`
- `server/src/migrations/migrationErrors.js`
- `server/src/migrations/migrationChecksum.js`
- `server/src/migrations/migrationHistoryRepository.js`
- `server/src/migrations/migrationLockRepository.js`
- `server/src/migrations/migrationCheckpointRepository.js`
- `server/src/migrations/migrationFramework.test.js`

## Concrete Findings & Edge Cases
1. **Discovery & Ordering (`migrationRegistry.js:7, 24, 108-141`)**: Deterministic `NNNNNN_description.mjs` ordering and duplicate ID/version rejection. Edge case: `e.isFile()` (`L24`) skips symlinks.
2. **Checksums (`migrationChecksum.js:7-10`, `migrationRunner.js:57-67`)**: SHA-256 of exact `.mjs` file bytes. Edge case: imported helper modules are not hashed; `evaluateState` only checks checksums for `applied` records (though `resumeMigration` and `recoverMigrationLock` check `running`/`failed` checksums).
3. **Pre-lock TOCTOU (`migrationRunner.js:105-133`)**: `evaluateState()` runs before `acquireMigrationLock()`. Concurrent `runMigrations` callers can both pass `evaluateState`, with the second failing at `SchemaMigration.create()` (`HISTORY_FAILED`) instead of re-evaluating state.
4. **Crash Boundaries (`migrationRunner.js:121, 133, 173, 206`)**:
   - Crash between `acquireMigrationLock` and `SchemaMigration.create`: lock held with no history record; `recoverMigrationLock` cannot recover it (`L351-357`).
   - Crash between `updateOne({ status: 'applied' })` and `releaseMigrationLock`: lock held with `applied` status; `recoverMigrationLock` cannot recover it (`L352`).
   - Crash during `resumable: false` migration: `recoverMigrationLock` can clear the lock, but `SchemaMigration` remains `running` and `resumeMigration` rejects non-resumable migrations (`L238-243`).
5. **`verify()` on Transactional Migrations (`migrationRunner.js:152-170`)**: `verify()` runs with `session: null` *after* `session.withTransaction()` commits. If `verify()` fails, data changes are already committed while `SchemaMigration` is marked `failed`.
6. **Non-atomic `saveCheckpoint` Lock Check (`migrationCheckpointRepository.js:52-86`)**: `MigrationLock.findById` and `MigrationCheckpoint.findOneAndUpdate` are separate operations.
