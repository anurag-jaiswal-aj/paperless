# M51 — Locking, Transactions & Failure Safety

- **Atomic Singleton Lock (`schema_migration_locks`):** `acquireMigrationLock` uses `MigrationLock.create({ _id: 'singleton', ownerId, acquiredAt })`; `11000` throws `MIGRATION_LOCK_CONFLICT`. `releaseMigrationLock` uses `MigrationLock.deleteOne({ _id: 'singleton', ownerId })`; no age-based lock stealing or read-then-delete.
- **Transactions:** `requiresTransaction: true` verifies replica-set topology (`hello.setName`) and runs inside `session.withTransaction(...)`; standalone topology fails closed with `MIGRATION_TRANSACTION_UNAVAILABLE`.
- **Failure Safety:** Failed migrations record `status: 'failed'` and block subsequent runs (`MIGRATION_RUNNING_OR_INTERRUPTED`) until manual operator intervention.
