# M53 — Mongoose Model & Index Inventory

## 1. Source-Declared Models & Critical Indexes
*(Note: Source declarations reflect `server/src/models/` and `server/src/migrations/`, not live production DB state.)*

| Model | Collection | Correctness Indexes (Unique / TTL / Partial) | Performance Indexes |
|---|---|---|---|
| `User` | `users` | `email` (`unique: true`) | `{ resetPasswordToken: 1, resetPasswordExpire: 1 }` (sparse) |
| `Form` | `forms` | None | `{ ownerId: 1, createdAt: -1, _id: -1 }`, `{ status: 1, 'deletionProgress.leaseExpiresAt': 1 }`, `{ status: 1, activeSubmissions: 1 }` |
| `Question` | `questions` | None | `{ formId: 1, order: 1 }` |
| `Response` | `responses` | `{ formId: 1, idempotencyKey: 1 }` (`unique: true`, partial `$type: 'string'`) | `{ formId: 1, createdAt: -1, _id: -1 }`, `{ formId: 1, 'answers.value.key': 1 }` |
| `StorageJournal` | `storage_operations` | `operationId` (`unique: true`), `vacuumAt` (TTL `expireAfterSeconds: 0`) | `idx_form_status_barrier`, `idx_response_status_lookup`, `idx_startup_recovery_scan` |
| `SubmissionReservation` | `submissionreservations` | `leaseId` (`unique: true`), `vacuumAt` (TTL `expireAfterSeconds: 0`) | `{ formId: 1, status: 1, expiresAt: 1 }`, `idx_staging_cleanup_worker_poll` |
| `DeletionCleanupJob` | `deletioncleanupjobs` | `formId` (`unique: true`), `vacuumAt` (TTL `expireAfterSeconds: 0`) | `{ status: 1, nextSweepAt: 1, leaseExpiresAt: 1 }` |
| `LoginAccount` / `LoginPair` | `loginaccounts` / `loginpairs` | `key` (`unique: true`), `expiresAt` (TTL `expireAfterSeconds: 0`) | None |
| `BackupLease` / `InstanceLease` | `backup_leases` / `app_instance_leases` | `_id` (`'singleton'` / `'app_server_instance'`) | `expiresAt`, `hardDeadline` |
| `SchemaMigration` / `MigrationLock` | `schema_migrations` / `schema_migration_locks` | `id`, `version` (`unique: true`), `_id: 'singleton'` | None |
