# M59 — Lock-Boundary Failure Audit (Agent A)

- **Lock-only crash (`acquireMigrationLock` -> `SchemaMigration.create`)**: Previously unrecoverable because `recoverMigrationLock` required `SchemaMigration` in `running`/`failed`.
- **Applied + stale lock crash (`updateOne({ status: 'applied' })` -> `releaseMigrationLock`)**: Previously unrecoverable because `recoverMigrationLock` rejected `applied` status.
- **M59 Solution**: Persist `operationType`, `migrationId`, `checksum`, and `operationId` on `MigrationLock` (`migrationLockRepository.js:5-44`), enabling unambiguous `lock_only` and `applied_stale_lock` recovery while failing closed on ambiguous legacy locks.
