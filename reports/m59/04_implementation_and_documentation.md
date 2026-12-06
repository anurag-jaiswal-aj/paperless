# M59 — Implementation & Documentation

## Files Modified
- `server/src/migrations/migrationLockRepository.js`: Added `operationType`, `migrationId`, `checksum`, `operationId` to `migrationLockSchema` and `acquireMigrationLock`.
- `server/src/migrations/migrationRunner.js`: Moved `SchemaMigration.find` + `evaluateState` inside `acquireMigrationLock` in `runMigrations()`; updated `resumeMigration()` lock metadata; extended `recoverMigrationLock()` for `lock_only` and `applied_stale_lock`.
- `server/src/migrations/migrationFramework.test.js`: Added M59 lock-only, legacy-lock rejection, concurrent `runMigrations`, no-pending lock release, and `applied_stale_lock` tests.
- `server/migrations/README.md` & `docs/operations/self-hosting-runbook.md`: Documented lock-first execution and `recover-lock` states.
